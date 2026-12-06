import type { LedgerStudent } from '../lib/ledger'
import { loadTutorLedger } from '../lib/ledger'
import { daysBetween, formatCycleRange, parseDate } from '../lib/dates'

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

/** A single message that lists every outstanding cycle for the account. */
export function generateAccountMessage(student: LedgerStudent): string {
  const ledger = student.ledger
  const cycles = ledger.dueCycles.length > 0 ? ledger.dueCycles : ledger.payable
  const ranges = cycles.map((cycle) => formatCycleRange(parseDate(cycle.periodStart)!, parseDate(cycle.periodEnd)!)).join(', ')
  const total = ledger.totalDue || cycles.reduce((sum, cycle) => sum + cycle.fee, 0)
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
    `*Period:* ${ranges || '—'}`,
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
    `*Period:* ${ranges || '—'}`,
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
  billing_cycle: string
  created_at: string
  status: string
}

/**
 * Create one reminder for an account. Reminders are unlimited and always count
 * up (R1, R2, R3...) for the oldest outstanding cycle.
 */
export async function createReminder(
  db: any,
  student: LedgerStudent,
  source: 'manual' | 'auto' = 'manual',
): Promise<CreatedReminder | null> {
  const target = student.ledger.oldestUnpaid || student.ledger.currentCycle
  if (!target) return null

  const nextNumber = Number(student.reminder_count || 0) + 1
  const id = (globalThis as any).crypto.randomUUID()
  const message = generateAccountMessage(student)
  const whatsapp = String(student.whatsapp || '').replace(/\D/g, '')
  const cycleLabel = formatCycleRange(parseDate(target.periodStart)!, parseDate(target.periodEnd)!)

  await db.prepare(
    `INSERT INTO fee_reminders
       (id, org_id, student_id, period_start, period_end, due_date, reminder_number,
        status, message, student_name, whatsapp, monthly_fee, billing_month, billing_cycle, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`,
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
    target.key.slice(0, 7),
    target.key,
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
    billing_month: target.key.slice(0, 7),
    billing_cycle: target.key,
    created_at: new Date().toISOString(),
    status: 'pending',
  }
}

/** Close pending reminders for a cycle once that cycle is actually paid. */
export async function clearRemindersForCycle(
  db: any,
  orgId: string,
  studentId: string,
  cycleKey: string,
): Promise<void> {
  await db.prepare(
    `UPDATE fee_reminders
     SET status = 'cleared', cleared_at = CURRENT_TIMESTAMP
     WHERE org_id = ? AND student_id = ? AND billing_cycle = ? AND status = 'pending'`,
  ).bind(orgId, studentId, cycleKey).run()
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
 * Daily auto-nudge: a reminder is created two days after a cycle ends if it is
 * still unpaid. At most two automatic reminders per cycle, and never while one
 * is already pending. Manual reminders are unaffected.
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
      const target = ledger.oldestUnpaid
      if (!target || !target.due) continue
      if (student.reviewStatus === 'needs_review') continue

      // Reminder starts two days after the cycle completes.
      const cycleEnd = parseDate(target.periodEnd)
      if (!cycleEnd || daysBetween(cycleEnd, now) < 2) continue

      const pending = await env.DB.prepare(
        `SELECT id FROM fee_reminders WHERE student_id = ? AND status = 'pending' LIMIT 1`,
      ).bind(student.id).first()
      if (pending) continue

      const autoCount = await env.DB.prepare(
        `SELECT COUNT(*) AS c FROM fee_reminders
         WHERE student_id = ? AND billing_cycle = ? AND source = 'auto'`,
      ).bind(student.id, target.key).first('c')
      if (Number(autoCount || 0) >= 2) continue

      await createReminder(env.DB, student, 'auto')
    }
  }
}
