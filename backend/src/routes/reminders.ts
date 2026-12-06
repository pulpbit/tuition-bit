import { Hono } from 'hono'
import { getAuth } from '@hono/clerk-auth'

type Bindings = {
  DB: any
  CLERK_PUBLISHABLE_KEY: string
  CLERK_SECRET_KEY: string
}

const reminders = new Hono<{ Bindings: Bindings }>()

const SELECT_FIELDS = `id, org_id, student_id, student_name, whatsapp, message, reminder_number,
  billing_month, period_start, period_end, due_date, monthly_fee, created_at, sent_at, cleared_at, status, source`

reminders.get('/', async (c) => {
  const auth = getAuth(c)
  const orgId = auth!.orgId || auth!.userId

  const result = await c.env.DB.prepare(
    `SELECT ${SELECT_FIELDS}
     FROM fee_reminders
     WHERE org_id = ? AND status = 'pending'
     ORDER BY created_at ASC`,
  ).bind(orgId).all()

  return c.json(result.results)
})

reminders.get('/history', async (c) => {
  const auth = getAuth(c)
  const orgId = auth!.orgId || auth!.userId
  const studentId = c.req.query('student_id')
  const limit = Math.min(Math.max(Number(c.req.query('limit') || 100), 1), 300)

  const result = studentId
    ? await c.env.DB.prepare(
        `SELECT ${SELECT_FIELDS}
         FROM fee_reminders
         WHERE org_id = ? AND student_id = ?
         ORDER BY created_at DESC LIMIT ?`,
      ).bind(orgId, studentId, limit).all()
    : await c.env.DB.prepare(
        `SELECT ${SELECT_FIELDS}
         FROM fee_reminders
         WHERE org_id = ?
         ORDER BY created_at DESC LIMIT ?`,
      ).bind(orgId, limit).all()

  return c.json(result.results)
})

reminders.post('/:id/sent', async (c) => {
  const auth = getAuth(c)
  const orgId = auth!.orgId || auth!.userId
  const id = c.req.param('id')

  const result = await c.env.DB.prepare(
    `UPDATE fee_reminders
     SET status = 'sent', sent_at = CURRENT_TIMESTAMP
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
  ).bind(id, orgId).run()

  if (result.meta.changes === 0) {
    return c.json({ error: 'Reminder not found or already handled' }, 404)
  }

  return c.json({ message: 'Reminder marked as sent' })
})

reminders.post('/:id/dismiss', async (c) => {
  const auth = getAuth(c)
  const orgId = auth!.orgId || auth!.userId
  const id = c.req.param('id')

  const result = await c.env.DB.prepare(
    `UPDATE fee_reminders
     SET status = 'dismissed'
     WHERE id = ? AND org_id = ? AND status = 'pending'`,
  ).bind(id, orgId).run()

  if (result.meta.changes === 0) {
    return c.json({ error: 'Reminder not found or already handled' }, 404)
  }

  return c.json({ message: 'Reminder dismissed' })
})

export default reminders
