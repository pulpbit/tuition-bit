import {
  addDays,
  addMonths,
  formatDate,
  monthKeyOf,
  parseDate,
  toMonthKey,
  todayDate,
  todayISO,
} from './dates'

type Db = any

export interface MemberRow {
  id: string
  student_id: string
  name: string
  class_name: string
  status: string
  joined_on?: string | null
  left_on?: string | null
  notes?: string | null
  created_at?: string
  updated_at?: string
}

export interface EnrollmentRow {
  id: string
  student_id: string
  start_date: string
  end_date?: string | null
  end_reason?: string | null
  monthly_fee: number
  class_snapshot?: string | null
  expected_return_date?: string | null
  promotion_batch_id?: string | null
  review_status?: string
  review_note?: string | null
  notes?: string | null
  created_at?: string
  updated_at?: string
}

export interface PaymentRow {
  id: string
  student_id: string
  amount: number
  payment_date: string
  billing_period: string
  billing_month?: string | null
  payment_mode?: string | null
  notes?: string | null
  voided_at?: string | null
  voided_reason?: string | null
  created_at?: string
}

export interface LedgerCycle {
  monthKey: string
  periodStart: string
  periodEnd: string
  dueDate: string
  fee: number
  enrollmentId: string
  paid: boolean
  paymentId?: string
  status: 'paid' | 'pending' | 'overdue'
  current: boolean
  previous: boolean
}

export interface LedgerSummary {
  cycles: LedgerCycle[]
  unpaid: LedgerCycle[]
  payable: LedgerCycle[]
  previousDue: number
  currentDue: number
  totalDue: number
  dueMonths: number
  paidMonths: number
  monthsPassed: number
  totalPaid: number
  status: 'PAID' | 'PENDING' | 'OVERDUE'
  monthlyFee: number
  oldestUnpaid: LedgerCycle | null
  currentCycle: LedgerCycle | null
  unappliedPayments: PaymentRow[]
  hasReviewEnrollment: boolean
}

export interface LedgerStudent {
  id: string
  tutor_id?: string
  name: string
  class_name: string
  school: string
  board?: string | null
  whatsapp?: string | null
  monthly_fee: number
  joining_date: string
  created_at?: string
  status?: string | null
  archived_at?: string | null
  reminder_count?: number
  last_reminder_at?: string | null
  members: MemberRow[]
  enrollments: EnrollmentRow[]
  ledger: LedgerSummary
  accountStatus: 'active' | 'on_leave' | 'left'
  reviewStatus: 'confirmed' | 'needs_review'
}

const splitTokens = (value: unknown): string[] =>
  String(value ?? '')
    .split('|')
    .map((token) => token.trim())
    .filter(Boolean)

export function activeMembers(student: LedgerStudent): MemberRow[] {
  const active = student.members.filter((member) => member.status === 'active')
  return active.length > 0 ? active : student.members
}

function groupByStudent<T extends { student_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const list = map.get(row.student_id) || []
    list.push(row)
    map.set(row.student_id, list)
  }
  return map
}

function paymentMonth(payment: PaymentRow): string | null {
  return payment.billing_month || toMonthKey(payment.billing_period, payment.payment_date)
}

/**
 * Build the billing ledger for one account.
 *
 * A cycle is one monthly period inside an enrollment block. A cycle only exists
 * where the account was enrolled, so leave gaps never create dues. A cycle is
 * paid only when a captured (non-voided) payment exists for that exact month.
 */
export function buildLedger(
  enrollments: EnrollmentRow[],
  payments: PaymentRow[],
  now: Date = todayDate(),
): LedgerSummary {
  const ordered = [...enrollments].sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))
  const activePayments = payments.filter((payment) => !payment.voided_at)

  const cycles: LedgerCycle[] = []
  const seenMonths = new Set<string>()

  for (let index = 0; index < ordered.length; index++) {
    const enrollment = ordered[index]
    const start = parseDate(enrollment.start_date)
    if (!start) continue

    const end = enrollment.end_date ? parseDate(enrollment.end_date) : null
    if (end && end < start) continue

    // Any block that is not the latest open block is history, even if an old
    // row was left with a null end date.
    const isLastOpen = index === ordered.length - 1 && !enrollment.end_date
    const previous = Boolean(enrollment.end_date) || !isLastOpen

    // One cycle per calendar month the block overlaps. Joining or leaving
    // mid-month still bills that month in full, and months between two blocks
    // never appear at all.
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1)
    let guard = 0
    while (guard++ < 600) {
      const monthKey = monthKeyOf(cursor)
      const next = addMonths(cursor, 1)
      const monthEnd = addDays(next, -1)
      const periodStart = start > cursor ? start : cursor
      const periodEnd = end && end < monthEnd ? end : monthEnd

      if (periodStart > now) break
      if (end && periodStart > end) break

      if (!seenMonths.has(monthKey)) {
        seenMonths.add(monthKey)
        cycles.push({
          monthKey,
          periodStart: formatDate(periodStart),
          periodEnd: formatDate(periodEnd),
          dueDate: formatDate(periodEnd),
          fee: Number(enrollment.monthly_fee || 0),
          enrollmentId: enrollment.id,
          paid: false,
          status: 'pending',
          current: false,
          previous,
        })
      }

      cursor = next
    }
  }

  cycles.sort((a, b) => a.monthKey.localeCompare(b.monthKey))

  // Apply payments oldest-first, one payment per month. Anything without a
  // matching billable month is surfaced as unapplied instead of being deleted.
  const cycleMonths = new Set(cycles.map((cycle) => cycle.monthKey))
  const applied = new Set<string>()
  const unappliedPayments: PaymentRow[] = []

  for (const payment of [...activePayments].sort((a, b) =>
    String(a.payment_date || '').localeCompare(String(b.payment_date || '')),
  )) {
    const month = paymentMonth(payment)
    if (month && cycleMonths.has(month) && !applied.has(month)) {
      applied.add(month)
      const cycle = cycles.find((item) => item.monthKey === month)
      if (cycle) {
        cycle.paid = true
        cycle.paymentId = payment.id
      }
    } else {
      unappliedPayments.push(payment)
    }
  }

  let previousDue = 0
  let currentDue = 0
  for (const cycle of cycles) {
    if (cycle.paid) {
      cycle.status = 'paid'
      continue
    }
    const end = parseDate(cycle.periodEnd)
    const isCurrent = Boolean(end) && now >= (parseDate(cycle.periodStart) as Date) && now <= (end as Date)
    cycle.current = isCurrent
    cycle.status = end && now > end ? 'overdue' : 'pending'
    if (cycle.previous) previousDue += cycle.fee
    else currentDue += cycle.fee
  }

  const unpaid = cycles.filter((cycle) => !cycle.paid)
  const overdue = unpaid.some((cycle) => cycle.status === 'overdue')
  const oldestUnpaid = unpaid[0] || null
  const currentCycle = cycles.find((cycle) => cycle.current) || null

  const activeEnrollment = [...ordered].reverse().find((item) => !item.end_date) || ordered[ordered.length - 1]
  const monthlyFee = Number(activeEnrollment?.monthly_fee ?? 0)

  return {
    cycles,
    unpaid,
    payable: unpaid,
    previousDue,
    currentDue,
    totalDue: previousDue + currentDue,
    dueMonths: unpaid.length,
    paidMonths: cycles.length - unpaid.length,
    monthsPassed: cycles.length,
    totalPaid: activePayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    status: unpaid.length === 0 ? 'PAID' : overdue ? 'OVERDUE' : 'PENDING',
    monthlyFee,
    oldestUnpaid,
    currentCycle,
    unappliedPayments,
    hasReviewEnrollment: ordered.some((item) => item.review_status === 'needs_review'),
  }
}

function evidenceMonthFor(
  payments: PaymentRow[],
  reminders: Array<{ period_start?: string | null }>,
): string | null {
  const months: string[] = []
  for (const payment of payments) {
    const month = paymentMonth(payment)
    if (month) months.push(month)
  }
  for (const reminder of reminders) {
    const month = String(reminder.period_start || '').slice(0, 7)
    if (/^\d{4}-\d{2}$/.test(month)) months.push(month)
  }
  if (months.length === 0) return null
  return months.sort()[0]
}

/**
 * One-time, idempotent backfill of members and the first enrollment block.
 * It only ever inserts new rows; existing students/payments/reminders are never
 * updated or deleted here.
 */
export async function ensureTutorLedgerData(db: Db, tutorId: string): Promise<void> {
  const settings = await db
    .prepare('SELECT ledger_backfilled_at FROM tutor_settings WHERE tutor_id = ?')
    .bind(tutorId)
    .first()
  if (settings?.ledger_backfilled_at) return

  const students = (await db
    .prepare('SELECT * FROM students WHERE tutor_id = ?')
    .bind(tutorId)
    .all()).results as any[]

  if (students.length === 0) return

  const [membersRes, enrollmentsRes, paymentsRes, remindersRes] = await Promise.all([
    db.prepare(
      `SELECT m.* FROM student_members m JOIN students s ON m.student_id = s.id WHERE s.tutor_id = ?`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT e.* FROM student_enrollments e JOIN students s ON e.student_id = s.id WHERE s.tutor_id = ?`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT p.* FROM payments p JOIN students s ON p.student_id = s.id WHERE s.tutor_id = ? ORDER BY p.payment_date ASC`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT r.student_id, r.period_start FROM fee_reminders r JOIN students s ON r.student_id = s.id WHERE s.tutor_id = ? ORDER BY r.period_start ASC`,
    ).bind(tutorId).all(),
  ])

  const membersByStudent = groupByStudent((membersRes.results || []) as MemberRow[])
  const enrollmentsByStudent = groupByStudent((enrollmentsRes.results || []) as EnrollmentRow[])
  const paymentsByStudent = groupByStudent((paymentsRes.results || []) as PaymentRow[])
  const remindersByStudent = groupByStudent((remindersRes.results || []) as Array<{ student_id: string; period_start: string }>)

  const statements: any[] = []

  for (const student of students) {
    const members = membersByStudent.get(student.id) || []
    if (members.length === 0) {
      const names = splitTokens(student.name)
      const classes = splitTokens(student.class_name)
      const joinedOn = student.joining_date || todayISO()
      names.forEach((name, index) => {
        const className = classes[index] || classes[classes.length - 1] || ''
        statements.push(
          db.prepare(
            `INSERT INTO student_members (id, student_id, name, class_name, status, joined_on)
             SELECT ?, ?, ?, ?, 'active', ?
             WHERE NOT EXISTS (
               SELECT 1 FROM student_members
               WHERE student_id = ? AND name = ? AND class_name = ?
             )`,
          ).bind(
            (globalThis as any).crypto.randomUUID(),
            student.id,
            name,
            className,
            joinedOn,
            student.id,
            name,
            className,
          ),
        )
      })
    }

    const enrollments = enrollmentsByStudent.get(student.id) || []
    if (enrollments.length === 0) {
      const joiningDate = student.joining_date || todayISO()
      const joiningMonth = String(joiningDate).slice(0, 7)
      const evidenceMonth = evidenceMonthFor(
        paymentsByStudent.get(student.id) || [],
        remindersByStudent.get(student.id) || [],
      )
      const startMonth = evidenceMonth && evidenceMonth < joiningMonth ? evidenceMonth : joiningMonth
      const startDate = startMonth === joiningMonth ? joiningDate : `${startMonth}-01`
      const needsReview = Boolean(evidenceMonth && evidenceMonth < joiningMonth)

      statements.push(
        db.prepare(
          `INSERT INTO student_enrollments
             (id, student_id, start_date, monthly_fee, class_snapshot, review_status, review_note)
           SELECT ?, ?, ?, ?, ?, ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM student_enrollments WHERE student_id = ?
           )`,
        ).bind(
          (globalThis as any).crypto.randomUUID(),
          student.id,
          startDate,
          Number(student.monthly_fee || 0),
          student.class_name || '',
          needsReview ? 'needs_review' : 'confirmed',
          needsReview
            ? `Payment/reminder history starts ${evidenceMonth}, before the current joining date ${joiningDate}. Confirm the real start or mark leave/left.`
            : null,
          student.id,
        ),
      )
    }
  }

  // D1 batch calls are cheapest, but keep chunks small so a long-running
  // request never tries to apply hundreds of statements at once.
  for (let index = 0; index < statements.length; index += 40) {
    try {
      await db.batch(statements.slice(index, index + 40))
    } catch (error) {
      // A concurrent request may have inserted the same rows first. The unique
      // one-active-enrollment index protects the data, so carry on loading.
      console.error('Ledger backfill chunk failed', error)
    }
  }

  await db
    .prepare(
      `INSERT INTO tutor_settings (tutor_id, plan_type, created_at, billing_engine, ledger_backfilled_at)
       VALUES (?, 'trial', CURRENT_TIMESTAMP, 'enrollment', CURRENT_TIMESTAMP)
       ON CONFLICT(tutor_id) DO UPDATE SET ledger_backfilled_at = CURRENT_TIMESTAMP`,
    )
    .bind(tutorId)
    .run()
}

/** Load every active account for a tutor with members, enrollments and ledger. */
export async function loadTutorLedger(db: Db, tutorId: string): Promise<LedgerStudent[]> {
  await ensureTutorLedgerData(db, tutorId)

  const students = (await db
    .prepare('SELECT * FROM students WHERE tutor_id = ? AND archived_at IS NULL ORDER BY created_at DESC')
    .bind(tutorId)
    .all()).results as any[]

  const [membersRes, enrollmentsRes, paymentsRes] = await Promise.all([
    db.prepare(
      `SELECT m.* FROM student_members m JOIN students s ON m.student_id = s.id WHERE s.tutor_id = ? ORDER BY m.created_at ASC`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT e.* FROM student_enrollments e JOIN students s ON e.student_id = s.id WHERE s.tutor_id = ? ORDER BY e.start_date ASC`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT p.* FROM payments p JOIN students s ON p.student_id = s.id WHERE s.tutor_id = ? ORDER BY p.payment_date ASC`,
    ).bind(tutorId).all(),
  ])

  const membersByStudent = groupByStudent((membersRes.results || []) as MemberRow[])
  const enrollmentsByStudent = groupByStudent((enrollmentsRes.results || []) as EnrollmentRow[])
  const paymentsByStudent = groupByStudent((paymentsRes.results || []) as PaymentRow[])

  return students.map((student) => {
    const enrollments = enrollmentsByStudent.get(student.id) || []
    const ledger = buildLedger(enrollments, paymentsByStudent.get(student.id) || [])
    const accountStatus = (student.status || 'active') as LedgerStudent['accountStatus']
    return {
      ...student,
      members: membersByStudent.get(student.id) || [],
      enrollments,
      ledger,
      accountStatus,
      reviewStatus: ledger.hasReviewEnrollment ? 'needs_review' : 'confirmed',
    }
  })
}

/** Load one account, scoped to the tutor. */
export async function loadStudentLedger(
  db: Db,
  tutorId: string,
  studentId: string,
): Promise<LedgerStudent | null> {
  await ensureTutorLedgerData(db, tutorId)

  const student = await db
    .prepare('SELECT * FROM students WHERE id = ? AND tutor_id = ?')
    .bind(studentId, tutorId)
    .first()
  if (!student) return null

  const [membersRes, enrollmentsRes, paymentsRes] = await Promise.all([
    db.prepare('SELECT * FROM student_members WHERE student_id = ? ORDER BY created_at ASC').bind(studentId).all(),
    db.prepare('SELECT * FROM student_enrollments WHERE student_id = ? ORDER BY start_date ASC').bind(studentId).all(),
    db.prepare('SELECT * FROM payments WHERE student_id = ? ORDER BY payment_date ASC').bind(studentId).all(),
  ])

  const enrollments = (enrollmentsRes.results || []) as EnrollmentRow[]
  const ledger = buildLedger(enrollments, (paymentsRes.results || []) as PaymentRow[])

  return {
    ...student,
    members: (membersRes.results || []) as MemberRow[],
    enrollments,
    ledger,
    accountStatus: (student.status || 'active') as LedgerStudent['accountStatus'],
    reviewStatus: ledger.hasReviewEnrollment ? 'needs_review' : 'confirmed',
  }
}

export function displayClassName(student: LedgerStudent): string {
  const active = student.members.filter((member) => member.status === 'active')
  if (active.length === 0) return student.class_name
  return active.map((member) => member.class_name).join(' | ')
}
