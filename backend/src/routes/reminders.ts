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

/**
 * A reminder can only move out of 'pending' once. Retries (double tap, flaky
 * network, or coming back after the session token expired) must not fail or
 * overwrite a state it already reached — e.g. a paid reminder that was
 * 'cleared' stays cleared.
 */
async function settleReminder(
  c: any,
  action: 'sent' | 'dismiss',
): Promise<Response> {
  const auth = getAuth(c)
  const orgId = auth!.orgId || auth!.userId
  const id = c.req.param('id')

  const existing = await c.env.DB.prepare(
    `SELECT status FROM fee_reminders WHERE id = ? AND org_id = ?`,
  ).bind(id, orgId).first()

  if (!existing) {
    return c.json({ error: 'Reminder not found' }, 404)
  }
  if (existing.status !== 'pending') {
    return c.json({
      message: 'Reminder already handled',
      already_handled: true,
      status: existing.status,
    })
  }

  const statement = action === 'sent'
    ? c.env.DB.prepare(
        `UPDATE fee_reminders
         SET status = 'sent', sent_at = CURRENT_TIMESTAMP
         WHERE id = ? AND org_id = ? AND status = 'pending'`,
      )
    : c.env.DB.prepare(
        `UPDATE fee_reminders
         SET status = 'dismissed'
         WHERE id = ? AND org_id = ? AND status = 'pending'`,
      )
  const result = await statement.bind(id, orgId).run()

  if (result.meta.changes === 0) {
    // Another request (or the payment flow) settled it between the read and
    // the write. Report the current state instead of an error.
    const current = await c.env.DB.prepare(
      `SELECT status FROM fee_reminders WHERE id = ? AND org_id = ?`,
    ).bind(id, orgId).first()
    if (!current) return c.json({ error: 'Reminder not found' }, 404)
    return c.json({
      message: 'Reminder already handled',
      already_handled: true,
      status: current.status,
    })
  }

  return c.json(action === 'sent'
    ? { message: 'Reminder marked as sent', status: 'sent' }
    : { message: 'Reminder dismissed', status: 'dismissed' })
}

reminders.post('/:id/sent', (c) => settleReminder(c, 'sent'))

reminders.post('/:id/dismiss', (c) => settleReminder(c, 'dismiss'))

export default reminders
