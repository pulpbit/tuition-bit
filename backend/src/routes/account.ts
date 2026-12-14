import { Hono } from 'hono'
import { getAuth } from '@hono/clerk-auth'
import { isAdmin } from '../lib/admin'
import { deleteClerkUser } from '../lib/clerk'
import {
  DEFAULT_REMINDER_TEMPLATE,
} from '../utils/reminder'
import {
  PLAN_CATALOG,
  clampDelay,
  ensureTutorSettings,
  getPlanInfo,
  todayIST,
} from '../lib/plans'

type Bindings = {
  DB: any
  CLERK_SECRET_KEY: string
  ADMIN_USER_IDS?: string
  ADMIN_EMAILS?: string
}

const account = new Hono<{ Bindings: Bindings }>()

const tutorOf = (c: any): string => {
  const auth = getAuth(c)
  return auth!.orgId || auth!.userId!
}

async function safeRows(db: any, sql: string, ...binds: unknown[]): Promise<any[]> {
  try {
    const statement = db.prepare(sql)
    const result = await (binds.length ? statement.bind(...binds) : statement).all()
    return (result.results || []) as any[]
  } catch (error) {
    console.error('Export query failed', error)
    return []
  }
}

async function settingsPayload(c: any) {
  const tutorId = tutorOf(c)
  const plan = await getPlanInfo(c.env.DB, tutorId)
  const settings = await ensureTutorSettings(c.env.DB, tutorId)
  const directory = await c.env.DB.prepare(
    'SELECT name FROM tutor_directory WHERE tutor_id = ?',
  ).bind(tutorId).first().catch(() => null)

  const template = settings?.reminder_template ? String(settings.reminder_template) : null
  return {
    plan,
    catalog: PLAN_CATALOG,
    display_name: settings?.display_name || directory?.name || '',
    directory_name: directory?.name || '',
    reminder_delay_days: clampDelay(settings?.reminder_delay_days),
    reminder_template: template,
    default_template: DEFAULT_REMINDER_TEMPLATE,
    using_default_template: !template,
    notify_push: Number(settings?.notify_push ?? 1) !== 0,
    onboarding_completed_at: settings?.onboarding_completed_at || null,
  }
}

account.use('*', async (c, next) => {
  if (await isAdmin(c)) {
    return c.json({ error: 'Admin accounts do not have a tuition workspace.' }, 403)
  }
  await next()
})

account.get('/plan', async (c) => {
  const tutorId = tutorOf(c)
  return c.json({
    plan: await getPlanInfo(c.env.DB, tutorId),
    catalog: PLAN_CATALOG,
  })
})

account.get('/settings', async (c) => {
  return c.json(await settingsPayload(c))
})

account.patch('/settings', async (c) => {
  const tutorId = tutorOf(c)
  await ensureTutorSettings(c.env.DB, tutorId)

  const body = await c.req.json().catch(() => ({}))
  const updates: string[] = []
  const binds: unknown[] = []

  if (body.display_name !== undefined) {
    const value = String(body.display_name || '').trim().slice(0, 80)
    updates.push('display_name = ?')
    binds.push(value || null)
  }

  if (body.reminder_delay_days !== undefined) {
    updates.push('reminder_delay_days = ?')
    binds.push(clampDelay(body.reminder_delay_days))
  }

  if (body.reminder_template !== undefined) {
    const value = String(body.reminder_template || '').trim()
    if (value.length > 2000) {
      return c.json({ error: 'The reminder message is too long (max 2000 characters).' }, 400)
    }
    updates.push('reminder_template = ?')
    binds.push(value || null)
  }

  if (body.notify_push !== undefined) {
    updates.push('notify_push = ?')
    binds.push(body.notify_push ? 1 : 0)
  }

  if (updates.length > 0) {
    await c.env.DB.prepare(
      `UPDATE tutor_settings SET ${updates.join(', ')} WHERE tutor_id = ?`,
    ).bind(...binds, tutorId).run()
  }

  return c.json(await settingsPayload(c))
})

account.post('/onboarding/complete', async (c) => {
  const tutorId = tutorOf(c)
  await ensureTutorSettings(c.env.DB, tutorId)
  await c.env.DB.prepare(
    `UPDATE tutor_settings
     SET onboarding_completed_at = COALESCE(onboarding_completed_at, CURRENT_TIMESTAMP)
     WHERE tutor_id = ?`,
  ).bind(tutorId).run()
  return c.json({ message: 'Onboarding completed' })
})

account.get('/export', async (c) => {
  const auth = getAuth(c)
  const tutorId = tutorOf(c)
  const db = c.env.DB

  const [students, members, academics, enrollments, payments, attendance, reminders, promotions, feedback, settings, planEvents] =
    await Promise.all([
      safeRows(db, 'SELECT * FROM students WHERE tutor_id = ? ORDER BY created_at ASC', tutorId),
      safeRows(
        db,
        `SELECT m.* FROM student_members m
         JOIN students s ON s.id = m.student_id
         WHERE s.tutor_id = ? ORDER BY m.created_at ASC`,
        tutorId,
      ),
      safeRows(
        db,
        `SELECT a.* FROM student_member_academics a
         JOIN student_members m ON m.id = a.member_id
         JOIN students s ON s.id = m.student_id
         WHERE s.tutor_id = ?`,
        tutorId,
      ),
      safeRows(
        db,
        `SELECT e.* FROM student_enrollments e
         JOIN students s ON s.id = e.student_id
         WHERE s.tutor_id = ? ORDER BY e.start_date ASC`,
        tutorId,
      ),
      safeRows(
        db,
        `SELECT p.* FROM payments p
         JOIN students s ON s.id = p.student_id
         WHERE s.tutor_id = ? ORDER BY p.payment_date ASC`,
        tutorId,
      ),
      safeRows(
        db,
        `SELECT a.* FROM attendance a
         JOIN students s ON s.id = a.student_id
         WHERE s.tutor_id = ? ORDER BY a.date ASC`,
        tutorId,
      ),
      safeRows(db, 'SELECT * FROM fee_reminders WHERE org_id = ? ORDER BY created_at ASC', tutorId),
      safeRows(db, 'SELECT * FROM promotion_batches WHERE tutor_id = ? ORDER BY created_at ASC', tutorId),
      safeRows(db, 'SELECT * FROM feedback WHERE org_id = ? OR user_id = ? ORDER BY created_at ASC', tutorId, auth?.userId || ''),
      safeRows(db, 'SELECT * FROM tutor_settings WHERE tutor_id = ?', tutorId),
      safeRows(db, 'SELECT * FROM plan_events WHERE tutor_id = ? ORDER BY created_at ASC', tutorId),
    ])

  const payload = {
    app: 'Tuition Bit',
    schema_version: 16,
    exported_at: new Date().toISOString(),
    workspace: { id: tutorId, type: auth?.orgId ? 'org' : 'user' },
    settings,
    plan_events: planEvents,
    students,
    student_members: members,
    student_member_academics: academics,
    student_enrollments: enrollments,
    payments,
    attendance,
    fee_reminders: reminders,
    promotion_batches: promotions,
    feedback,
  }

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="tuition-bit-export-${todayIST()}.json"`,
      'Cache-Control': 'no-store',
    },
  })
})

async function deleteTuitionData(db: any, tutorId: string, userId: string) {
  const statements: any[] = []

  const hasArchive = await db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payments_dedup_archive'",
  ).first()
  if (hasArchive) {
    statements.push(
      db.prepare(
        'DELETE FROM payments_dedup_archive WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)',
      ).bind(tutorId),
    )
  }

  statements.push(
    db.prepare('DELETE FROM payments WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    db.prepare('DELETE FROM attendance WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    db.prepare(
      `DELETE FROM student_member_academics
       WHERE member_id IN (
         SELECT id FROM student_members
         WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)
       )`,
    ).bind(tutorId),
    db.prepare('DELETE FROM student_members WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    db.prepare('DELETE FROM student_enrollments WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    db.prepare('DELETE FROM students WHERE tutor_id = ?').bind(tutorId),
    db.prepare('DELETE FROM fee_reminders WHERE org_id = ?').bind(tutorId),
    db.prepare('DELETE FROM promotion_batches WHERE tutor_id = ?').bind(tutorId),
    db.prepare('DELETE FROM feedback WHERE org_id = ? OR user_id = ?').bind(tutorId, userId),
    db.prepare('DELETE FROM plan_events WHERE tutor_id = ?').bind(tutorId),
    db.prepare('DELETE FROM push_subscriptions WHERE tutor_id = ?').bind(tutorId),
  )

  await db.batch(statements)
}

account.post('/reset', async (c) => {
  if (await isAdmin(c)) return c.json({ error: 'Admin accounts have no tuition data.' }, 403)

  const auth = getAuth(c)
  const tutorId = tutorOf(c)
  const body = await c.req.json().catch(() => ({}))
  if (String(body.confirm || '') !== 'RESET') {
    return c.json({ error: 'Type RESET to confirm.' }, 400)
  }

  const statements: any[] = []
  const hasArchive = await c.env.DB.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payments_dedup_archive'",
  ).first()
  if (hasArchive) {
    statements.push(
      c.env.DB.prepare(
        'DELETE FROM payments_dedup_archive WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)',
      ).bind(tutorId),
    )
  }
  statements.push(
    c.env.DB.prepare('DELETE FROM payments WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    c.env.DB.prepare('DELETE FROM attendance WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    c.env.DB.prepare(
      `DELETE FROM student_member_academics
       WHERE member_id IN (
         SELECT id FROM student_members
         WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)
       )`,
    ).bind(tutorId),
    c.env.DB.prepare('DELETE FROM student_members WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    c.env.DB.prepare('DELETE FROM student_enrollments WHERE student_id IN (SELECT id FROM students WHERE tutor_id = ?)').bind(tutorId),
    c.env.DB.prepare('DELETE FROM students WHERE tutor_id = ?').bind(tutorId),
    c.env.DB.prepare('DELETE FROM fee_reminders WHERE org_id = ?').bind(tutorId),
    c.env.DB.prepare('DELETE FROM promotion_batches WHERE tutor_id = ?').bind(tutorId),
  )
  await c.env.DB.batch(statements)

  return c.json({ message: 'All tuition data was deleted. Your account and plan are still active.' })
})

account.delete('/', async (c) => {
  if (await isAdmin(c)) {
    return c.json({ error: 'Admin accounts cannot be deleted from the app.' }, 403)
  }

  const auth = getAuth(c)
  if (!auth?.userId) return c.json({ error: 'Unauthorized' }, 401)

  const body = await c.req.json().catch(() => ({}))
  if (String(body.confirm || '') !== 'DELETE') {
    return c.json({ error: 'Type DELETE to confirm.' }, 400)
  }

  const tutorId = tutorOf(c)
  await deleteTuitionData(c.env.DB, tutorId, auth.userId)

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM tutor_settings WHERE tutor_id = ?').bind(tutorId),
    c.env.DB.prepare('DELETE FROM tutor_directory WHERE tutor_id = ?').bind(tutorId),
  ])

  // Organization workspaces are shared; only the individual account can be
  // removed automatically.
  const clerkDeleted = auth.orgId ? false : await deleteClerkUser(c.env, auth.userId)

  return c.json({
    message: clerkDeleted
      ? 'Your account and data were deleted.'
      : 'Your tuition data was deleted. Contact the admin to remove the sign-in account.',
    clerk_deleted: clerkDeleted,
  })
})

export default account
