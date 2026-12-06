import type { LedgerStudent } from '../lib/ledger'
import { loadTutorLedger } from '../lib/ledger'
import { daysBetween, formatMonthLabel, parseDate } from '../lib/dates'

export function generateMessage(
  studentName: string,
  monthlyFee: number,
  periodStart: string,
  periodEnd: string,
  _orgName: string,
  _userName?: string,
): string {
  const start = parseDate(periodStart)
  const end = parseDate(periodEnd)
  const startLabel = start
    ? start.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : periodStart
  const endLabel = end
    ? end.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : periodEnd

  return [
    `*Dear Parents,*`,
    ``,
    `${studentName} ki fees ka mahina pura ho chuka hai (${startLabel} - ${endLabel}).`,
    ``,
    `*Please pay!*`,
    `*Monthly Fee:*`,
    `*₹${monthlyFee}*`,
    ``,
    `---`,
    ``,
    `*Dear Parents,*`,
    ``,
    `${studentName}'s fee month is complete (${startLabel} - ${endLabel}).`,
    ``,
    `*Please pay!*`,
    `*Monthly Fee:*`,
    `*₹${monthlyFee}*`,
  ].join('\n')
}

/** A single message that lists every outstanding month for the account. */
export function generateAccountMessage(student: LedgerStudent): string {
  const ledger = student.ledger
  const months = ledger.unpaid.map((cycle) => formatMonthLabel(cycle.monthKey)).join(', ')
  const total = ledger.totalDue
  const previous = ledger.previousDue
  const current = ledger.currentDue

  const split: string[] = []
  if (previous > 0) split.push(`Previous dues: ₹${previous}`)
  if (current > 0) split.push(`Current dues: ₹${current}`)

  return [
    `*Dear Parents,*`,
    ``,
    `Fees are pending for *${student.name}*.`,
    ``,
    `*Months:* ${months || '—'}`,
    ...(split.length ? [`*${split.join(' · ')}*`] : []),
    `*Total due:* ₹${total}`,
    ``,
    `Please pay at the earliest. You can ignore this message if you have already paid.`,
    ``,
    `---`,
    ``,
    `*Dear Parents,*`,
    ``,
    `${student.name} ki fees pending hai.`,
    ``,
    `*Mahine:* ${months || '—'}`,
    `*Total baaki:* ₹${total}`,
    ``,
    `Kripya jaldi payment karein. Agar payment ho chuka hai to is message ko ignore karein.`,
  ].join('\n')
}

export interface CreatedReminder {
  id: string
  student_id: string
  student_name: string
  whatsapp: string | null
  message: string
  reminder_number: number
  billing_month: string
  created_at: string
  status: string
}

/**
 * Create one reminder for an account. Reminders are unlimited and always count
 * up (R1, R2, R3...) for the current outstanding cycle.
 */
export async function createReminder(
  db: any,
  student: LedgerStudent,
  source: 'manual' | 'auto' = 'manual',
): Promise<CreatedReminder | null> {
  const target = student.ledger.oldestUnpaid
  if (!target) return null

  const nextNumber = Number(student.reminder_count || 0) + 1
  const id = (globalThis as any).crypto.randomUUID()
  const message = generateAccountMessage(student)
  const whatsapp = String(student.whatsapp || '').replace(/\D/g, '')

  await db.prepare(
    `INSERT INTO fee_reminders
       (id, org_id, student_id, period_start, period_end, due_date, reminder_number,
        status, message, student_name, whatsapp, monthly_fee, billing_month, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id,
    student.tutor_id,
    student.id,
    target.periodStart,
    target.periodEnd,
    target.dueDate,
    nextNumber,
    message,
    student.name,
    whatsapp,
    target.fee,
    target.monthKey,
    source,
  ).run()

  await db.prepare(
    'UPDATE students SET reminder_count = ?, last_reminder_at = CURRENT_TIMESTAMP WHERE id = ?',
  ).bind(nextNumber, student.id).run()

  return {
    id,
    student_id: student.id,
    student_name: student.name,
    whatsapp,
    message,
    reminder_number: nextNumber,
    billing_month: target.monthKey,
    created_at: new Date().toISOString(),
    status: 'pending',
  }
}

/** Close pending reminders for a month once that month is actually paid. */
export async function clearRemindersForMonth(
  db: any,
  orgId: string,
  studentId: string,
  billingMonth: string,
): Promise<void> {
  await db.prepare(
    `UPDATE fee_reminders
     SET status = 'cleared', cleared_at = CURRENT_TIMESTAMP
     WHERE org_id = ? AND student_id = ? AND billing_month = ? AND status = 'pending'`,
  ).bind(orgId, studentId, billingMonth).run()
}

/** When every due is cleared the next reminder starts again at R1. */
export async function resetReminderCounterIfClear(
  db: any,
  studentId: string,
  totalDue: number,
): Promise<void> {
  if (totalDue > 0) return
  await db.prepare(
    'UPDATE students SET reminder_count = 0 WHERE id = ? AND reminder_count <> 0',
  ).bind(studentId).run()
}

function parseTimestamp(value: unknown): Date | null {
  const raw = String(value || '').trim()
  if (!raw) return null
  const iso = raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Daily auto-nudge: at most two automatic reminders per unpaid month, and never
 * while a reminder is already pending. Manual reminders are unaffected.
 */
export async function checkAndCreateReminders(env: any): Promise<void> {
  const now = new Date()

  const tutors = await env.DB.prepare(
    'SELECT DISTINCT tutor_id FROM students WHERE archived_at IS NULL',
  ).all()

  for (const tutor of tutors.results as any[]) {
    const students = await loadTutorLedger(env.DB, tutor.tutor_id)

    for (const student of students) {
      const ledger = student.ledger
      if (!ledger.oldestUnpaid) continue
      if (ledger.oldestUnpaid.status !== 'overdue') continue
      if (student.reviewStatus === 'needs_review') continue

      const pending = await env.DB.prepare(
        `SELECT id FROM fee_reminders WHERE student_id = ? AND status = 'pending' LIMIT 1`,
      ).bind(student.id).first()
      if (pending) continue

      const autoCount = await env.DB.prepare(
        `SELECT COUNT(*) AS c FROM fee_reminders
         WHERE student_id = ? AND billing_month = ? AND source = 'auto'`,
      ).bind(student.id, ledger.oldestUnpaid.monthKey).first('c')
      if (Number(autoCount || 0) >= 2) continue

      const last = await env.DB.prepare(
        `SELECT created_at FROM fee_reminders
         WHERE student_id = ? ORDER BY created_at DESC LIMIT 1`,
      ).bind(student.id).first()

      const lastAt = parseTimestamp(last?.created_at)
      if (lastAt && daysBetween(lastAt, now) < 2) continue

      await createReminder(env.DB, student, 'auto')
    }
  }
}
