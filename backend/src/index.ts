import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import remindersRoute from './routes/reminders'
import feedbackRoute from './routes/feedback'
import adminRoute from './routes/admin'
import accountRoute from './routes/account'
import pushRoute from './routes/push'
import { isAdmin } from './lib/admin'
import { sendPushToTutor } from './lib/push'
import {
  capacityError,
  checkCapacity,
  getPlanInfo,
  getReminderPreferences,
  todayIST,
  type CapacityCheck,
} from './lib/plans'
import { checkAndCreateReminders } from './utils/reminder'
import {
  clearRemindersForCycle,
  createReminder,
  resetReminderCounterIfClear,
} from './utils/reminder'
import {
  buildLedger,
  displayClassName,
  ensureTutorLedgerData,
  loadStudentLedger,
  loadTutorLedger,
  type LedgerCycle,
  type LedgerStudent,
} from './lib/ledger'
import { addDays, formatCycleRange, formatDate, parseDate, toMonthKey, todayISO, todayDate } from './lib/dates'

type Bindings = {
  DB: any
  CLERK_PUBLISHABLE_KEY: string
  CLERK_SECRET_KEY: string
  ADMIN_USER_IDS?: string
  ADMIN_EMAILS?: string
  CORS_ORIGINS?: string
}

const app = new Hono<{ Bindings: Bindings }>()

// Production Pages project serves every deployment from a subdomain
// (<hash>.tuition-bit.pages.dev); `*.tuition-bit.pages.dev` is the main alias.
const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://tuition-bit.pages.dev',
  'https://www.tuition-bit.pages.dev',
]
const PRODUCTION_ORIGIN = /^https:\/\/([a-z0-9-]+\.)?tuition-bit\.pages\.dev$/

const allowedOrigin = (origin: string, extra: string[]): string | null => {
  if (!origin) return null
  if (PRODUCTION_ORIGIN.test(origin)) return origin
  if (DEFAULT_ORIGINS.includes(origin)) return origin
  return extra.includes(origin) ? origin : null
}

/**
 * Only answer cross-origin requests from the app. Omitting the header for any
 * other origin keeps its preflight from succeeding and makes a denied call
 * fail in the browser instead of leaking data to another site (echoing `''`
 * back would let the foreign origin through). Same-origin and server-to-server
 * requests have no Origin header and pass straight through to the routes.
 */
app.use('*', async (c, next) => {
  const extra = String(c.env.CORS_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  const origin = c.req.header('Origin') || ''
  if (origin && !allowedOrigin(origin, extra)) {
    await next()
    return
  }
  return cors({
    origin: (requestOrigin) => allowedOrigin(requestOrigin, extra) || '',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
  })(c, next)
})

app.use('*', clerkMiddleware())

app.get('/', (c) => c.text('Tuition Bit API is running!'))

const api = app.basePath('/api')

api.use('*', async (c, next) => {
  const auth = getAuth(c)
  if (!auth?.userId) return c.json({ error: 'Unauthorized' }, 401)

  // Admins are platform staff, not tuition workspaces. They must never appear
  // in the teacher directory or consume a plan. The flag is reused by the
  // student-capacity checks below.
  const admin = await isAdmin(c).catch((error) => {
    console.error('Admin check failed', error)
    return false
  })

  if (!admin) {
    // Record the workshop so admins can list every tutor that has used the app,
    // even if the Clerk Backend API is unavailable. Failures here must never
    // block the request, so the write is fire-and-forget.
    const claims: any = auth.sessionClaims || {}
    const email = String(claims.email || claims.primary_email || claims.email_address || '')
      .trim()
      .toLowerCase() || null
    const name = [claims.first_name, claims.last_name]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(' ') || null
    const workspaceId = auth.orgId || auth.userId
    const upsert = c.env.DB.prepare(
      `INSERT INTO tutor_directory (tutor_id, clerk_type, name, email, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT(tutor_id) DO UPDATE SET
         last_seen_at = CURRENT_TIMESTAMP,
         name = COALESCE(excluded.name, tutor_directory.name),
         email = COALESCE(excluded.email, tutor_directory.email)`,
    ).bind(workspaceId, auth.orgId ? 'org' : 'user', name, email).run().catch(() => {
      // The directory table may not exist on an un-migrated database.
    })
    try {
      c.executionCtx.waitUntil(upsert)
    } catch (error) {
      console.error('Could not record tutor directory activity', error)
    }
  }

  await next()
})

const newId = () => (globalThis as any).crypto.randomUUID()
const tutorOf = (c: any): string => {
  const auth = getAuth(c)
  return auth!.orgId || auth!.userId!
}

/**
 * Server-side plan gate. Only called when a request would put more children on
 * the roster. Existing data is never blocked or deleted.
 */
async function capacityResponse(c: any, adding: number): Promise<Response | null> {
  if (adding <= 0) return null
  if (await isAdmin(c).catch(() => false)) return null
  const check: CapacityCheck = await checkCapacity(c.env.DB, tutorOf(c), adding)
  if (check.ok) return null
  return c.json(capacityError(check), 403)
}

const MEMBER_STATUSES = ['active', 'on_leave', 'left', 'graduated'] as const
const COUNTED_MEMBER_STATUSES = ['active', 'on_leave']

function memberStatus(value: unknown): string {
  return MEMBER_STATUSES.includes(String(value) as any) ? String(value) : 'active'
}

function countsTowardPlan(status: string): boolean {
  return COUNTED_MEMBER_STATUSES.includes(status)
}

async function tableExists(db: any, tableName: string): Promise<boolean> {
  const row = await db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
  ).bind(tableName).first()
  return Boolean(row)
}

/* ------------------------------------------------------------------ */
/* Legacy billing (rollback switch only)                              */
/* ------------------------------------------------------------------ */

function legacyMonthsDue(joinDate: Date, now: Date): number {
  const dueDay = Math.max(1, joinDate.getDate() - 1)
  const firstDue = new Date(joinDate.getFullYear(), joinDate.getMonth() + 1, dueDay)
  if (now < firstDue) return 0
  let months = (now.getFullYear() - firstDue.getFullYear()) * 12 + (now.getMonth() - firstDue.getMonth())
  if (now.getDate() >= dueDay) months += 1
  return Math.max(months, 0)
}

async function billingEngine(db: any, tutorId: string): Promise<'legacy' | 'enrollment'> {
  const row = await db.prepare(
    'SELECT billing_engine FROM tutor_settings WHERE tutor_id = ?',
  ).bind(tutorId).first()
  return row?.billing_engine === 'legacy' ? 'legacy' : 'enrollment'
}

async function legacyFeeRows(db: any, tutorId: string): Promise<any[]> {
  const students = await db.prepare('SELECT * FROM students WHERE tutor_id = ? AND archived_at IS NULL').bind(tutorId).all()
  const payments = await db.prepare(
    `SELECT p.student_id, SUM(p.amount) AS total_paid
     FROM payments p JOIN students s ON p.student_id = s.id
     WHERE s.tutor_id = ? AND COALESCE(p.voided_at, '') = ''
     GROUP BY p.student_id`,
  ).bind(tutorId).all()
  const paidMap = new Map((payments.results as any[]).map((row) => [row.student_id, Number(row.total_paid || 0)]))
  const now = new Date()

  return (students.results as any[]).map((student) => {
    const joinDate = parseDate(student.joining_date) || now
    const monthsPassed = legacyMonthsDue(joinDate, now)
    const monthlyFee = Number(student.monthly_fee || 0)
    const totalPaid = Number(paidMap.get(student.id) || 0)
    const expected = monthsPassed * monthlyFee
    const pendingMonths = totalPaid >= expected ? 0 : monthlyFee ? Math.ceil((expected - totalPaid) / monthlyFee) : 0
    return {
      student_id: student.id,
      name: student.name,
      class_name: student.class_name,
      school: student.school,
      monthly_fee: monthlyFee,
      months_passed: monthsPassed,
      total_paid: totalPaid,
      paid_months: monthlyFee ? totalPaid / monthlyFee : 0,
      pending_months: pendingMonths,
      status: pendingMonths > 0 ? (pendingMonths > 1 ? 'OVERDUE' : 'PENDING') : 'PAID',
      previous_due: 0,
      current_due: pendingMonths * monthlyFee,
      due_amount: pendingMonths * monthlyFee,
      oldest_due_month: null,
      account_status: 'active',
      review_status: 'confirmed',
      member_count: 0,
      members: [],
      unpaid_months: [],
    }
  })
}

/* ------------------------------------------------------------------ */
/* Serialisation helpers                                              */
/* ------------------------------------------------------------------ */

function cycleSummary(cycle: { key: string; periodStart: string; periodEnd: string; fee: number; status: string; due: boolean }) {
  const start = parseDate(cycle.periodStart)
  const end = parseDate(cycle.periodEnd)
  return {
    key: cycle.key,
    start: cycle.periodStart,
    end: cycle.periodEnd,
    label: start && end ? formatCycleRange(start, end) : cycle.key,
    fee: cycle.fee,
    status: cycle.status,
    due: cycle.due,
  }
}

function feeRow(student: LedgerStudent) {
  const ledger = student.ledger
  return {
    student_id: student.id,
    name: student.name,
    class_name: displayClassName(student),
    school: student.school,
    whatsapp: student.whatsapp,
    monthly_fee: ledger.monthlyFee || Number(student.monthly_fee || 0),
    joining_date: student.joining_date,
    months_passed: ledger.monthsPassed,
    total_paid: ledger.totalPaid,
    paid_months: ledger.paidMonths,
    pending_months: ledger.dueMonths,
    status: ledger.status,
    previous_due: ledger.previousDue,
    current_due: ledger.currentDue,
    due_amount: ledger.totalDue,
    oldest_due_cycle: ledger.oldestUnpaid ? cycleSummary(ledger.oldestUnpaid) : null,
    current_cycle: ledger.currentCycle ? cycleSummary(ledger.currentCycle) : null,
    account_status: student.accountStatus,
    review_status: student.reviewStatus,
    member_count: student.members.length,
    members: student.members.map((member) => ({
      id: member.id,
      name: member.name,
      class_name: member.class_name,
      status: member.status,
    })),
    unpaid_cycles: ledger.dueCycles.map(cycleSummary),
    reminder_count: Number(student.reminder_count || 0),
    last_reminder_at: student.last_reminder_at ?? null,
  }
}

function studentPayload(student: LedgerStudent) {
  return {
    ...student,
    class_name: displayClassName(student),
    ledger: {
      ...student.ledger,
      cycles: student.ledger.cycles,
      payable: student.ledger.payable,
    },
  }
}

async function saveMemberAcademics(
  db: any,
  memberId: string,
  school: string,
  board: string | null,
): Promise<void> {
  await db.prepare(
    `INSERT INTO student_member_academics (member_id, school, board)
     VALUES (?, ?, ?)
     ON CONFLICT(member_id) DO UPDATE SET
       school = excluded.school,
       board = excluded.board,
       updated_at = CURRENT_TIMESTAMP`,
  ).bind(memberId, school, board).run()
}

/* ------------------------------------------------------------------ */
/* Students                                                            */
/* ------------------------------------------------------------------ */

api.get('/students', async (c) => {
  const tutorId = tutorOf(c)
  const students = await loadTutorLedger(c.env.DB, tutorId)
  return c.json(students.map(studentPayload))
})

api.post('/students', async (c) => {
  const tutorId = tutorOf(c)
  const body = await c.req.json()
  const id = newId()
  const joiningDate = String(body.joining_date || todayISO()).slice(0, 10)

  const members: Array<{
    name: string
    class_name: string
    status?: string
    school?: string
    board?: string | null
  }> =
    Array.isArray(body.members) && body.members.length > 0
      ? body.members
      : String(body.name || '')
          .split('|')
          .map((name, index) => ({
            name: name.trim(),
            class_name: String(body.class_name || '').split('|')[index]?.trim() || '',
          }))
          .filter((member) => member.name)
  const memberDetails = members.map((member) => ({
    ...member,
    school: String(member.school === undefined ? body.school ?? '' : member.school).trim(),
    board: String(member.board === undefined ? body.board ?? '' : member.board ?? '').trim() || null,
  }))
  if (memberDetails.length === 0 || memberDetails.some((member) => !member.name.trim() || !member.class_name.trim())) {
    return c.json({ error: 'Add at least one child with a name and class.' }, 400)
  }
  if (memberDetails.some((member) => !member.school)) {
    return c.json({ error: 'School is required for every child.' }, 400)
  }
  const accountSchool = String(body.school || memberDetails[0].school).trim()
  const accountBoard = String(body.board ?? memberDetails[0].board ?? '').trim() || null

  const adding = memberDetails.filter((member) => countsTowardPlan(memberStatus(member.status))).length
  const capacity = await capacityResponse(c, adding)
  if (capacity) return capacity

  await c.env.DB.prepare(
    `INSERT INTO students (id, tutor_id, name, class_name, school, board, whatsapp, monthly_fee, joining_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
  ).bind(
    id, tutorId, body.name, body.class_name, accountSchool, accountBoard,
    body.whatsapp || null, Number(body.monthly_fee || 0), joiningDate,
  ).run()

  for (const member of memberDetails) {
    const memberId = newId()
    await c.env.DB.prepare(
      `INSERT INTO student_members (id, student_id, name, class_name, status, joined_on)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(memberId, id, member.name.trim(), member.class_name.trim(), member.status || 'active', joiningDate).run()
    await saveMemberAcademics(c.env.DB, memberId, member.school, member.board)
  }

  await c.env.DB.prepare(
    `INSERT INTO student_enrollments (id, student_id, start_date, monthly_fee, class_snapshot, review_status)
     VALUES (?, ?, ?, ?, ?, 'confirmed')`,
  ).bind(newId(), id, joiningDate, Number(body.monthly_fee || 0), body.class_name || '').run()

  return c.json({ id, message: 'Student created successfully' })
})

api.post('/students/bulk', async (c) => {
  const tutorId = tutorOf(c)
  const body = await c.req.json()
  const students = Array.isArray(body.students) ? body.students as any[] : []

  // Parse and validate the whole batch first. Capacity is checked before any
  // row is written, so a partially imported batch can never happen.
  const prepared: Array<{
    source: any
    memberDetails: any[]
    accountSchool: string
    accountClass: string
    joiningDate: string
  }> = []

  for (const s of students) {
    const childRows = Array.isArray(s.members) && s.members.length > 0
      ? s.members
      : String(s.name || '')
          .split('|')
          .map((name: string, index: number) => ({
            name: name.trim(),
            class_name: String(s.class_name || '').split('|')[index]?.trim() || '',
          }))
          .filter((member: { name: string }) => member.name)
    const memberDetails = childRows.map((member: {
      name: string
      class_name: string
      school?: string
      board?: string | null
      status?: string
    }) => ({
      ...member,
      school: String(member.school === undefined ? s.school ?? '' : member.school).trim(),
      board: String(member.board === undefined ? s.board ?? '' : member.board ?? '').trim() || null,
    }))
    const accountSchool = String(s.school || memberDetails[0]?.school || '').trim()
    const accountClass = String(s.class_name || memberDetails.map((member: { class_name: string }) => member.class_name).join(' | ')).trim()
    if (
      !s.name
      || !accountClass
      || !accountSchool
      || !s.monthly_fee
      || !s.joining_date
      || memberDetails.length === 0
      || memberDetails.some((member: { name: string; class_name: string; school: string }) =>
        !member.name.trim() || !member.class_name.trim() || !member.school)
    ) continue

    prepared.push({
      source: s,
      memberDetails,
      accountSchool,
      accountClass,
      joiningDate: String(s.joining_date).slice(0, 10),
    })
  }

  const adding = prepared.reduce(
    (sum, row) => sum + row.memberDetails.filter(
      (member) => countsTowardPlan(memberStatus(member.status)),
    ).length,
    0,
  )
  const capacity = await capacityResponse(c, adding)
  if (capacity) return capacity

  let inserted = 0
  for (const row of prepared) {
    const s = row.source
    const id = newId()

    await c.env.DB.prepare(
      `INSERT INTO students (id, tutor_id, name, class_name, school, board, whatsapp, monthly_fee, joining_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    ).bind(
      id, tutorId, s.name, row.accountClass, row.accountSchool,
      String(s.board ?? row.memberDetails[0].board ?? '').trim() || null,
      s.whatsapp || null, Number(s.monthly_fee), row.joiningDate,
    ).run()

    for (const member of row.memberDetails) {
      const memberId = newId()
      await c.env.DB.prepare(
        `INSERT INTO student_members (id, student_id, name, class_name, status, joined_on)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(
        memberId, id, member.name.trim(), member.class_name.trim(),
        memberStatus(member.status), row.joiningDate,
      ).run()
      await saveMemberAcademics(c.env.DB, memberId, member.school, member.board)
    }

    await c.env.DB.prepare(
      `INSERT INTO student_enrollments (id, student_id, start_date, monthly_fee, class_snapshot, review_status)
       VALUES (?, ?, ?, ?, ?, 'confirmed')`,
    ).bind(newId(), id, row.joiningDate, Number(s.monthly_fee), row.accountClass).run()

    inserted++
  }

  return c.json({ message: `${inserted} students imported successfully`, count: inserted })
})

api.get('/students/:id', async (c) => {
  const tutorId = tutorOf(c)
  const student = await loadStudentLedger(c.env.DB, tutorId, c.req.param('id'))
  if (!student) return c.json({ error: 'Not found' }, 404)
  return c.json(studentPayload(student))
})

api.put('/students/:id', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')
  const body = await c.req.json()

  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const joiningDate = String(body.joining_date || student.joining_date).slice(0, 10)
  const parsedJoiningDate = parseDate(joiningDate)
  if (!parsedJoiningDate || joiningDate > todayISO()) {
    return c.json({ error: 'A valid joining date no later than today is required.' }, 400)
  }
  const joiningDateChanged = joiningDate !== String(student.joining_date).slice(0, 10)
  const joiningEnrollment = student.enrollments.find(
    (enrollment) => enrollment.start_date === student.joining_date,
  ) || student.enrollments[0]
  if (joiningDateChanged && joiningEnrollment) {
    const enrollmentIndex = student.enrollments.findIndex((enrollment) => enrollment.id === joiningEnrollment.id)
    const previousEnrollment = student.enrollments[enrollmentIndex - 1]
    const nextEnrollment = student.enrollments[enrollmentIndex + 1]
    if (
      (joiningEnrollment.end_date && joiningDate > joiningEnrollment.end_date)
      || (previousEnrollment && (!previousEnrollment.end_date || joiningDate <= previousEnrollment.end_date))
      || (nextEnrollment && joiningDate >= nextEnrollment.start_date)
    ) {
      return c.json({
        error: 'This date would overlap another billing period. Use the Billing start action to create a new billing block.',
      }, 400)
    }

    const paidCycleCount = student.ledger.cycles.filter(
      (cycle) => cycle.enrollmentId === joiningEnrollment.id && cycle.paid,
    ).length
    if (paidCycleCount > 0 && body.confirm_joining_date_change !== true) {
      return c.json({
        error: `Changing this date affects ${paidCycleCount} paid billing cycle(s). Existing payment records will stay unchanged and may no longer match their corrected cycles. Continue?`,
        requires_confirmation: true,
      }, 409)
    }
  }

  const newFee = Number(body.monthly_fee ?? student.monthly_fee)
  const activeEnrollment = student.enrollments.find((enrollment) => !enrollment.end_date)
  const memberDetails = Array.isArray(body.members)
    ? body.members.map((member: {
        id?: string
        name: string
        class_name: string
        status?: string
        school?: string
        board?: string | null
      }) => {
        const existing = student.members.find((item) => item.id === member.id)
        return {
          ...member,
          school: String(
            member.school === undefined
              ? existing?.school ?? body.school ?? student.school ?? ''
              : member.school,
          ).trim(),
          board: String(
            member.board === undefined
              ? existing?.board ?? body.board ?? student.board ?? ''
              : member.board ?? '',
          ).trim() || null,
        }
      })
    : null
  if (memberDetails && memberDetails.some((member: { name: string; class_name: string; school: string }) =>
    !member.name.trim() || !member.class_name.trim() || !member.school)
  ) {
    return c.json({ error: 'Every child must have a name, class, and school.' }, 400)
  }

  // Only positive changes consume plan slots: a new child, or a left/graduated
  // child being reactivated. Renames and fee edits are always allowed.
  if (memberDetails && student.accountStatus !== 'left') {
    let adding = 0
    for (const member of memberDetails) {
      const nextStatus = memberStatus(member.status)
      if (!countsTowardPlan(nextStatus)) continue
      if (!member.id) {
        adding++
        continue
      }
      const existing = student.members.find((item) => item.id === member.id)
      if (!existing || !countsTowardPlan(existing.status)) adding++
    }
    const capacity = await capacityResponse(c, adding)
    if (capacity) return capacity
  }

  const accountSchool = String(
    body.school || memberDetails?.find((member: { school: string }) => member.school)?.school || student.school,
  ).trim()
  const accountBoard = String(body.board ?? memberDetails?.[0]?.board ?? student.board ?? '').trim() || null

  const accountUpdates = [
    c.env.DB.prepare(
      `UPDATE students
       SET name = ?, class_name = ?, school = ?, board = ?, whatsapp = ?, monthly_fee = ?, joining_date = ?
       WHERE id = ? AND tutor_id = ?`,
    ).bind(
      body.name, body.class_name, accountSchool, accountBoard, body.whatsapp || null,
      newFee, joiningDate, id, tutorId,
    ),
  ]
  if (joiningDateChanged && joiningEnrollment) {
    accountUpdates.push(
      c.env.DB.prepare(
        `UPDATE student_enrollments SET start_date = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND student_id = ?`,
      ).bind(joiningDate, joiningEnrollment.id, id),
    )
  }
  await c.env.DB.batch(accountUpdates)

  if (memberDetails) {
    for (const member of memberDetails) {
      if (!member?.name) continue
      const status = ['active', 'on_leave', 'left', 'graduated'].includes(member.status)
        ? member.status
        : 'active'

      if (!member.id) {
        const memberId = newId()
        await c.env.DB.prepare(
          `INSERT INTO student_members (id, student_id, name, class_name, status, joined_on)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).bind(
          memberId,
          id,
          String(member.name).trim(),
          String(member.class_name || '').trim(),
          status,
          formatDate(todayDate()),
        ).run()
        await saveMemberAcademics(c.env.DB, memberId, member.school, member.board)
        continue
      }

      await c.env.DB.prepare(
        `UPDATE student_members
         SET name = ?, class_name = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND student_id = ?`,
      ).bind(
        member.name,
        member.class_name,
        status,
        member.id,
        id,
      ).run()
      await saveMemberAcademics(c.env.DB, member.id, member.school, member.board)
    }
  } else {
    const names = String(body.name || '').split('|').map((name: string) => name.trim()).filter(Boolean)
    const classes = String(body.class_name || '').split('|').map((cls: string) => cls.trim())
    if (names.length === student.members.length) {
      for (let index = 0; index < student.members.length; index++) {
        await c.env.DB.prepare(
          `UPDATE student_members SET name = ?, class_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
        ).bind(names[index], classes[index] || classes[classes.length - 1] || '', student.members[index].id).run()
      }
    }
  }

  if (activeEnrollment && newFee !== Number(activeEnrollment.monthly_fee)) {
    // A negotiated fee change applies from the next cycle. Close the old block
    // yesterday and start a new one today so past cycles keep their old fee.
    const today = todayDate()
    const yesterday = formatDate(addDays(today, -1))
    await c.env.DB.prepare(
      `UPDATE student_enrollments
       SET end_date = ?, end_reason = 'closed', updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).bind(yesterday, activeEnrollment.id).run()
    await c.env.DB.prepare(
      `INSERT INTO student_enrollments (id, student_id, start_date, monthly_fee, class_snapshot, review_status, notes)
       VALUES (?, ?, ?, ?, ?, 'confirmed', 'Fee updated')`,
    ).bind(newId(), id, formatDate(today), newFee, body.class_name || student.class_name).run()
  } else if (activeEnrollment) {
    await c.env.DB.prepare(
      `UPDATE student_enrollments SET class_snapshot = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    ).bind(body.class_name || student.class_name, activeEnrollment.id).run()
  }

  return c.json({ message: 'Student updated successfully' })
})

/**
 * Set a family's billing start date. This is the anchor for every cycle
 * (24 Nov -> 24 Dec -> 24 Jan), so changing it starts a fresh billing block
 * from that date. Old payments stay on record but are not attached to any
 * cycle, so they do not settle the new cycles.
 */
api.post('/students/:id/billing-start', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))

  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const startDate = String(body.start_date || '').slice(0, 10)
  const start = parseDate(startDate)
  if (!start) return c.json({ error: 'A valid billing start date is required.' }, 400)

  const fee = Number(body.monthly_fee ?? student.ledger.monthlyFee ?? student.monthly_fee ?? 0)
  if (!fee || fee <= 0) return c.json({ error: 'A monthly fee is required.' }, 400)

  // Re-opening a left account can put its children back on the roster.
  if (student.accountStatus === 'left') {
    const counted = student.members.filter((member) => countsTowardPlan(member.status)).length
    const capacity = await capacityResponse(c, counted > 0 ? counted : 1)
    if (capacity) return capacity
  }

  // Close every open block, then open one from the new date. Closing first
  // keeps the "one active enrollment" rule intact.
  const today = todayDate()
  const endDate = start <= today
    ? formatDate(addDays(start, -1))
    : formatDate(today)
  await c.env.DB.prepare(
    `UPDATE student_enrollments
     SET end_date = ?, end_reason = 'closed', updated_at = CURRENT_TIMESTAMP
     WHERE student_id = ? AND end_date IS NULL`,
  ).bind(endDate, id).run()

  await c.env.DB.prepare(
    `INSERT INTO student_enrollments
       (id, student_id, start_date, monthly_fee, class_snapshot, review_status, notes)
     VALUES (?, ?, ?, ?, ?, 'confirmed', 'Billing start set')`,
  ).bind(newId(), id, startDate, fee, displayClassName(student)).run()

  await c.env.DB.prepare(
    `UPDATE students SET monthly_fee = ?, joining_date = ?, status = 'active', archived_at = NULL WHERE id = ? AND tutor_id = ?`,
  ).bind(fee, startDate, id, tutorId).run()

  const refreshed = await loadStudentLedger(c.env.DB, tutorId, id)
  return c.json({
    message: `Billing now starts ${startDate}. Cycles run every month from this day.`,
    ledger: refreshed?.ledger,
  })
})

api.delete('/students/:id', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')

  const student = await c.env.DB.prepare(
    'SELECT id FROM students WHERE id = ? AND tutor_id = ?',
  ).bind(id, tutorId).first()
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const statements = []
  if (await tableExists(c.env.DB, 'payments_dedup_archive')) {
    statements.push(
      c.env.DB.prepare('DELETE FROM payments_dedup_archive WHERE student_id = ?').bind(id),
    )
  }
  statements.push(
    c.env.DB.prepare('DELETE FROM students WHERE id = ? AND tutor_id = ?').bind(id, tutorId),
  )
  await c.env.DB.batch(statements)

  return c.json({ message: 'Student and associated records permanently deleted.' })
})

api.get('/students/:id/fees', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')
  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const payments = await c.env.DB.prepare(
    'SELECT * FROM payments WHERE student_id = ? ORDER BY payment_date DESC, created_at DESC',
  ).bind(id).all()

  return c.json({
    payments: payments.results,
    ledger: student.ledger,
    student: studentPayload(student),
  })
})

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

api.post('/students/:id/payments', async (c) => {
  const tutorId = tutorOf(c)
  const studentId = c.req.param('id')
  const body = await c.req.json()
  const orgId = tutorOf(c)

  const student = await loadStudentLedger(c.env.DB, tutorId, studentId)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const requestedKeys = Array.isArray(body.cycle_keys)
    ? body.cycle_keys.map((key: unknown) => String(key).slice(0, 10))
    : [String(body.cycle_key || '').slice(0, 10)].filter(Boolean)
  if (requestedKeys.length === 0) return c.json({ error: 'Choose at least one billing cycle.' }, 400)

  const cycles: Array<{ key: string; cycle: LedgerCycle | undefined }> = requestedKeys.map((key: string) => {
    const cycle = student.ledger.cycles.find((item) => item.key === key)
    return { key, cycle }
  })
  for (const { key, cycle } of cycles) {
    if (!cycle) {
      return c.json({ error: `No billing cycle starts on ${key} for this account.` }, 400)
    }
    if (cycle.paid) {
      return c.json({ error: `A payment is already recorded for ${key}.` }, 409)
    }
  }

  const paymentMode = String(body.payment_mode || 'Cash').trim()
  if (!['Cash', 'Online'].includes(paymentMode)) {
    return c.json({ error: 'Payment mode must be Cash or Online' }, 400)
  }

  const paymentDate = body.payment_date
    ? String(body.payment_date).slice(0, 10)
    : todayISO()

  const statements = []
  for (const { key, cycle } of cycles) {
    statements.push(
      c.env.DB.prepare(
        `INSERT INTO payments
           (id, student_id, amount, payment_date, billing_period, billing_month, cycle_key, payment_mode, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        newId(), studentId, Number(cycle!.fee), paymentDate, key, key.slice(0, 7),
        key, paymentMode, body.notes || '',
      ),
    )
  }
  await c.env.DB.batch(statements)

  const warning = await refreshPaymentReminderState(
    c.env.DB,
    orgId,
    student,
    cycles.map(({ key }) => key),
  )

  return c.json({
    message: cycles.length === 1
      ? 'Payment recorded successfully'
      : `${cycles.length} cycle payments recorded successfully`,
    count: cycles.length,
    total: cycles.reduce((sum: number, entry) => sum + Number(entry.cycle!.fee), 0),
    warning,
  })
})

async function activePayments(db: any, studentId: string) {
  const result = await db.prepare(
    `SELECT * FROM payments WHERE student_id = ? AND COALESCE(voided_at, '') = '' ORDER BY payment_date ASC`,
  ).bind(studentId).all()
  return (result.results || []) as any[]
}

async function refreshPaymentReminderState(
  db: any,
  orgId: string,
  student: LedgerStudent,
  cycleKeys: string[],
): Promise<string | null> {
  try {
    for (const key of cycleKeys) {
      await clearRemindersForCycle(db, orgId, student.id, key)
    }
    const refreshed = buildLedger(student.enrollments, await activePayments(db, student.id))
    await resetReminderCounterIfClear(db, student.id, refreshed.totalDue)
    return null
  } catch (error) {
    console.error('Payment was saved, but reminder state could not be refreshed', error)
    return 'The payment was saved, but reminder status could not be updated. Please refresh and check reminders.'
  }
}

api.put('/payments/:id', async (c) => {
  const tutorId = tutorOf(c)
  const paymentId = c.req.param('id')
  const body = await c.req.json()
  const orgId = tutorOf(c)

  const payment = await c.env.DB.prepare(
    'SELECT p.* FROM payments p JOIN students s ON p.student_id = s.id WHERE p.id = ? AND s.tutor_id = ?',
  ).bind(paymentId, tutorId).first()
  if (!payment) return c.json({ error: 'Payment not found' }, 404)
  if (payment.voided_at) return c.json({ error: 'This payment has been voided.' }, 400)

  const student = await loadStudentLedger(c.env.DB, tutorId, payment.student_id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const requestedKey = String(body.cycle_key || payment.cycle_key || '').slice(0, 10)
  if (!requestedKey) return c.json({ error: 'Choose a billing cycle.' }, 400)

  const cycle = student.ledger.cycles.find((item) => item.key === requestedKey)
  if (!cycle) {
    return c.json({ error: `No billing cycle starts on ${requestedKey}.` }, 400)
  }
  if (cycle.paid && cycle.paymentId !== paymentId) {
    return c.json({ error: `A payment is already recorded for ${requestedKey}.` }, 409)
  }

  const paymentMode = String(body.payment_mode || 'Cash').trim()
  if (!['Cash', 'Online'].includes(paymentMode)) {
    return c.json({ error: 'Payment mode must be Cash or Online' }, 400)
  }

  await c.env.DB.prepare(
    `UPDATE payments
     SET amount = ?, billing_period = ?, billing_month = ?, cycle_key = ?, payment_mode = ?, notes = ?
     WHERE id = ?`,
  ).bind(
    Number(cycle.fee), requestedKey, requestedKey.slice(0, 7), requestedKey,
    paymentMode, body.notes || '', paymentId,
  ).run()

  const warning = await refreshPaymentReminderState(c.env.DB, orgId, student, [requestedKey])

  return c.json({ message: 'Payment updated successfully', warning })
})

api.delete('/payments/:id', async (c) => {
  const tutorId = tutorOf(c)
  const paymentId = c.req.param('id')

  const payment = await c.env.DB.prepare(
    'SELECT p.id, p.student_id FROM payments p JOIN students s ON p.student_id = s.id WHERE p.id = ? AND s.tutor_id = ?',
  ).bind(paymentId, tutorId).first()
  if (!payment) return c.json({ error: 'Payment not found' }, 404)

  const statements = []
  if (await tableExists(c.env.DB, 'payments_dedup_archive')) {
    statements.push(
      c.env.DB.prepare('DELETE FROM payments_dedup_archive WHERE id = ?').bind(paymentId),
    )
  }
  statements.push(
    c.env.DB.prepare('DELETE FROM payments WHERE id = ? AND student_id = ?').bind(paymentId, payment.student_id),
  )
  await c.env.DB.batch(statements)

  return c.json({ message: 'Payment permanently deleted.' })
})

/* ------------------------------------------------------------------ */
/* Fees, overdue and metrics                                           */
/* ------------------------------------------------------------------ */

api.get('/fees', async (c) => {
  const tutorId = tutorOf(c)
  const engine = await billingEngine(c.env.DB, tutorId)
  if (engine === 'legacy') return c.json(await legacyFeeRows(c.env.DB, tutorId))

  const students = await loadTutorLedger(c.env.DB, tutorId)
  return c.json(students.map(feeRow))
})

api.get('/overdue', async (c) => {
  const tutorId = tutorOf(c)
  const students = await loadTutorLedger(c.env.DB, tutorId)
  return c.json(students.filter((student) => student.ledger.status === 'OVERDUE').map(feeRow))
})

api.get('/attendance', async (c) => {
  const tutorId = tutorOf(c)
  const date = c.req.query('date') || todayISO()

  const students = await c.env.DB.prepare(
    'SELECT id, name, class_name FROM students WHERE tutor_id = ? AND archived_at IS NULL ORDER BY name ASC',
  ).bind(tutorId).all()

  const records = await c.env.DB.prepare(
    'SELECT a.* FROM attendance a JOIN students s ON a.student_id = s.id WHERE s.tutor_id = ? AND a.date = ?',
  ).bind(tutorId, date).all()

  const attendanceMap = new Map((records.results as any[]).map((row) => [row.student_id, row.status]))

  return c.json((students.results as any[]).map((student) => ({
    student_id: student.id,
    name: student.name,
    class_name: student.class_name,
    status: attendanceMap.get(student.id) || null,
  })))
})

api.post('/attendance', async (c) => {
  const body = await c.req.json()
  const date = body.date
  const records = body.records || []

  for (const record of records) {
    await c.env.DB.prepare('DELETE FROM attendance WHERE student_id = ? AND date = ?').bind(record.student_id, date).run()
    if (record.status) {
      await c.env.DB.prepare(
        'INSERT INTO attendance (id, student_id, date, status) VALUES (?, ?, ?, ?)',
      ).bind(newId(), record.student_id, date, record.status).run()
    }
  }

  return c.json({ message: 'Attendance updated successfully' })
})

api.get('/metrics', async (c) => {
  const tutorId = tutorOf(c)
  const engine = await billingEngine(c.env.DB, tutorId)
  const now = new Date()
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  const trendKeys: string[] = []
  for (let back = 5; back >= 0; back--) {
    const date = new Date(now.getFullYear(), now.getMonth() - back, 1)
    trendKeys.push(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`)
  }
  const trend = new Map(trendKeys.map((key) => [key, { month: key, cash: 0, online: 0, total: 0 }]))

  // Collections are tracked by the date cash was received (payment_date).
  const collected = await c.env.DB.prepare(
    `SELECT p.payment_date, p.payment_mode, p.amount
     FROM payments p JOIN students s ON p.student_id = s.id
     WHERE s.tutor_id = ? AND COALESCE(p.voided_at, '') = ''`,
  ).bind(tutorId).all()

  let cashThisMonth = 0
  let onlineThisMonth = 0
  for (const row of collected.results as any[]) {
    const key = String(row.payment_date || '').slice(0, 7)
    const bucket = trend.get(key)
    if (!bucket) continue
    const amount = Number(row.amount || 0)
    const isOnline = String(row.payment_mode || 'Cash').toLowerCase() === 'online'
    if (isOnline) bucket.online += amount
    else bucket.cash += amount
    bucket.total += amount
    if (key === thisMonth) {
      if (isOnline) onlineThisMonth += amount
      else cashThisMonth += amount
    }
  }

  const studentCount = await c.env.DB.prepare(
    'SELECT COUNT(*) AS c FROM students WHERE tutor_id = ? AND archived_at IS NULL',
  ).bind(tutorId).first('c')

  if (engine === 'legacy') {
    const rows = await legacyFeeRows(c.env.DB, tutorId)
    const feeDue = rows.reduce((sum, row) => sum + Number(row.due_amount || 0), 0)
    const overdue = rows.filter((row) => row.status === 'OVERDUE').length
    return c.json({
      totalStudents: Number(studentCount || 0),
      activeStudents: Number(studentCount || 0),
      onLeaveStudents: 0,
      leftStudents: 0,
      feeCollected: cashThisMonth + onlineThisMonth,
      feeCollectedCash: cashThisMonth,
      feeCollectedOnline: onlineThisMonth,
      feeDue,
      overdue,
      pending: rows.filter((row) => row.status === 'PENDING').length,
      reviewCount: 0,
      month: thisMonth,
      collectionTrend: trendKeys.map((key) => trend.get(key)),
      engine,
    })
  }

  const students = await loadTutorLedger(c.env.DB, tutorId)
  const feeDue = students.reduce((sum, student) => sum + student.ledger.totalDue, 0)
  const overdue = students.filter((student) => student.ledger.status === 'OVERDUE').length
  const pending = students.filter((student) => student.ledger.status === 'PENDING').length
  const reviewCount = students.filter((student) => student.reviewStatus === 'needs_review').length

  return c.json({
    totalStudents: students.length,
    activeStudents: students.filter((student) => student.accountStatus === 'active').length,
    onLeaveStudents: students.filter((student) => student.accountStatus === 'on_leave').length,
    leftStudents: students.filter((student) => student.accountStatus === 'left').length,
    feeCollected: cashThisMonth + onlineThisMonth,
    feeCollectedCash: cashThisMonth,
    feeCollectedOnline: onlineThisMonth,
    feeDue,
    overdue,
    pending,
    reviewCount,
    month: thisMonth,
    collectionTrend: trendKeys.map((key) => trend.get(key)),
    engine,
  })
})

/* ------------------------------------------------------------------ */
/* Reminders                                                           */
/* ------------------------------------------------------------------ */

api.get('/students/:id/reminders', async (c) => {
  const tutorId = tutorOf(c)
  const orgId = tutorId
  const studentId = c.req.param('id')

  const student = await c.env.DB.prepare(
    'SELECT id FROM students WHERE id = ? AND tutor_id = ?',
  ).bind(studentId, tutorId).first()
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const rows = await c.env.DB.prepare(
    `SELECT id, student_id, student_name, whatsapp, message, reminder_number, billing_month,
            period_start, period_end, due_date, monthly_fee, created_at, sent_at, cleared_at, status, source
     FROM fee_reminders
     WHERE org_id = ? AND student_id = ?
     ORDER BY created_at DESC LIMIT 100`,
  ).bind(orgId, studentId).all()

  return c.json(rows.results)
})

api.post('/students/:id/reminders', async (c) => {
  const tutorId = tutorOf(c)
  const student = await loadStudentLedger(c.env.DB, tutorId, c.req.param('id'))
  if (!student) return c.json({ error: 'Student not found' }, 404)
  if (student.ledger.totalDue <= 0) {
    return c.json({ error: 'There are no outstanding dues to remind about.' }, 400)
  }

  const prefs = await getReminderPreferences(c.env.DB, tutorId)
  const reminder = await createReminder(c.env.DB, student, 'manual', {
    template: prefs.template,
    tutorName: prefs.displayName,
  })
  if (!reminder) return c.json({ error: 'Could not create a reminder.' }, 400)
  return c.json(reminder, 201)
})

async function notifyReminderDigests(env: any, tutors: Array<{ tutorId: string; count: number }>) {
  if (tutors.length === 0) return
  await Promise.allSettled(tutors.map((tutor) => sendPushToTutor(env, tutor.tutorId, {
    title: tutor.count === 1 ? '1 fee reminder is ready' : `${tutor.count} fee reminders are ready`,
    body: 'Open Tuition Bit to review and send them on WhatsApp.',
    url: '/reminders',
    tag: `reminders-${todayIST()}`,
  })))
}

api.post('/trigger-reminders', async (c) => {
  const result = await checkAndCreateReminders(c.env)
  try {
    c.executionCtx.waitUntil(notifyReminderDigests(c.env, result.tutors))
  } catch {
    await notifyReminderDigests(c.env, result.tutors)
  }
  return c.json({ message: 'Reminder check complete', created: result.created })
})

api.route('/reminders', remindersRoute)

/* ------------------------------------------------------------------ */
/* Lifecycle: leave / left / resume                                    */
/* ------------------------------------------------------------------ */

async function closeActiveEnrollment(
  db: any,
  student: LedgerStudent,
  effectiveDate: string,
  reason: 'leave' | 'left' | 'closed',
  expectedReturnDate?: string | null,
) {
  const active = student.enrollments.find((enrollment) => !enrollment.end_date)
  if (!active) return false
  await db.prepare(
    `UPDATE student_enrollments
     SET end_date = ?, end_reason = ?, expected_return_date = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
  ).bind(effectiveDate, reason, expectedReturnDate || null, active.id).run()
  return true
}

api.post('/students/:id/leave', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const effectiveDate = String(body.effective_date || todayISO()).slice(0, 10)
  if (!parseDate(effectiveDate)) return c.json({ error: 'A valid leave date is required.' }, 400)

  const closed = await closeActiveEnrollment(c.env.DB, student, effectiveDate, 'leave', body.expected_return_date || null)
  if (!closed) return c.json({ error: 'This account is not currently enrolled.' }, 400)

  await c.env.DB.prepare(`UPDATE students SET status = 'on_leave' WHERE id = ?`).bind(id).run()
  await c.env.DB.prepare(
    `UPDATE student_members SET status = 'on_leave', updated_at = CURRENT_TIMESTAMP
     WHERE student_id = ? AND status = 'active'`,
  ).bind(id).run()

  return c.json({ message: `Marked on leave from ${effectiveDate}. No dues will be generated until the account resumes.` })
})

api.post('/students/:id/left', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const effectiveDate = String(body.effective_date || todayISO()).slice(0, 10)
  if (!parseDate(effectiveDate)) return c.json({ error: 'A valid leaving date is required.' }, 400)

  const closed = await closeActiveEnrollment(c.env.DB, student, effectiveDate, 'left')
  if (!closed) return c.json({ error: 'This account is not currently enrolled.' }, 400)

  await c.env.DB.prepare(`UPDATE students SET status = 'left' WHERE id = ?`).bind(id).run()
  await c.env.DB.prepare(
    `UPDATE student_members SET status = 'left', left_on = ?, updated_at = CURRENT_TIMESTAMP
     WHERE student_id = ? AND status IN ('active', 'on_leave')`,
  ).bind(effectiveDate, id).run()

  return c.json({ message: `Marked as left from ${effectiveDate}. Previous dues stay tracked.` })
})

api.post('/students/:id/resume', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))
  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  if (student.enrollments.some((enrollment) => !enrollment.end_date)) {
    return c.json({ error: 'This account is already active.' }, 400)
  }

  const startDate = String(body.start_date || todayISO()).slice(0, 10)
  if (!parseDate(startDate)) return c.json({ error: 'A valid resume date is required.' }, 400)

  // Resuming a left account brings its children back onto the roster.
  if (student.accountStatus === 'left') {
    const returning = student.members.filter(
      (member) => ['active', 'on_leave', 'left'].includes(member.status),
    ).length
    const capacity = await capacityResponse(c, returning > 0 ? returning : 1)
    if (capacity) return capacity
  }

  const fee = Number(body.monthly_fee ?? student.ledger.monthlyFee ?? student.monthly_fee ?? 0)
  if (!fee || fee <= 0) return c.json({ error: 'A monthly fee is required.' }, 400)

  const className = String(body.class_name || displayClassName(student))
  const closed = [...student.enrollments]
    .filter((enrollment) => enrollment.end_date)
    .sort((a, b) => String(b.end_date).localeCompare(String(a.end_date)))[0]

  // Same-month rejoin resumes the existing block instead of double-billing.
  if (closed && String(closed.end_date).slice(0, 7) === startDate.slice(0, 7)) {
    await c.env.DB.prepare(
      `UPDATE student_enrollments
       SET end_date = NULL, end_reason = NULL, expected_return_date = NULL,
           monthly_fee = ?, class_snapshot = ?, review_status = 'confirmed',
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).bind(fee, className, closed.id).run()
  } else {
    await c.env.DB.prepare(
      `INSERT INTO student_enrollments
         (id, student_id, start_date, monthly_fee, class_snapshot, review_status, notes)
       VALUES (?, ?, ?, ?, ?, 'confirmed', ?)`,
    ).bind(newId(), id, startDate, fee, className, body.notes || 'Resumed').run()
  }

  await c.env.DB.prepare(
    `UPDATE students SET status = 'active', monthly_fee = ?, archived_at = NULL WHERE id = ?`,
  ).bind(fee, id).run()
  await c.env.DB.prepare(
    `UPDATE student_members SET status = 'active', left_on = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE student_id = ? AND status IN ('on_leave', 'left')`,
  ).bind(id).run()

  return c.json({ message: `Resumed from ${startDate}. Previous dues are still tracked.` })
})

/* ------------------------------------------------------------------ */
/* Bulk promotion                                                      */
/* ------------------------------------------------------------------ */

const NEXT_CLASS: Record<string, string> = {
  nursery: 'L.KG',
  lkg: 'U.KG',
  ukg: '1st',
  jrkg: 'SR.KG',
  srkg: '1st',
  '1st': '2nd',
  '2nd': '3rd',
  '3rd': '4th',
  '4th': '5th',
  '5th': '6th',
  '6th': '7th',
  '7th': '8th',
  '8th': '9th',
  '9th': '10th',
  '10th': '11th',
  '11th': '12th',
  '12th': 'Graduated',
}

function nextClassFor(className: string): string {
  const key = String(className || '').trim().toLowerCase().replace(/[\s.]+/g, '')
  return NEXT_CLASS[key] || ''
}

api.get('/promotions/preview', async (c) => {
  const tutorId = tutorOf(c)
  const effectiveDate = String(c.req.query('effective_date') || todayISO()).slice(0, 10)
  const students = await loadTutorLedger(c.env.DB, tutorId)

  const accounts = students
    .filter((student) => student.accountStatus !== 'left')
    .map((student) => ({
      student_id: student.id,
      name: student.name,
      school: student.school,
      account_status: student.accountStatus,
      monthly_fee: student.ledger.monthlyFee || Number(student.monthly_fee || 0),
      current_classes: displayClassName(student),
      review_status: student.reviewStatus,
      members: student.members.map((member) => ({
        id: member.id,
        name: member.name,
        class_name: member.class_name,
        status: member.status,
        next_class: nextClassFor(member.class_name),
      })),
    }))

  return c.json({ effective_date: effectiveDate, accounts })
})

api.post('/promotions/apply', async (c) => {
  const tutorId = tutorOf(c)
  const body = await c.req.json()
  const effectiveDate = String(body.effective_date || todayISO()).slice(0, 10)
  const effective = parseDate(effectiveDate)
  if (!effective) return c.json({ error: 'A valid effective date is required.' }, 400)

  const accounts = Array.isArray(body.accounts) ? body.accounts : []
  if (accounts.length === 0) return c.json({ error: 'No accounts were selected for promotion.' }, 400)

  // A promotion can also reactivate a left child (or close one). Check the net
  // effect before writing the batch.
  let promotionDelta = 0
  for (const account of accounts as any[]) {
    const student = await loadStudentLedger(c.env.DB, tutorId, account.student_id)
    if (!student) continue
    const updates = new Map<string, any>(
      (account.members || []).map((member: any) => [member.id, member]),
    )
    const accountCounted = student.accountStatus !== 'left'

    for (const member of student.members) {
      const update = updates.get(member.id)
      if (!update) continue
      const action = String(update.action || 'promote')
      const wasCounted = accountCounted && countsTowardPlan(member.status)
      let willCount = wasCounted

      if (action === 'left' || action === 'graduated') {
        willCount = false
      } else if (action === 'promote') {
        const newClass = String(update.new_class || nextClassFor(member.class_name) || member.class_name)
        willCount = newClass.toLowerCase() !== 'graduated'
      }

      if (willCount && !wasCounted) promotionDelta++
      if (!willCount && wasCounted) promotionDelta--
    }
  }
  if (promotionDelta > 0) {
    const capacity = await capacityResponse(c, promotionDelta)
    if (capacity) return capacity
  }

  const batchId = newId()
  await c.env.DB.prepare(
    `INSERT INTO promotion_batches (id, tutor_id, effective_date, note) VALUES (?, ?, ?, ?)`,
  ).bind(batchId, tutorId, effectiveDate, body.note || null).run()

  const closeDate = formatDate(addDays(effective, -1))
  const summary = { promoted: 0, left: 0, graduated: 0, accountsClosed: 0, accountsContinued: 0 }

  for (const account of accounts) {
    const student = await loadStudentLedger(c.env.DB, tutorId, account.student_id)
    if (!student) continue

    const updates = new Map<string, any>(
      (account.members || []).map((member: any) => [member.id, member]),
    )

    for (const member of student.members) {
      const update = updates.get(member.id)
      if (!update) continue
      const action = String(update.action || 'promote')

      if (action === 'left' || action === 'graduated') {
        await c.env.DB.prepare(
          `UPDATE student_members
           SET status = ?, left_on = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND student_id = ?`,
        ).bind(action === 'graduated' ? 'graduated' : 'left', effectiveDate, member.id, student.id).run()
        if (action === 'graduated') summary.graduated++
        else summary.left++
      } else if (action === 'promote') {
        const newClass = String(update.new_class || nextClassFor(member.class_name) || member.class_name)
        if (newClass.toLowerCase() === 'graduated') {
          await c.env.DB.prepare(
            `UPDATE student_members
             SET status = 'graduated', left_on = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND student_id = ?`,
          ).bind(effectiveDate, member.id, student.id).run()
          summary.graduated++
        } else {
          await c.env.DB.prepare(
            `UPDATE student_members
             SET class_name = ?, status = 'active', left_on = NULL, updated_at = CURRENT_TIMESTAMP
             WHERE id = ? AND student_id = ?`,
          ).bind(newClass, member.id, student.id).run()
          summary.promoted++
        }
      }
    }

    const refreshed = await loadStudentLedger(c.env.DB, tutorId, student.id)
    if (!refreshed) continue

    const active = refreshed.members.filter((member) => member.status === 'active')
    const newFee = Number(account.monthly_fee ?? student.ledger.monthlyFee ?? student.monthly_fee ?? 0)
    const newClassName = active.map((member) => member.class_name).join(' | ')
    const accountStatus = active.length > 0 ? 'active' : 'left'

    const currentActive = refreshed.enrollments.find((enrollment) => !enrollment.end_date)
    let closedActive = false
    if (currentActive) {
      const enrollmentStart = parseDate(currentActive.start_date)
      if (!enrollmentStart || closeDate >= formatDate(enrollmentStart)) {
        await c.env.DB.prepare(
          `UPDATE student_enrollments
           SET end_date = ?, end_reason = ?, promotion_batch_id = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
        ).bind(closeDate, accountStatus === 'active' ? 'promoted' : 'left', batchId, currentActive.id).run()
        closedActive = true
      }
    }

    if (accountStatus === 'active' && (closedActive || !currentActive)) {
      await c.env.DB.prepare(
        `INSERT INTO student_enrollments
           (id, student_id, start_date, monthly_fee, class_snapshot, promotion_batch_id, review_status, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'confirmed', 'Promotion')`,
      ).bind(newId(), student.id, effectiveDate, newFee, newClassName, batchId).run()
      summary.accountsContinued++
    } else if (accountStatus === 'active') {
      // The effective date is before the current block started, so there is no
      // new block to open. Past months keep their original fee.
      summary.accountsContinued++
    } else {
      summary.accountsClosed++
    }

    await c.env.DB.prepare(
      `UPDATE students SET class_name = ?, monthly_fee = ?, status = ? WHERE id = ?`,
    ).bind(
      newClassName || refreshed.class_name,
      newFee,
      accountStatus,
      student.id,
    ).run()
  }

  return c.json({ message: 'Promotion applied', batch_id: batchId, summary })
})

/* ------------------------------------------------------------------ */
/* Setup review for historical accounts                                */
/* ------------------------------------------------------------------ */

api.get('/setup/status', async (c) => {
  const tutorId = tutorOf(c)
  const engine = await billingEngine(c.env.DB, tutorId)
  const students = await loadTutorLedger(c.env.DB, tutorId)
  const flagged = students.filter((student) => student.reviewStatus === 'needs_review')

  return c.json({
    engine,
    totalStudents: students.length,
    totalMembers: students.reduce((sum, student) => sum + student.members.length, 0),
    reviewCount: flagged.length,
    flagged: flagged.map((student) => ({
      student_id: student.id,
      name: student.name,
      joining_date: student.joining_date,
      review_status: student.reviewStatus,
      enrollments: student.enrollments,
      ledger: {
        totalDue: student.ledger.totalDue,
        previousDue: student.ledger.previousDue,
        currentDue: student.ledger.currentDue,
        status: student.ledger.status,
        oldestUnpaid: student.ledger.oldestUnpaid,
        unpaid: student.ledger.unpaid,
        unappliedPayments: student.ledger.unappliedPayments,
      },
    })),
  })
})

api.post('/setup/backfill', async (c) => {
  const tutorId = tutorOf(c)
  await ensureTutorLedgerData(c.env.DB, tutorId)
  const students = await loadTutorLedger(c.env.DB, tutorId)
  return c.json({
    message: 'Backfill complete',
    students: students.length,
    members: students.reduce((sum, student) => sum + student.members.length, 0),
    enrollments: students.reduce((sum, student) => sum + student.enrollments.length, 0),
    reviewCount: students.filter((student) => student.reviewStatus === 'needs_review').length,
  })
})

api.get('/setup/reviews', async (c) => {
  const tutorId = tutorOf(c)
  const students = await loadTutorLedger(c.env.DB, tutorId)
  const flagged = students.filter((student) => student.reviewStatus === 'needs_review')

  const reviews = await Promise.all(flagged.map(async (student) => {
    const [payments, reminders] = await Promise.all([
      c.env.DB.prepare(
        `SELECT billing_month, billing_period, payment_date, amount
         FROM payments WHERE student_id = ? AND COALESCE(voided_at, '') = '' ORDER BY payment_date ASC`,
      ).bind(student.id).all(),
      c.env.DB.prepare(
        `SELECT period_start, billing_month, reminder_number, status
         FROM fee_reminders WHERE student_id = ? ORDER BY period_start ASC`,
      ).bind(student.id).all(),
    ])

    const paymentMonths = (payments.results as any[])
      .map((payment) => payment.billing_month || toMonthKey(payment.billing_period, payment.payment_date))
      .filter(Boolean)
      .sort()
    const reminderMonths = (reminders.results as any[])
      .map((reminder) => reminder.billing_month || String(reminder.period_start || '').slice(0, 7))
      .filter(Boolean)
      .sort()

    return {
      student_id: student.id,
      name: student.name,
      joining_date: student.joining_date,
      members: student.members,
      enrollments: student.enrollments,
      ledger: {
        totalDue: student.ledger.totalDue,
        previousDue: student.ledger.previousDue,
        currentDue: student.ledger.currentDue,
        status: student.ledger.status,
        unpaid: student.ledger.unpaid,
        unappliedPayments: student.ledger.unappliedPayments,
      },
      evidence: {
        first_payment_month: paymentMonths[0] || null,
        first_reminder_month: reminderMonths[0] || null,
        payment_months: [...new Set(paymentMonths)],
        reminder_months: [...new Set(reminderMonths)],
      },
    }
  }))

  return c.json({ reviews })
})

api.post('/setup/reviews/:studentId', async (c) => {
  const tutorId = tutorOf(c)
  const id = c.req.param('studentId')
  const body = await c.req.json().catch(() => ({}))

  const student = await loadStudentLedger(c.env.DB, tutorId, id)
  if (!student) return c.json({ error: 'Student not found' }, 404)

  const reviewEnrollment = student.enrollments.find((enrollment) => enrollment.review_status === 'needs_review')
  if (!reviewEnrollment) return c.json({ error: 'This account does not need review.' }, 400)

  const action = String(body.action || 'confirm')
  const startDate = body.start_date ? String(body.start_date).slice(0, 10) : reviewEnrollment.start_date
  const fee = Number(body.monthly_fee ?? reviewEnrollment.monthly_fee)

  if (action === 'leave' || action === 'left') {
    const effectiveDate = String(body.effective_date || startDate).slice(0, 10)
    await c.env.DB.prepare(
      `UPDATE student_enrollments
       SET start_date = ?, end_date = ?, end_reason = ?, expected_return_date = ?,
           monthly_fee = ?, review_status = 'confirmed', review_note = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).bind(
      startDate, effectiveDate, action, body.expected_return_date || null,
      fee, body.note || null, reviewEnrollment.id,
    ).run()

    await c.env.DB.prepare(
      `UPDATE students SET status = ? WHERE id = ?`,
    ).bind(action === 'leave' ? 'on_leave' : 'left', id).run()
    await c.env.DB.prepare(
      `UPDATE student_members SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE student_id = ? AND status = 'active'`,
    ).bind(action === 'leave' ? 'on_leave' : 'left', id).run()
  } else {
    await c.env.DB.prepare(
      `UPDATE student_enrollments
       SET start_date = ?, monthly_fee = ?, review_status = 'confirmed', review_note = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    ).bind(startDate, fee, body.note || null, reviewEnrollment.id).run()
  }

  return c.json({ message: 'Review saved. No payments or reminders were changed.' })
})

api.post('/setup/activate', async (c) => {
  const tutorId = tutorOf(c)
  await c.env.DB.prepare(
    `INSERT INTO tutor_settings (tutor_id, plan_type, created_at, billing_engine)
     VALUES (?, 'trial', CURRENT_TIMESTAMP, 'enrollment')
     ON CONFLICT(tutor_id) DO UPDATE SET billing_engine = 'enrollment'`,
  ).bind(tutorId).run()
  return c.json({ message: 'Enrollment billing activated', engine: 'enrollment' })
})

api.post('/setup/rollback', async (c) => {
  const tutorId = tutorOf(c)
  await c.env.DB.prepare(
    `INSERT INTO tutor_settings (tutor_id, plan_type, created_at, billing_engine)
     VALUES (?, 'trial', CURRENT_TIMESTAMP, 'legacy')
     ON CONFLICT(tutor_id) DO UPDATE SET billing_engine = 'legacy'`,
  ).bind(tutorId).run()
  return c.json({ message: 'Rolled back to legacy billing', engine: 'legacy' })
})

/* ------------------------------------------------------------------ */
/* Admin panel                                                         */
/* ------------------------------------------------------------------ */

api.route('/admin', adminRoute)

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

api.route('/feedback', feedbackRoute)

/* ------------------------------------------------------------------ */
/* Account, settings, plans and privacy                                */
/* ------------------------------------------------------------------ */

api.route('/account', accountRoute)

/* ------------------------------------------------------------------ */
/* Web Push notifications                                              */
/* ------------------------------------------------------------------ */

api.route('/push', pushRoute)

export default {
  fetch: app.fetch,
  async scheduled(_event: any, env: any, ctx: any) {
    const result = await checkAndCreateReminders(env)
    const digest = notifyReminderDigests(env, result.tutors)
    if (ctx?.waitUntil) ctx.waitUntil(digest)
    else await digest
  },
}
