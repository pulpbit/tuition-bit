/**
 * Subscription plans and student capacity.
 *
 * A "student" is one active child (`student_members` row), not a family
 * account. A family with three children therefore uses three slots. Accounts
 * with no member rows (legacy data) count as one.
 *
 * A plan only blocks *adding* students. Existing students, payments, reminders
 * and exports stay available even when a plan has expired or a tutor is over
 * the limit.
 */

export type PlanKey = 'free' | 'starter' | 'growth' | 'pro' | 'custom'

export interface PlanCatalogEntry {
  key: Exclude<PlanKey, 'custom'>
  label: string
  price: number
  limit: number
  blurb: string
}

export const PLAN_CATALOG: PlanCatalogEntry[] = [
  { key: 'free', label: 'Free', price: 0, limit: 10, blurb: 'Up to 10 students, forever' },
  { key: 'starter', label: 'Starter', price: 199, limit: 30, blurb: 'Up to 30 students' },
  { key: 'growth', label: 'Growth', price: 299, limit: 50, blurb: 'Up to 50 students' },
  { key: 'pro', label: 'Pro', price: 399, limit: 100, blurb: 'Up to 100 students' },
]

export const FREE_LIMIT = 10
export const IST_OFFSET_MINUTES = 330

export interface PlanInfo {
  plan: string
  label: string
  price: number
  status: 'free' | 'active' | 'expired' | 'cancelled'
  limit: number
  used: number
  accounts: number
  remaining: number
  overLimit: boolean
  startedAt: string | null
  expiresAt: string | null
  daysLeft: number | null
  note: string | null
}

export interface CapacityCheck {
  ok: boolean
  adding: number
  plan: PlanInfo
}

export function catalogFor(plan: string): PlanCatalogEntry | undefined {
  return PLAN_CATALOG.find((entry) => entry.key === plan)
}

export function planLabel(plan: string): string {
  if (plan === 'custom') return 'Custom'
  return catalogFor(plan)?.label || 'Free'
}

export function planPrice(plan: string, fallback = 0): number {
  return catalogFor(plan)?.price ?? fallback
}

export function planLimitFor(plan: string): number {
  return catalogFor(plan)?.limit ?? FREE_LIMIT
}

export function isPlanKey(value: unknown): value is PlanKey {
  return ['free', 'starter', 'growth', 'pro', 'custom'].includes(String(value || ''))
}

/** The current date in India, as `YYYY-MM-DD`. Workers run in UTC. */
export function todayIST(): string {
  return new Date(Date.now() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10)
}

export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date))
  if (!match) return null
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const today = todayIST()
  const todayMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(today)!
  const current = Date.UTC(Number(todayMatch[1]), Number(todayMatch[2]) - 1, Number(todayMatch[3]))
  return Math.round((target - current) / 86_400_000)
}

export function daysFromNow(days: number): string {
  const base = new Date(`${todayIST()}T00:00:00Z`)
  base.setUTCDate(base.getUTCDate() + Math.max(0, Math.trunc(days)))
  return base.toISOString().slice(0, 10)
}

export function clampDelay(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 2
  return Math.min(Math.max(Math.trunc(parsed), 0), 14)
}

/** Ensure a settings row exists, then return it. */
export async function ensureTutorSettings(db: any, tutorId: string): Promise<any> {
  await db.prepare(
    `INSERT INTO tutor_settings
       (tutor_id, plan_type, plan_status, student_limit, created_at, billing_engine,
        reminder_delay_days, notify_push)
     VALUES (?, 'free', 'free', ?, CURRENT_TIMESTAMP, 'enrollment', 2, 1)
     ON CONFLICT(tutor_id) DO NOTHING`,
  ).bind(tutorId, FREE_LIMIT).run()

  return db.prepare('SELECT * FROM tutor_settings WHERE tutor_id = ?').bind(tutorId).first()
}

/** Children (students) and family accounts currently on the roster. */
export async function countStudents(db: any, tutorId: string): Promise<{ students: number; accounts: number }> {
  const row = await db.prepare(
    `SELECT
       COUNT(*) AS accounts,
       COALESCE(SUM(COALESCE(m.cnt, 1)), 0) AS students
     FROM students s
     LEFT JOIN (
       SELECT student_id, COUNT(*) AS cnt
       FROM student_members
       WHERE status IN ('active', 'on_leave')
       GROUP BY student_id
     ) m ON m.student_id = s.id
     WHERE s.tutor_id = ? AND s.archived_at IS NULL AND s.status <> 'left'`,
  ).bind(tutorId).first()

  const accounts = Number((row as any)?.accounts || 0)
  const students = Number((row as any)?.students || 0)
  return { students, accounts: accounts || 0 }
}

export async function getPlanInfo(db: any, tutorId: string): Promise<PlanInfo> {
  const row = (await ensureTutorSettings(db, tutorId)) || {}
  const usage = await countStudents(db, tutorId)

  const storedPlan = String(row.plan_type || 'free')
  const storedStatus = String(row.plan_status || 'free')
  const expiresAt = row.plan_expires_at ? String(row.plan_expires_at).slice(0, 10) : null
  const daysLeft = daysUntil(expiresAt)

  // A plan is active through its expiry date. After that it falls back to the
  // free cap; nothing is deleted.
  const expired = storedStatus === 'active' && expiresAt !== null && (daysLeft ?? 0) < 0
  const status: PlanInfo['status'] = expired
    ? 'expired'
    : storedStatus === 'active'
      ? 'active'
      : storedStatus === 'cancelled'
        ? 'cancelled'
        : 'free'

  const storedLimit = Number(row.student_limit || 0)
  const limit = status === 'active'
    ? (storedLimit > 0 ? storedLimit : planLimitFor(storedPlan))
    : FREE_LIMIT

  return {
    plan: status === 'active' ? storedPlan : 'free',
    label: status === 'active' ? planLabel(storedPlan) : 'Free',
    price: status === 'active' ? planPrice(storedPlan) : 0,
    status,
    limit,
    used: usage.students,
    accounts: usage.accounts,
    remaining: Math.max(0, limit - usage.students),
    overLimit: usage.students > limit,
    startedAt: row.plan_started_at || null,
    expiresAt,
    daysLeft,
    note: row.plan_note || null,
  }
}

export async function checkCapacity(db: any, tutorId: string, adding: number): Promise<CapacityCheck> {
  const plan = await getPlanInfo(db, tutorId)
  const count = Math.max(0, Math.trunc(Number(adding) || 0))
  return { ok: plan.used + count <= plan.limit, adding: count, plan }
}

export function capacityError(check: CapacityCheck, customMessage?: string) {
  const { plan, adding } = check
  const suffix = adding > 0 ? ` and you are trying to add ${adding}` : ''
  const message =
    customMessage ||
    `Your ${plan.label} plan allows ${plan.limit} students. You are using ${plan.used}${suffix}. Upgrade your plan to add more.`
  return {
    // `error` is the human message so any screen shows something readable;
    // `code` is what the UI uses to open the upgrade dialog.
    error: message,
    code: 'plan_limit',
    message,
    plan,
    adding,
    remaining: plan.remaining,
  }
}

export interface ReminderPreferences {
  delayDays: number
  template: string | null
  displayName: string | null
  notifyPush: boolean
}

export async function getReminderPreferences(db: any, tutorId: string): Promise<ReminderPreferences> {
  const row = await ensureTutorSettings(db, tutorId)
  return {
    delayDays: clampDelay(row?.reminder_delay_days),
    template: row?.reminder_template ? String(row.reminder_template) : null,
    displayName: row?.display_name ? String(row.display_name) : null,
    notifyPush: Number(row?.notify_push ?? 1) !== 0,
  }
}
