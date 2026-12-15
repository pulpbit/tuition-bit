import { Hono } from 'hono'
import { getAuth } from '@hono/clerk-auth'
import { adminEmail, isAdmin } from '../lib/admin'
import { sendPushToTutor } from '../lib/push'

type Bindings = {
  DB: any
  CLERK_PUBLISHABLE_KEY: string
  CLERK_SECRET_KEY: string
  ADMIN_USER_IDS?: string
  ADMIN_EMAILS?: string
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

const feedback = new Hono<{ Bindings: Bindings }>()

feedback.get('/access', async (c) => {
  return c.json({ isAdmin: await isAdmin(c) })
})

feedback.post('/', async (c) => {
  const auth = getAuth(c)
  if (!auth?.userId) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json().catch(() => ({}))
  const category = String(body.category || 'suggestion').trim().slice(0, 40)
  const message = String(body.message || '').trim()
  const pagePath = String(body.page_path || '').trim().slice(0, 300)

  if (message.length < 3) return c.json({ error: 'Please write a little more detail.' }, 400)
  if (message.length > 4000) return c.json({ error: 'Feedback is too long (max 4000 characters).' }, 400)

  const claims: any = auth.sessionClaims || {}
  const email = String(
    body.user_email || claims.email || claims.primary_email || claims.email_address || '',
  ).trim()
  const name = String(body.user_name || '').trim()
  const orgId = auth.orgId || auth.userId
  const id = (globalThis as any).crypto.randomUUID()

  await c.env.DB.prepare(
    `INSERT INTO feedback (id, user_id, org_id, user_email, user_name, category, message, page_path)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, auth.userId, orgId, email || null, name || null, category, message, pagePath || null).run()

  return c.json({ id, message: 'Thank you for the feedback!' })
})

feedback.get('/mine', async (c) => {
  const auth = getAuth(c)
  if (!auth?.userId) return c.json({ error: 'Unauthorized' }, 401)
  const orgId = auth.orgId || auth.userId

  const result = await c.env.DB.prepare(
    `SELECT id, category, message, page_path, status, admin_reply, replied_at, created_at
     FROM feedback
     WHERE org_id = ? OR user_id = ?
     ORDER BY created_at DESC
     LIMIT 50`,
  ).bind(orgId, auth.userId).all()

  return c.json(result.results)
})

feedback.get('/', async (c) => {
  if (!(await isAdmin(c))) return c.json({ error: 'Admin access required' }, 403)

  const status = String(c.req.query('status') || '').trim()
  const limit = Math.min(Math.max(Number(c.req.query('limit') || 200), 1), 500)

  const result = status
    ? await c.env.DB.prepare(
        `SELECT * FROM feedback WHERE status = ? ORDER BY created_at DESC LIMIT ?`,
      ).bind(status, limit).all()
    : await c.env.DB.prepare(
        `SELECT * FROM feedback ORDER BY created_at DESC LIMIT ?`,
      ).bind(limit).all()

  return c.json(result.results)
})

feedback.patch('/:id', async (c) => {
  if (!(await isAdmin(c))) return c.json({ error: 'Admin access required' }, 403)

  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const status = body.status !== undefined ? String(body.status).trim() : ''
  const reply = body.admin_reply !== undefined ? String(body.admin_reply || '').trim() : null

  if (status && !['new', 'reviewing', 'resolved'].includes(status)) {
    return c.json({ error: 'Status must be new, reviewing or resolved' }, 400)
  }
  if (reply !== null && reply.length > 2000) {
    return c.json({ error: 'The reply is too long (max 2000 characters).' }, 400)
  }
  if (!status && reply === null) {
    return c.json({ error: 'Send a status or a reply.' }, 400)
  }

  const updates: string[] = ['updated_at = CURRENT_TIMESTAMP']
  const binds: unknown[] = []
  if (status) {
    updates.push('status = ?')
    binds.push(status)
  }
  if (reply !== null) {
    updates.push('admin_reply = ?', 'replied_at = CURRENT_TIMESTAMP', 'replied_by = ?')
    binds.push(reply || null, (await adminEmail(c)) || null)
    if (!status) {
      updates.push("status = 'resolved'")
    }
  }

  const result = await c.env.DB.prepare(
    `UPDATE feedback SET ${updates.join(', ')} WHERE id = ?`,
  ).bind(...binds, id).run()

  if (result.meta.changes === 0) return c.json({ error: 'Feedback not found' }, 404)

  // Tell the tutor their feedback was answered. Respects the notify_push
  // setting because sendPushToTutor is not forced here.
  if (reply !== null && reply.trim().length > 0) {
    const target = await c.env.DB.prepare(
      'SELECT org_id, user_id FROM feedback WHERE id = ?',
    ).bind(id).first().catch(() => null)
    const tutorId = (target as any)?.org_id || (target as any)?.user_id
    if (tutorId) {
      const snippet = reply.length > 120 ? `${reply.slice(0, 117)}…` : reply
      try {
        c.executionCtx.waitUntil(
          sendPushToTutor(
            c.env,
            String(tutorId),
            {
              title: 'Tuition Bit replied to your feedback',
              body: snippet,
              url: '/dashboard',
              tag: 'tuition-bit-feedback',
            },
          ).catch(() => {}),
        )
      } catch {
        // Notifications are best-effort; the reply is already saved.
      }
    }
  }

  return c.json({ message: reply !== null ? 'Reply sent' : 'Feedback updated' })
})

export default feedback
