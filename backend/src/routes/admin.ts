import { Hono } from 'hono'
import { adminEmail, isAdmin } from '../lib/admin'
import {
  getClerkOrganizationMembers,
  getClerkUser,
  listAllClerkOrganizations,
  listAllClerkUsers,
  listClerkOrganizations,
  listClerkUsers,
} from '../lib/clerk'
import type { ClerkOrganizationSummary, ClerkUserSummary } from '../lib/clerk'
import { loadTutorLedger } from '../lib/ledger'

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
  activeStudents: number
  onLeaveStudents: number
  leftStudents: number
  collected: number
  collectedThisMonth: number
  lastPaymentAt: string | null
  lastStudentAt: string | null
  plan: string | null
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

async function buildWorkspaces(c: any): Promise<Workspace[]> {
  const [directory, clerk] = await Promise.all([
    loadDirectory(c.env.DB),
    loadClerkDirectory(c.env),
  ])

  const byId = new Map<string, Workspace>()
  for (const row of directory) {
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
        activeStudents: 0,
        onLeaveStudents: 0,
        leftStudents: 0,
        collected: 0,
        collectedThisMonth: 0,
        lastPaymentAt: null,
        lastStudentAt: null,
        plan: null,
        billingEngine: null,
      }
      map.set(tutorId, value)
    }
    return value
  }

  try {
    const [studentResult, paymentResult, settingsResult] = await Promise.all([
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
           COALESCE(SUM(p.amount), 0) AS collected,
           SUM(CASE WHEN substr(p.payment_date, 1, 7) = ? THEN p.amount ELSE 0 END) AS collected_this_month,
           MAX(p.payment_date) AS last_payment_at
         FROM payments p
         JOIN students s ON p.student_id = s.id
         WHERE COALESCE(p.voided_at, '') = ''
         GROUP BY s.tutor_id`,
      ).bind(month).all(),
      db.prepare('SELECT tutor_id, plan_type, billing_engine FROM tutor_settings').all(),
    ])

    for (const row of (studentResult.results || []) as any[]) {
      const value = entry(String(row.tutor_id))
      value.students = Number(row.students || 0)
      value.activeStudents = Number(row.active_students || 0)
      value.onLeaveStudents = Number(row.on_leave_students || 0)
      value.leftStudents = Number(row.left_students || 0)
      value.lastStudentAt = row.last_student_at || null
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
    plan: aggregate?.plan || null,
    billingEngine: aggregate?.billingEngine || null,
    hasData: Boolean(aggregate && (aggregate.students > 0 || aggregate.collected > 0)),
    counts: {
      students: aggregate?.students ?? 0,
      activeStudents: aggregate?.activeStudents ?? 0,
      onLeaveStudents: aggregate?.onLeaveStudents ?? 0,
      leftStudents: aggregate?.leftStudents ?? 0,
      collected: aggregate?.collected ?? 0,
      collectedThisMonth: aggregate?.collectedThisMonth ?? 0,
    },
  }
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
    collectedAllTime,
    collectedThisMonth,
    workspacesWithData,
    directoryCount,
    newTutorsThisMonth,
    feedbackTotal,
    feedbackNew,
  ] = await Promise.all([
    safeCount(db, 'SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL'),
    safeCount(db, "SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL AND status = 'active'"),
    safeCount(db, "SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL AND status = 'on_leave'"),
    safeCount(db, "SELECT COUNT(*) AS c FROM students WHERE archived_at IS NULL AND status = 'left'"),
    safeCount(db, "SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE COALESCE(voided_at, '') = ''"),
    safeCount(
      db,
      "SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE COALESCE(voided_at, '') = '' AND substr(payment_date, 1, 7) = ?",
      month,
    ),
    safeCount(db, 'SELECT COUNT(DISTINCT tutor_id) AS c FROM students'),
    safeCount(db, 'SELECT COUNT(*) AS c FROM tutor_directory'),
    safeCount(db, 'SELECT COUNT(*) AS c FROM tutor_directory WHERE substr(created_at, 1, 7) = ?', month),
    safeCount(db, 'SELECT COUNT(*) AS c FROM feedback'),
    safeCount(db, "SELECT COUNT(*) AS c FROM feedback WHERE status = 'new'"),
  ])

  let clerkUsers = 0
  let clerkOrganizations = 0
  try {
    const [users, organizations] = await Promise.all([
      listClerkUsers(c.env, { limit: 1 }),
      listClerkOrganizations(c.env, { limit: 1 }),
    ])
    clerkUsers = users.totalCount
    clerkOrganizations = organizations.totalCount
  } catch (error) {
    console.error('Clerk overview counts failed', error)
  }

  const tutorTotal = clerkUsers + clerkOrganizations || directoryCount || workspacesWithData

  return c.json({
    tutors: {
      total: tutorTotal,
      withData: workspacesWithData,
      newThisMonth: newTutorsThisMonth,
      organizations: clerkOrganizations,
    },
    students: {
      total: studentTotal,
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

  const [members, studentResult, paymentResult, feedbackResult] = await Promise.all([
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
      counts: {
        students: aggregate?.students ?? students.length,
        activeStudents: aggregate?.activeStudents ?? 0,
        onLeaveStudents: aggregate?.onLeaveStudents ?? 0,
        leftStudents: aggregate?.leftStudents ?? 0,
        collected: aggregate?.collected ?? 0,
        collectedThisMonth: aggregate?.collectedThisMonth ?? 0,
        outstanding,
      },
    },
    members,
    students: studentPayload,
    payments: paymentResult.results || [],
    feedback: feedbackResult.results || [],
  })
})

export default admin
