import { Hono } from 'hono'
import { getAuth } from '@hono/clerk-auth'

type Bindings = {
  DB: any
  CLERK_PUBLISHABLE_KEY: string
  CLERK_SECRET_KEY: string
  ADMIN_USER_IDS?: string
  ADMIN_EMAILS?: string
}

const feedback = new Hono<{ Bindings: Bindings }>()

function splitEnv(value: unknown): string[] {
  return String(value || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

async function isAdmin(c: any): Promise<boolean> {
  const auth = getAuth(c)
  if (!auth?.userId) return false

  const adminIds = splitEnv(c.env.ADMIN_USER_IDS)
  const adminEmails = splitEnv(c.env.ADMIN_EMAILS)

  if (adminIds.length === 0 && adminEmails.length === 0) {
    // Bootstrap mode: admin access has not been configured yet, so any signed-in
    // tutor can read the inbox. Set ADMIN_USER_IDS or ADMIN_EMAILS to lock it down.
    return true
  }

  if (adminIds.includes(String(auth.userId).toLowerCase())) return true

  const claims: any = auth.sessionClaims || {}
  const email = String(claims.email || claims.primary_email || claims.email_address || '').toLowerCase()
  return Boolean(email && adminEmails.includes(email))
}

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
  const status = String(body.status || '').trim()
  if (!['new', 'reviewing', 'resolved'].includes(status)) {
    return c.json({ error: 'Status must be new, reviewing or resolved' }, 400)
  }

  const result = await c.env.DB.prepare(
    `UPDATE feedback SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
  ).bind(status, id).run()

  if (result.meta.changes === 0) return c.json({ error: 'Feedback not found' }, 404)
  return c.json({ message: 'Feedback updated' })
})

export default feedback
