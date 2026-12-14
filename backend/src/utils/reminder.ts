import type { LedgerStudent } from '../lib/ledger'
import { loadTutorLedger } from '../lib/ledger'
import { daysBetween, formatCycleRange, parseDate } from '../lib/dates'
import { clampDelay } from '../lib/plans'

/**
 * Default message shown in Settings and used when a tutor has not written their
 * own. Placeholders are replaced at send time:
 *   {student} {cycles} {total} {fee} {tutor}
 */
export const DEFAULT_REMINDER_TEMPLATE = [
  '*Dear Parents,*',
  '',
  '{student} ki fees *₹{total}* pending hai ({cycles}).',
  'Fees for {student} are pending for {cycles}.',
  '',
  '*Total due: ₹{total}*',
  '',
  'Please pay at your earliest convenience.',
  '',
  '— {tutor}',
].join('\n')

export interface ReminderMessageOptions {
  template?: string | null
  tutorName?: string | null
  reminderNumber?: number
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
 * `Reminder 2`, `Reminder 3` is inserted automatically after the salutation.
 * It applies to manual and automatic reminders alike.
 */
export function withReminderTag(message: string, reminderNumber: number): string {
  if (reminderNumber < 2) return message
  const lines = message.split('\n')
  const firstContent = lines.findIndex((line) => line.trim().length > 0)
  const tag = `*Reminder ${reminderNumber}*`
  if (firstContent === -1) return tag
  lines.splice(firstContent + 1, 0, '', tag)
  return lines.join('\n')
}

function valuesFor(student: LedgerStudent): Record<string, string> {
  const ledger = student.ledger
  const cycles = ledger.dueCycles.length > 0 ? ledger.dueCycles : ledger.payable
  const ranges = cycles
    .map((cycle) => {
      const start = parseDate(cycle.periodStart)
      const end = parseDate(cycle.periodEnd)
      return start && end ? formatCycleRange(start, end) : ''
    })
    .filter(Boolean)
    .join(', ')
  const total = ledger.totalDue || cycles.reduce((sum, cycle) => sum + cycle.fee, 0)

  return {
    student: student.name,
    cycles: ranges || '—',
    total: String(total),
    fee: String(ledger.monthlyFee || Number(student.monthly_fee || 0)),
  }
}

function render(template: string, values: Record<string, string>): string {
  return template.replace(/\{(student|cycles|total|fee|tutor)\}/g, (_match, key: string) => values[key] ?? '')
}

/** A single message that lists every outstanding cycle for the account. */
export function generateAccountMessage(
  student: LedgerStudent,
  options: ReminderMessageOptions = {},
): string {
  const values = valuesFor(student)
  const tutorName = String(options.tutorName || '').trim()
  const template = String(options.template || '').trim() || DEFAULT_REMINDER_TEMPLATE

  let message = render(template, { ...values, tutor: tutorName })
  if (!tutorName) {
    // Remove an empty signature line so a parent never sees a dangling dash.
    message = message.replace(/\n[—–-]\s*$/u, '').trimEnd()
  }

  return withReminderTag(message, Number(options.reminderNumber || 1))
}

/** Kept for older callers; new code should use generateAccountMessage. */
export function generateMessage(
  studentName: string,
  monthlyFee: number,
  periodStart: string,
  periodEnd: string,
  _orgName: string,
  userName?: string,
): string {
  const start = parseDate(periodStart)
  const end = parseDate(periodEnd)
  const startLabel = start
    ? start.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : periodStart
  const endLabel = end
    ? end.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : periodEnd
  const range = `${startLabel} – ${endLabel}`

  return [
    '*Dear Parents,*',
    '',
    `${studentName} ki fees *₹${monthlyFee}* pending hai (${range}).`,
    `${studentName}'s fee is pending for ${range}.`,
    '',
    '*Please pay!*',
    `*Monthly Fee:*`,
    `*₹${monthlyFee}*`,
    ...(userName ? ['', `— ${userName}`] : []),
  ].join('\n')
}

/**
 * Create one reminder for an account. Reminders are unlimited and always count
 * up (R1, R2, R3...) for the oldest outstanding cycle.
 */
export async function createReminder(
  db: any,
  student: LedgerStudent,
  source: 'manual' | 'auto' = 'manual',
  options: ReminderMessageOptions = {},
): Promise<CreatedReminder | null> {
  const target = student.ledger.oldestUnpaid || student.ledger.currentCycle
  if (!target) return null

  const nextNumber = Number(student.reminder_count || 0) + 1
  const id = (globalThis as any).crypto.randomUUID()
  const message = generateAccountMessage(student, { ...options, reminderNumber: nextNumber })
  const whatsapp = String(student.whatsapp || '').replace(/\D/g, '')
  const cycleLabel = formatCycleRange(parseDate(target.periodStart)!, parseDate(target.periodEnd)!)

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
    target.key.slice(0, 7),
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
     WHERE org_id = ? AND student_id = ? AND period_start = ? AND status = 'pending'`,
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

export interface ReminderRunResult {
  created: number
  tutors: Array<{ tutorId: string; count: number }>
}

/**
 * Daily auto-nudge. A reminder is created `reminder_delay_days` after a cycle
 * ends (0 = same day, 1 = next day, 2 = default) if it is still unpaid. At most
 * two automatic reminders per cycle, and never while one is already pending.
 * Manual reminders are unaffected.
 */
export async function checkAndCreateReminders(env: any): Promise<ReminderRunResult> {
  const now = new Date()
  const result: ReminderRunResult = { created: 0, tutors: [] }

  const tutors = await env.DB.prepare(
    'SELECT DISTINCT tutor_id FROM students WHERE archived_at IS NULL',
  ).all()

  for (const tutor of tutors.results as any[]) {
    const tutorId = String(tutor.tutor_id)
    const settings = await env.DB.prepare(
      `SELECT ts.reminder_delay_days, ts.reminder_template,
              COALESCE(NULLIF(ts.display_name, ''), td.name) AS tutor_name
       FROM tutor_settings ts
       LEFT JOIN tutor_directory td ON td.tutor_id = ts.tutor_id
       WHERE ts.tutor_id = ?`,
    ).bind(tutorId).first()

    const delayDays = clampDelay(settings?.reminder_delay_days ?? 2)
    const template = settings?.reminder_template || null
    const tutorName = settings?.tutor_name || null

    const students = await loadTutorLedger(env.DB, tutorId)
    let createdForTutor = 0

    for (const student of students) {
      const ledger = student.ledger
      const target = ledger.oldestUnpaid
      if (!target || !target.due) continue
      if (student.reviewStatus === 'needs_review') continue

      const cycleEnd = parseDate(target.periodEnd)
      if (!cycleEnd || daysBetween(cycleEnd, now) < delayDays) continue

      const pending = await env.DB.prepare(
        `SELECT id FROM fee_reminders WHERE student_id = ? AND status = 'pending' LIMIT 1`,
      ).bind(student.id).first()
      if (pending) continue

      const autoCount = await env.DB.prepare(
        `SELECT COUNT(*) AS c FROM fee_reminders
         WHERE student_id = ? AND period_start = ? AND source = 'auto'`,
      ).bind(student.id, target.key).first('c')
      if (Number(autoCount || 0) >= 2) continue

      const reminder = await createReminder(env.DB, student, 'auto', { template, tutorName })
      if (reminder) {
        createdForTutor++
        result.created++
      }
    }

    if (createdForTutor > 0) {
      result.tutors.push({ tutorId, count: createdForTutor })
    }
  }

  return result
}
