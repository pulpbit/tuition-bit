import { Hono } from 'hono'
import { adminEmail, isAdmin, splitEnv } from '../lib/admin'
import {
  getClerkOrganizationMembers,
  getClerkUser,
  listAllClerkOrganizations,
  listAllClerkUsers,
} from '../lib/clerk'
import type { ClerkOrganizationSummary, ClerkUserSummary } from '../lib/clerk'
import { loadTutorLedger } from '../lib/ledger'
import {
  PLAN_CATALOG,
  daysFromNow,
  getPlanInfo,
  isPlanKey,
  planLimitFor,
  planPrice,
  todayIST,
} from '../lib/plans'

type Bindings = {
  DB: any
  CLERK_SECRET_KEY: string
  ADMIN_USER_IDS?: string
  ADMIN_EMAILS?: string
}

type WorkspaceType = 'user' | 'org' | 'unknown'

interface Workspace {
  id: string
  type: WorkspaceType
  name: string
  email: string | null
  imageUrl: string | null
  createdAt: string | null
  lastSignInAt: string | null
  membersCount: number
  lastSeenAt: string | null
}

interface TutorAggregate {
  students: number
  children: number
  activeStudents: number
  onLeaveStudents: number
  leftStudents: number
  collected: number
  collectedThisMonth: number
  lastPaymentAt: string | null
  lastStudentAt: string | null
  plan: string | null
  planStatus: string | null
  planLimit: number | null
  planStartedAt: string | null
  planExpiresAt: string | null
  planNote: string | null
  planPrice: number
  billingEngine: string | null
}

interface DirectoryRow {
  tutor_id: string
  clerk_type: string | null
  name: string | null
  email: string | null
  created_at: string | null
  last_seen_at: string | null
}

const admin = new Hono<{ Bindings: Bindings }>()

const monthKey = (): string => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(Math.trunc(parsed), min), max)
}

const timestamp = (value: string | null | undefined): number => {
  if (!value) return 0
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`
  const parsed = Date.parse(normalized)
  return Number.isNaN(parsed) ? 0 : parsed
}

const isoOrNull = (value: number): string | null => (value > 0 ? new Date(value).toISOString() : null)

async function safeCount(db: any, sql: string, ...binds: unknown[]): Promise<number> {
  try {
    const statement = db.prepare(sql)
    const row = await (binds.length > 0 ? statement.bind(...binds) : statement).first()
    return Number((row as any)?.c || 0)
  } catch {
    return 0
  }
}

async function loadDirectory(db: any): Promise<DirectoryRow[]> {
  try {
    const result = await db
      .prepare('SELECT tutor_id, clerk_type, name, email, created_at, last_seen_at FROM tutor_directory')
      .all()
    return (result.results || []) as DirectoryRow[]
  } catch {
    return []
  }
}

// Clerk is the source of truth, but a slow/unavailable API should not make the
// admin panel unusable. Cache the directory for a minute per isolate.
let directoryCache: {
  key: string
  at: number
  users: ClerkUserSummary[]
  organizations: ClerkOrganizationSummary[]
} | null = null
const DIRECTORY_TTL_MS = 60_000

async function loadClerkDirectory(env: Bindings): Promise<{
  users: ClerkUserSummary[]
  organizations: ClerkOrganizationSummary[]
}> {
  const key = String(env.CLERK_SECRET_KEY || '')
  if (
    directoryCache
    && directoryCache.key === key
    && Date.now() - directoryCache.at < DIRECTORY_TTL_MS
  ) {
    return directoryCache
  }
  const [users, organizations] = await Promise.all([
    listAllClerkUsers(env),
    listAllClerkOrganizations(env),
  ])
  directoryCache = { key, at: Date.now(), users, organizations }
  return directoryCache
}

async function loadAdminIdentities(c: any): Promise<{ emails: Set<string>; userIds: Set<string> }> {
  const emails = new Set(splitEnv(c.env.ADMIN_EMAILS))
  const userIds = new Set(splitEnv(c.env.ADMIN_USER_IDS))
  try {
    const rows = await c.env.DB.prepare('SELECT email, user_id FROM app_admins').all()
    for (const row of (rows.results || []) as any[]) {
      if (row.email) emails.add(String(row.email).trim().toLowerCase())
      if (row.user_id) userIds.add(String(row.user_id).trim().toLowerCase())
    }
  } catch (error) {
    console.error('Could not load admin identities', error)
  }
  return { emails, userIds }
}

async function buildWorkspaces(c: any): Promise<Workspace[]> {
  const [directory, clerk, admins] = await Promise.all([
    loadDirectory(c.env.DB),
    loadClerkDirectory(c.env),
    loadAdminIdentities(c),
  ])

  const isAdminWorkspace = (id: string | null | undefined, email: string | null | undefined) => {
    if (id && admins.userIds.has(String(id).trim().toLowerCase())) return true
    if (email && admins.emails.has(String(email).trim().toLowerCase())) return true
    return false
  }

  const byId = new Map<string, Workspace>()
  for (const row of directory) {
    if (isAdminWorkspace(row.tutor_id, row.email)) continue
    byId.set(row.tutor_id, {
      id: row.tutor_id,
      type: row.clerk_type === 'org' ? 'org' : 'user',
      name: row.name || 'Unnamed tutor',
      email: row.email ? String(row.email).toLowerCase() : null,
      imageUrl: null,
      createdAt: row.created_at,
      lastSignInAt: null,
      membersCount: 0,
      lastSeenAt: row.last_seen_at,
    })
  }

  for (const user of clerk.users) {
    if (isAdminWorkspace(user.id, user.email)) continue
    const existing = byId.get(user.id)
    byId.set(user.id, {
      id: user.id,
      type: 'user',
      name: user.name,
      email: user.email,
      imageUrl: user.imageUrl,
      createdAt: user.createdAt || existing?.createdAt || null,
      lastSignInAt: user.lastSignInAt,
      membersCount: 1,
      lastSeenAt: existing?.lastSeenAt || null,
    })
  }

  for (const organization of clerk.organizations) {
    const existing = byId.get(organization.id)
    byId.set(organization.id, {
      id: organization.id,
      type: 'org',
      name: organization.name,
      email: existing?.email || null,
      imageUrl: organization.imageUrl,
      createdAt: organization.createdAt || existing?.createdAt || null,
      lastSignInAt: null,
      membersCount: organization.membersCount,
      lastSeenAt: existing?.lastSeenAt || null,
    })
  }

  return [...byId.values()]
}

async function loadAggregates(db: any, month: string): Promise<Map<string, TutorAggregate>> {
  const map = new Map<string, TutorAggregate>()
  const entry = (tutorId: string): TutorAggregate => {
    let value = map.get(tutorId)
    if (!value) {
      value = {
        students: 0,
        children: 0,
        activeStudents: 0,
        onLeaveStudents: 0,
        leftStudents: 0,
        collected: 0,
        collectedThisMonth: 0,
        lastPaymentAt: null,
        lastStudentAt: null,
        plan: null,
        planStatus: null,
        planLimit: null,
        planStartedAt: null,
        planExpiresAt: null,
        planNote: null,
        planPrice: 0,
        billingEngine: null,
      }
      map.set(tutorId, value)
    }
    return value
  }

  try {
    const [studentResult, childResult, paymentResult, settingsResult] = await Promise.all([
      db.prepare(
        `SELECT tutor_id,
           COUNT(*) AS students,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_students,
           SUM(CASE WHEN status = 'on_leave' THEN 1 ELSE 0 END) AS on_leave_students,
           SUM(CASE WHEN status = 'left' THEN 1 ELSE 0 END) AS left_students,
           MAX(created_at) AS last_student_at
         FROM students
         WHERE archived_at IS NULL
         GROUP BY tutor_id`,
      ).all(),
      db.prepare(
        `SELECT s.tutor_id AS tutor_id,
           COALESCE(SUM(COALESCE(m.cnt, 1)), 0) AS children
         FROM students s
         LEFT JOIN (
           SELECT student_id, COUNT(*) AS cnt
           FROM student_members
           WHERE status IN ('active', 'on_leave')
           GROUP BY student_id
         ) m ON m.student_id = s.id
         WHERE s.archived_at IS NULL AND s.status <> 'left'
         GROUP BY s.tutor_id`,
      ).all(),
      db.prepare(
        `SELECT s.tutor_id AS tutor_id,
           COALESCE(SUM(p.amount), 0) AS collected,
           SUM(CASE WHEN substr(p.payment_date, 1, 7) = ? THEN p.amount ELSE 0 END) AS collected_this_month,
           MAX(p.payment_date) AS last_payment_at
         FROM payments p
         JOIN students s ON p.student_id = s.id
         WHERE COALESCE(p.voided_at, '') = ''
         GROUP BY s.tutor_id`,
      ).bind(month).all(),
      db.prepare(
        `SELECT tutor_id, plan_type, plan_status, student_limit, plan_started_at,
                plan_expires_at, plan_note, billing_engine
         FROM tutor_settings`,
      ).all(),
    ])

    for (const row of (studentResult.results || []) as any[]) {
      const value = entry(String(row.tutor_id))
      value.students = Number(row.students || 0)
      value.activeStudents = Number(row.active_students || 0)
      value.onLeaveStudents = Number(row.on_leave_students || 0)
      value.leftStudents = Number(row.left_students || 0)
      value.lastStudentAt = row.last_student_at || null
    }

    for (const row of (childResult.results || []) as any[]) {
      entry(String(row.tutor_id)).children = Number(row.children || 0)
    }

    for (const row of (paymentResult.results || []) as any[]) {
      const value = entry(String(row.tutor_id))
      value.collected = Number(row.collected || 0)
      value.collectedThisMonth = Number(row.collected_this_month || 0)
      value.lastPaymentAt = row.last_payment_at || null
    }

    for (const row of (settingsResult.results || []) as any[]) {
      const value = entry(String(row.tutor_id))
      value.plan = row.plan_type || null
      value.planStatus = row.plan_status || null
      value.planLimit = Number(row.student_limit || 0) || null
      value.planStartedAt = row.plan_started_at || null
      value.planExpiresAt = row.plan_expires_at || null
      value.planNote = row.plan_note || null
      value.planPrice = planPrice(row.plan_type, 0)
      value.billingEngine = row.billing_engine || null
    }
  } catch (error) {
    console.error('Admin aggregate query failed', error)
  }

  return map
}

function serializeTutor(workspace: Workspace, aggregate: TutorAggregate | undefined) {
  const lastActivity = Math.max(
    timestamp(workspace.lastSeenAt),
    timestamp(workspace.lastSignInAt),
    timestamp(aggregate?.lastPaymentAt),
    timestamp(aggregate?.lastStudentAt),
    timestamp(workspace.createdAt),
  )
  const today = todayIST()
  const storedStatus = aggregate?.planStatus || 'free'
  const expiresAt = aggregate?.planExpiresAt ? String(aggregate.planExpiresAt).slice(0, 10) : null
  const expired = storedStatus === 'active' && expiresAt !== null && expiresAt < today
  const active = storedStatus === 'active' && !expired
  const limit = active
    ? (aggregate?.planLimit || planLimitFor(aggregate?.plan || 'free'))
    : 10
  const children = aggregate?.children ?? 0

  return {
    id: workspace.id,
    type: workspace.type,
    name: workspace.name,
    email: workspace.email,
    imageUrl: workspace.imageUrl,
    createdAt: workspace.createdAt,
    lastSignInAt: workspace.lastSignInAt,
    lastSeenAt: workspace.lastSeenAt,
    membersCount: workspace.membersCount,
    lastPaymentAt: aggregate?.lastPaymentAt || null,
    lastActivityAt: isoOrNull(lastActivity),
    plan: active ? (aggregate?.plan || 'free') : 'free',
    planStatus: active ? 'active' : expired ? 'expired' : storedStatus === 'cancelled' ? 'cancelled' : 'free',
    planLimit: limit,
    planExpiresAt: expiresAt,
    planPrice: active ? planPrice(aggregate?.plan || 'free', 0) : 0,
    planNote: aggregate?.planNote || null,
    billingEngine: aggregate?.billingEngine || null,
    hasData: Boolean(aggregate && (aggregate.students > 0 || aggregate.collected > 0)),
    counts: {
      students: aggregate?.students ?? 0,
      children,
      activeStudents: aggregate?.activeStudents ?? 0,
      onLeaveStudents: aggregate?.onLeaveStudents ?? 0,
      leftStudents: aggregate?.leftStudents ?? 0,
      collected: aggregate?.collected ?? 0,
      collectedThisMonth: aggregate?.collectedThisMonth ?? 0,
    },
  }
}

function summarizePlans(workspaces: any[]) {
  const distribution: Record<string, number> = {
    free: 0,
    starter: 0,
    growth: 0,
    pro: 0,
    custom: 0,
  }
  let active = 0
  let free = 0
  let expired = 0
  let mrr = 0
  let expiringSoon = 0
  const soon = daysFromNow(7)
  const today = todayIST()
  const expiring: Array<{
    id: string
    name: string
    email: string | null
    plan: string
    planLimit: number
    expiresAt: string
    daysLeft: number
  }> = []

  for (const workspace of workspaces) {
    const status = String(workspace.planStatus || 'free')
    const plan = String(workspace.plan || 'free')

    if (status !== 'active') {
      if (status === 'expired') expired++
      else free++
      distribution.free = (distribution.free || 0) + 1
      continue
    }

    active++
    mrr += Number(workspace.planPrice || 0)
    distribution[plan] = (distribution[plan] || 0) + 1
    const expiresAt = workspace.planExpiresAt ? String(workspace.planExpiresAt).slice(0, 10) : null
    if (expiresAt && expiresAt <= soon) {
      expiringSoon++
      expiring.push({
        id: String(workspace.id),
        name: String(workspace.name || 'Unnamed tutor'),
        email: workspace.email ? String(workspace.email) : null,
        plan,
        planLimit: Number(workspace.planLimit || 0),
        expiresAt,
        daysLeft: Math.round(
          (Date.parse(`${expiresAt}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
        ),
      })
    }
  }

  expiring.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))

  return { active, free, expired, mrr, expiringSoon, distribution, expiring }
}

// Access lookup lives before the guard so the UI can ask without a 403.
admin.get('/access', async (c) => {
  return c.json({
    isAdmin: await isAdmin(c),
    email: (await adminEmail(c)) || null,
  })
})

admin.use('*', async (c, next) => {
  if (!(await isAdmin(c))) return c.json({ error: 'Admin access required' }, 403)
  await next()
})

admin.get('/overview', async (c) => {
  const db = c.env.DB
  const month = monthKey()

  const [
    studentTotal,
    studentActive,
    studentOnLeave,
    studentLeft,
    studentChildren,
    collectedAllTime,
    collectedThisMonth,
    workspacesWithData,
    newTutorsThisMonth,
    feedbackTotal,
    feedbackNew,
    workspaces,
  ] = await Promise.all([
    safeCount(db, 'SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL'),
    safeCount(db, "SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL AND status = 'active'"),
    safeCount(db, "SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL AND status = 'on_leave'"),
    safeCount(db, "SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL AND status = 'left'"),
    safeCount(
      db,
      `SELECT COALESCE(SUM(COALESCE(m.cnt, 1)), 0) AS c
       FROM students s
       LEFT JOIN (
         SELECT student_id, COUNT(*) AS cnt
         FROM student_members
         WHERE status IN ('active', 'on_leave')
         GROUP BY student_id
       ) m ON m.student_id = s.id
       WHERE s.archived_at IS NULL AND s.status <> 'left'`,
    ),
    safeCount(db, "SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE COALESCE(voided_at, '') = ''"),
    safeCount(
      db,
      "SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE COALESCE(voided_at, '') = '' AND substr(payment_date, 1, 7) = ?",
      month,
    ),
    safeCount(db, 'SELECT COUNT(DISTINCT tutor_id) AS c FROM students'),
    safeCount(db, 'SELECT COUNT(*) AS c FROM tutor_directory WHERE substr(created_at, 1, 7) = ?', month),
    safeCount(db, 'SELECT COUNT(*) AS c FROM feedback'),
    safeCount(db, "SELECT COUNT(*) AS c FROM feedback WHERE status = 'new'"),
    buildWorkspaces(c),
  ])

  const planAggregates = await loadAggregates(db, month)
  const planSummary = summarizePlans(
    workspaces.map((workspace) => serializeTutor(workspace, planAggregates.get(workspace.id))),
  )
  const organizations = workspaces.filter((workspace) => workspace.type === 'org').length

  return c.json({
    tutors: {
      total: workspaces.length,
      withData: workspacesWithData,
      newThisMonth: newTutorsThisMonth,
      organizations,
      paid: planSummary.active,
      free: planSummary.free,
      expired: planSummary.expired,
      expiringSoon: planSummary.expiringSoon,
      mrr: planSummary.mrr,
      plans: planSummary.distribution,
      expiring: planSummary.expiring,
    },
    students: {
      total: studentTotal,
      children: studentChildren,
      active: studentActive,
      onLeave: studentOnLeave,
      left: studentLeft,
    },
    payments: {
      collectedAllTime,
      collectedThisMonth,
    },
    feedback: {
      total: feedbackTotal,
      new: feedbackNew,
    },
    month,
    generatedAt: new Date().toISOString(),
  })
})

admin.get('/tutors', async (c) => {
  const db = c.env.DB
  const month = monthKey()
  const page = clampInt(c.req.query('page'), 1, Number.MAX_SAFE_INTEGER, 1)
  const limit = clampInt(c.req.query('limit'), 1, 100, 20)
  const query = String(c.req.query('q') || '').trim().toLowerCase()

  const [workspaces, aggregates] = await Promise.all([
    buildWorkspaces(c),
    loadAggregates(db, month),
  ])

  const known = new Set(workspaces.map((workspace) => workspace.id))
  for (const tutorId of aggregates.keys()) {
    if (known.has(tutorId)) continue
    workspaces.push({
      id: tutorId,
      type: 'unknown',
      name: `Workspace ${tutorId.slice(0, 10)}`,
      email: null,
      imageUrl: null,
      createdAt: null,
      lastSignInAt: null,
      membersCount: 0,
      lastSeenAt: null,
    })
  }

  let rows = workspaces.map((workspace) => serializeTutor(workspace, aggregates.get(workspace.id)))
  if (query) {
    rows = rows.filter((row) => [row.name, row.email, row.id]
      .some((value) => String(value || '').toLowerCase().includes(query)))
  }

  const planFilter = String(c.req.query('plan') || '').trim().toLowerCase()
  if (planFilter && planFilter !== 'all') {
    const soon = daysFromNow(7)
    rows = rows.filter((row) => {
      const expiresAt = row.planExpiresAt ? String(row.planExpiresAt).slice(0, 10) : null
      if (planFilter === 'paid') return row.planStatus === 'active'
      if (planFilter === 'free') return row.planStatus === 'free'
      if (planFilter === 'expired') return row.planStatus === 'expired'
      if (planFilter === 'expiring') {
        return row.planStatus === 'active' && Boolean(expiresAt) && String(expiresAt) <= soon
      }
      return row.planStatus === 'active' && row.plan === planFilter
    })
  }

  rows.sort((a, b) => {
    const aTime = timestamp(a.lastActivityAt)
    const bTime = timestamp(b.lastActivityAt)
    if (aTime !== bTime) return bTime - aTime
    return a.name.localeCompare(b.name)
  })

  const total = rows.length
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * limit

  return c.json({
    page: safePage,
    limit,
    total,
    totalPages,
    tutors: rows.slice(start, start + limit),
  })
})

admin.get('/tutors/:tutorId', async (c) => {
  const db = c.env.DB
  const tutorId = c.req.param('tutorId')
  const month = monthKey()

  const [workspaces, aggregates] = await Promise.all([
    buildWorkspaces(c),
    loadAggregates(db, month),
  ])

  let workspace = workspaces.find((item) => item.id === tutorId)
  if (!workspace) {
    const user = await getClerkUser(c.env, tutorId)
    if (user) {
      workspace = {
        id: user.id,
        type: 'user',
        name: user.name,
        email: user.email,
        imageUrl: user.imageUrl,
        createdAt: user.createdAt,
        lastSignInAt: user.lastSignInAt,
        membersCount: 1,
        lastSeenAt: null,
      }
    }
  }

  const aggregate = aggregates.get(tutorId)
  if (!workspace && !aggregate) return c.json({ error: 'Tutor not found' }, 404)

  if (!workspace) {
    workspace = {
      id: tutorId,
      type: 'unknown',
      name: `Workspace ${tutorId.slice(0, 10)}`,
      email: null,
      imageUrl: null,
      createdAt: null,
      lastSignInAt: null,
      membersCount: 0,
      lastSeenAt: null,
    }
  }

  const [members, studentResult, paymentResult, feedbackResult, planInfo, planEventsResult] = await Promise.all([
    workspace.type === 'org'
      ? getClerkOrganizationMembers(c.env, tutorId)
      : Promise.resolve([]),
    db.prepare(
      `SELECT id, name, class_name, school, monthly_fee, joining_date, status, created_at
       FROM students
       WHERE tutor_id = ? AND archived_at IS NULL
       ORDER BY name ASC`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT p.id, p.amount, p.payment_date, p.payment_mode, s.name AS student_name
       FROM payments p
       JOIN students s ON p.student_id = s.id
       WHERE s.tutor_id = ? AND COALESCE(p.voided_at, '') = ''
       ORDER BY p.payment_date DESC, p.created_at DESC
       LIMIT 20`,
    ).bind(tutorId).all(),
    db.prepare(
      `SELECT id, category, message, status, user_email, user_name, created_at
       FROM feedback
       WHERE org_id = ?
       ORDER BY created_at DESC
       LIMIT 50`,
    ).bind(tutorId).all().catch(() => ({ results: [] })),
    getPlanInfo(db, tutorId),
    db.prepare(
      `SELECT id, action, from_plan, to_plan, student_limit, expires_at, note, created_by, created_at
       FROM plan_events
       WHERE tutor_id = ?
       ORDER BY created_at DESC
       LIMIT 20`,
    ).bind(tutorId).all().catch(() => ({ results: [] })),
  ])

  const students = (studentResult.results || []) as any[]
  const studentIds = new Set(students.map((student) => student.id))

  // The ledger is the only reliable source for outstanding dues. It may
  // backfill missing enrollment/member rows for this tutor, exactly like the
  // normal tutor dashboard does.
  let ledgerRows: Awaited<ReturnType<typeof loadTutorLedger>> = []
  try {
    const loaded = await loadTutorLedger(db, tutorId)
    ledgerRows = loaded.filter((student) => studentIds.has(student.id))
  } catch (error) {
    console.error('Admin ledger load failed', error)
  }
  const ledgerById = new Map(ledgerRows.map((student) => [student.id, student]))

  const studentPayload = students.map((student) => {
    const ledger = ledgerById.get(student.id)?.ledger
    return {
      id: student.id,
      name: student.name,
      class_name: student.class_name,
      school: student.school,
      monthly_fee: Number(student.monthly_fee || 0),
      joining_date: student.joining_date,
      status: student.status || 'active',
      due: ledger?.totalDue ?? 0,
      ledgerStatus: ledger?.status ?? 'PAID',
      reviewStatus: ledger?.hasReviewEnrollment ? 'needs_review' : 'confirmed',
    }
  })

  const outstanding = studentPayload.reduce((sum, student) => sum + Number(student.due || 0), 0)

  return c.json({
    tutor: {
      ...serializeTutor(workspace, aggregate),
      planStatus: planInfo.status,
      plan: planInfo.plan,
      planLimit: planInfo.limit,
      planExpiresAt: planInfo.expiresAt,
      planPrice: planInfo.price,
      counts: {
        students: aggregate?.students ?? students.length,
        children: planInfo.used,
        activeStudents: aggregate?.activeStudents ?? 0,
        onLeaveStudents: aggregate?.onLeaveStudents ?? 0,
        leftStudents: aggregate?.leftStudents ?? 0,
        collected: aggregate?.collected ?? 0,
        collectedThisMonth: aggregate?.collectedThisMonth ?? 0,
        outstanding,
      },
    },
    plan: planInfo,
    plan_catalog: PLAN_CATALOG,
    plan_events: planEventsResult.results || [],
    members,
    students: studentPayload,
    payments: paymentResult.results || [],
    feedback: feedbackResult.results || [],
  })
})

/**
 * Activate, change or extend a tutor's plan. Plan changes are deliberately
 * manual: the owner confirms payment on WhatsApp, then clicks here.
 */
admin.patch('/tutors/:tutorId/plan', async (c) => {
  const db = c.env.DB
  const tutorId = c.req.param('tutorId')
  const body = await c.req.json().catch(() => ({}))

  const before = await getPlanInfo(db, tutorId)
  const plan = String(body.plan || '').trim()
  if (!isPlanKey(plan)) {
    return c.json({ error: 'Plan must be free, starter, growth, pro or custom.' }, 400)
  }

  const note = body.note !== undefined ? String(body.note || '').trim().slice(0, 500) || null : null
  const requestedDays = Number(body.days ?? 30)
  const days = Number.isFinite(requestedDays) ? Math.min(Math.max(Math.trunc(requestedDays), 1), 3650) : 30

  if (plan === 'free') {
    await db.prepare(
      `UPDATE tutor_settings
       SET plan_type = 'free', plan_status = 'free', student_limit = 10,
           plan_started_at = NULL, plan_expires_at = NULL,
           plan_note = ?, plan_updated_at = CURRENT_TIMESTAMP
       WHERE tutor_id = ?`,
    ).bind(note, tutorId).run()
  } else {
    const customLimit = Number(body.student_limit ?? 0)
    const limit = plan === 'custom'
      ? Math.max(1, Math.min(Math.trunc(customLimit) || 1, 10_000))
      : planLimitFor(plan)
    if (plan === 'custom' && !customLimit) {
      return c.json({ error: 'A custom plan needs a student limit.' }, 400)
    }

    // Extending a live plan adds days from its current expiry; otherwise start
    // from today.
    const extend = Boolean(body.extend)
    const currentExpiry = before.expiresAt
    const base = extend && currentExpiry && currentExpiry >= todayIST()
      ? currentExpiry
      : todayIST()
    const baseDate = new Date(`${base}T00:00:00Z`)
    baseDate.setUTCDate(baseDate.getUTCDate() + days)
    const expiry = baseDate.toISOString().slice(0, 10)

    await db.prepare(
      `UPDATE tutor_settings
       SET plan_type = ?, plan_status = 'active', student_limit = ?,
           plan_started_at = COALESCE(?, CURRENT_TIMESTAMP), plan_expires_at = ?,
           plan_note = ?, plan_updated_at = CURRENT_TIMESTAMP
       WHERE tutor_id = ?`,
    ).bind(plan, limit, before.startedAt || todayIST(), expiry, note, tutorId).run()
  }

  const after = await getPlanInfo(db, tutorId)
  const eventId = (globalThis as any).crypto.randomUUID()
  await db.prepare(
    `INSERT INTO plan_events
       (id, tutor_id, action, from_plan, to_plan, student_limit, expires_at, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    eventId,
    tutorId,
    plan === 'free' ? 'free' : body.extend ? 'extend' : before.status === 'free' ? 'activate' : 'change',
    before.plan,
    after.plan,
    after.limit,
    after.expiresAt,
    note,
    (await adminEmail(c)) || null,
  ).run()

  return c.json({
    message: plan === 'free' ? 'Plan set to Free.' : `${after.label} plan activated.`,
    plan: after,
    catalog: PLAN_CATALOG,
  })
})

function shiftMonth(month: string, delta: number): string {
  const [year, monthIndex] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, monthIndex - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthEndOf(month: string): string {
  const [year, monthIndex] = month.split('-').map(Number)
  return new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10)
}

/**
 * Monthly recurring revenue replayed from `plan_events`.
 *
 * Each tutor's events are folded into a timeline; the last event on or before a
 * month's final day decides that month's contribution. Tutors whose settings
 * predate `plan_events` are seeded from `tutor_settings` so history is not
 * blank for them.
 */
admin.get('/plans/history', async (c) => {
  const db = c.env.DB
  const monthsBack = clampInt(c.req.query('months'), 1, 24, 6)

  const [eventResult, settingsResult, directory] = await Promise.all([
    db.prepare(
      `SELECT id, tutor_id, action, from_plan, to_plan, student_limit, expires_at, note, created_at
       FROM plan_events ORDER BY created_at ASC`,
    ).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT tutor_id, plan_type, plan_status, plan_expires_at, plan_started_at, plan_updated_at
       FROM tutor_settings`,
    ).all().catch(() => ({ results: [] })),
    loadDirectory(db).catch(() => []),
  ])

  const names = new Map<string, string>()
  for (const row of directory as any[]) {
    if (row.tutor_id) names.set(String(row.tutor_id), row.name || 'Unnamed tutor')
  }

  interface TimelineEntry {
    plan: string
    expiresAt: string | null
    at: string
  }
  const timelines = new Map<string, TimelineEntry[]>()
  const push = (tutorId: string, entry: TimelineEntry) => {
    if (!tutorId) return
    const list = timelines.get(tutorId) || []
    list.push(entry)
    timelines.set(tutorId, list)
  }

  const withEvents = new Set<string>()
  for (const row of (eventResult.results || []) as any[]) {
    const tutorId = String(row.tutor_id || '')
    if (!tutorId) continue
    withEvents.add(tutorId)
    push(tutorId, {
      plan: String(row.to_plan || 'free'),
      expiresAt: row.expires_at ? String(row.expires_at).slice(0, 10) : null,
      at: String(row.created_at || ''),
    })
  }

  for (const row of (settingsResult.results || []) as any[]) {
    const tutorId = String(row.tutor_id || '')
    if (!tutorId || withEvents.has(tutorId)) continue
    push(tutorId, {
      plan: String(row.plan_status === 'active' ? row.plan_type || 'free' : 'free'),
      expiresAt: row.plan_expires_at ? String(row.plan_expires_at).slice(0, 10) : null,
      at: String(row.plan_started_at || row.plan_updated_at || ''),
    })
  }

  const current = monthKey()
  const months: Array<{ month: string; mrr: number; paid: number }> = []

  for (let offset = monthsBack - 1; offset >= 0; offset--) {
    const month = shiftMonth(current, -offset)
    const end = monthEndOf(month)
    let mrr = 0
    let paid = 0

    for (const timeline of timelines.values()) {
      const sorted = timeline.slice().sort((a, b) => (a.at || '').localeCompare(b.at || ''))
      let effective: TimelineEntry | null = null
      for (const entry of sorted) {
        const day = entry.at.slice(0, 10)
        if (!day || day <= end) effective = entry
      }
      if (!effective) continue
      if (effective.plan === 'free') continue
      if (effective.expiresAt && effective.expiresAt < end) continue
      const price = planPrice(effective.plan, 0)
      if (price <= 0) continue
      mrr += price
      paid++
    }

    months.push({ month, mrr, paid })
  }

  const recent = ((eventResult.results || []) as any[])
    .slice()
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 8)
    .map((row) => ({
      id: String(row.id),
      tutorId: String(row.tutor_id),
      tutorName: names.get(String(row.tutor_id)) || `Workspace ${String(row.tutor_id).slice(0, 10)}`,
      action: String(row.action || ''),
      fromPlan: row.from_plan ? String(row.from_plan) : null,
      toPlan: row.to_plan ? String(row.to_plan) : null,
      expiresAt: row.expires_at ? String(row.expires_at).slice(0, 10) : null,
      createdAt: row.created_at || null,
    }))

  return c.json({ months, recent, catalog: PLAN_CATALOG })
})

export default admin
