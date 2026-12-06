import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import remindersRoute from './routes/reminders'
import { checkAndCreateReminders } from './utils/reminder'

type Bindings = {
  DB: any

  CLERK_PUBLISHABLE_KEY: string
  CLERK_SECRET_KEY: string
}

const app = new Hono<{ Bindings: Bindings }>()

app.use('*', cors({
  origin: ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://tuition-bit.pages.dev'], // Frontend URL
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
}))

// Clerk Middleware
app.use('*', clerkMiddleware())

app.get('/', (c) => {
  return c.text('Tuition Bit API is running!')
})

// Protected routes group
const api = app.basePath('/api')

api.use('*', async (c, next) => {
  const auth = getAuth(c)
  if (!auth?.userId) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  await next()
})

api.get('/students', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM students WHERE tutor_id = ? ORDER BY created_at DESC'
  ).bind(tutorId).all()

  return c.json(results)
})

api.post('/students', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const body = await c.req.json()
  const id = (globalThis as any).crypto.randomUUID()
  
  await c.env.DB.prepare(
    `INSERT INTO students (id, tutor_id, name, class_name, school, board, whatsapp, monthly_fee, joining_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, tutorId, body.name, body.class_name, body.school, body.board,
    body.whatsapp, body.monthly_fee, body.joining_date
  ).run()

  return c.json({ id, message: 'Student created successfully' })
})

api.post('/students/bulk', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const body = await c.req.json()
  const students = body.students || []
  let inserted = 0

  for (const s of students) {
    if (!s.name || !s.class_name || !s.school || !s.monthly_fee || !s.joining_date) continue
    const id = (globalThis as any).crypto.randomUUID()
    await c.env.DB.prepare(
      `INSERT INTO students (id, tutor_id, name, class_name, school, board, whatsapp, monthly_fee, joining_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, tutorId, s.name, s.class_name, s.school, s.board || null,
      s.whatsapp || null, Number(s.monthly_fee), s.joining_date
    ).run()
    inserted++
  }

  return c.json({ message: `${inserted} students imported successfully`, count: inserted })
})

api.put('/students/:id', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const id = c.req.param('id')
  const body = await c.req.json()

  await c.env.DB.prepare(
    `UPDATE students SET name = ?, class_name = ?, school = ?, board = ?, whatsapp = ?, monthly_fee = ?, joining_date = ?
     WHERE id = ? AND tutor_id = ?`
  ).bind(
    body.name, body.class_name, body.school, body.board, body.whatsapp, body.monthly_fee, body.joining_date, id, tutorId
  ).run()

  return c.json({ message: 'Student updated successfully' })
})

api.delete('/students/:id', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const id = c.req.param('id')

  await c.env.DB.prepare('DELETE FROM students WHERE id = ? AND tutor_id = ?').bind(id, tutorId).run()

  return c.json({ message: 'Student deleted successfully' })
})

api.get('/students/:id', async (c) => {
  const auth = getAuth(c)
  const id = c.req.param('id')
  const tutorId = auth!.orgId || auth!.userId

  const student = await c.env.DB.prepare('SELECT * FROM students WHERE id = ? AND tutor_id = ?').bind(id, tutorId).first()
  if (!student) return c.json({ error: 'Not found' }, 404)
  return c.json(student)
})

api.get('/students/:id/fees', async (c) => {
  const auth = getAuth(c)
  const studentId = c.req.param('id')
  
  // Get all payments for this student
  const payments = await c.env.DB.prepare('SELECT * FROM payments WHERE student_id = ? ORDER BY payment_date DESC, created_at DESC').bind(studentId).all()
  
  return c.json({
    payments: payments.results
  })
})

api.post('/students/:id/payments', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const studentId = c.req.param('id')
  const body = await c.req.json()
  const billingPeriod = String(body.billing_period || '').trim()

  const student = await c.env.DB.prepare('SELECT * FROM students WHERE id = ? AND tutor_id = ?').bind(studentId, tutorId).first()
  if (!student) return c.json({ error: 'Student not found' }, 404)

  if (!billingPeriod) return c.json({ error: 'Billing period is required' }, 400)

  const paymentMode = String(body.payment_mode || 'Cash').trim()
  if (!['Cash', 'Online'].includes(paymentMode)) return c.json({ error: 'Payment mode must be Cash or Online' }, 400)

  const amount = Number(body.amount)
  const monthlyFee = Number(student.monthly_fee)
  if (!amount || amount <= 0) return c.json({ error: 'Amount must be greater than 0' }, 400)
  if (amount !== monthlyFee) {
    return c.json({ error: `Partial payments not allowed. Full monthly fee is ₹${monthlyFee}.` }, 400)
  }

  const existing = await c.env.DB.prepare(
    'SELECT id FROM payments WHERE student_id = ? AND billing_period = ?'
  ).bind(studentId, billingPeriod).first()
  if (existing) {
    return c.json({ error: `A payment already exists for ${billingPeriod}. Use edit to modify it instead of adding a duplicate.` }, 409)
  }

  const paymentId = (globalThis as any).crypto.randomUUID()
  const today = new Date().toISOString()
  
  await c.env.DB.prepare(
    'INSERT INTO payments (id, student_id, amount, payment_date, billing_period, payment_mode, notes) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(paymentId, studentId, amount, today, billingPeriod, paymentMode, body.notes || '').run()
  
  return c.json({ id: paymentId, message: 'Payment recorded successfully' })
})

api.put('/payments/:id', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const paymentId = c.req.param('id')
  const body = await c.req.json()
  const billingPeriod = String(body.billing_period || '').trim()

  const payment = await c.env.DB.prepare(
    'SELECT p.* FROM payments p JOIN students s ON p.student_id = s.id WHERE p.id = ? AND s.tutor_id = ?'
  ).bind(paymentId, tutorId).first()
  if (!payment) return c.json({ error: 'Payment not found' }, 404)

  if (!billingPeriod) return c.json({ error: 'Billing period is required' }, 400)

  const paymentMode = String(body.payment_mode || 'Cash').trim()
  if (!['Cash', 'Online'].includes(paymentMode)) return c.json({ error: 'Payment mode must be Cash or Online' }, 400)

  const student = await c.env.DB.prepare('SELECT * FROM students WHERE id = ? AND tutor_id = ?').bind(payment.student_id, tutorId).first()
  const monthlyFee = Number(student?.monthly_fee || 0)
  const amount = Number(body.amount)
  if (!amount || amount <= 0) return c.json({ error: 'Amount must be greater than 0' }, 400)
  if (amount !== monthlyFee) {
    return c.json({ error: `Partial payments not allowed. Full monthly fee is ₹${monthlyFee}.` }, 400)
  }

  const existing = await c.env.DB.prepare(
    'SELECT id FROM payments WHERE student_id = ? AND billing_period = ? AND id != ?'
  ).bind(payment.student_id, billingPeriod, paymentId).first()
  if (existing) {
    return c.json({ error: `A payment already exists for ${billingPeriod}. Choose a different period.` }, 409)
  }

  await c.env.DB.prepare(
    'UPDATE payments SET amount = ?, billing_period = ?, payment_mode = ?, notes = ? WHERE id = ?'
  ).bind(amount, billingPeriod, paymentMode, body.notes || '', paymentId).run()

  return c.json({ message: 'Payment updated successfully' })
})

api.delete('/payments/:id', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const paymentId = c.req.param('id')

  const payment = await c.env.DB.prepare(
    'SELECT p.id FROM payments p JOIN students s ON p.student_id = s.id WHERE p.id = ? AND s.tutor_id = ?'
  ).bind(paymentId, tutorId).first()
  if (!payment) return c.json({ error: 'Payment not found' }, 404)

  await c.env.DB.prepare('DELETE FROM payments WHERE id = ?').bind(paymentId).run()

  return c.json({ message: 'Payment deleted successfully' })
})

const MONTH_NUMBERS: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
}

// billing_period has been stored as free text ("2026-10", "October 2026", "11/2026").
// Normalise to a single YYYY-MM key so a payment is only ever counted once, in one month.
const toMonthKey = (billingPeriod: unknown, paymentDate: unknown): string | null => {
  const raw = String(billingPeriod ?? '').trim()

  // Already canonical: 2026-10 or 2026-10-01
  if (/^\d{4}-\d{2}/.test(raw)) return raw.slice(0, 7)

  // Month name + year: "October 2026", "oct 2026", "Sept-2026"
  const named = /^([A-Za-z]+)\s*[-,'/]?\s*(\d{4})$/.exec(raw)
  if (named) {
    const month = MONTH_NUMBERS[named[1].toLowerCase()]
    if (month) return `${named[2]}-${month}`
  }

  // Numeric month + year: "11/2026", "11-2026", "11 2026"
  const numeric = /^(\d{1,2})\s*[-,'/ ]\s*(\d{4})$/.exec(raw)
  if (numeric) {
    const month = Number(numeric[1])
    if (month >= 1 && month <= 12) return `${numeric[2]}-${String(month).padStart(2, '0')}`
  }

  // Fall back to when the payment was recorded.
  const fallback = String(paymentDate ?? '').trim()
  if (/^\d{4}-\d{2}/.test(fallback)) return fallback.slice(0, 7)

  return null
}

const monthsDue = (joinDate: Date, now: Date) => {
  // Fees become due on the day before the monthly anniversary.
  // Example: join 03/04/2026 -> first due date 02/05/2026.
  const dueDay = Math.max(1, joinDate.getDate() - 1)
  const firstDue = new Date(joinDate.getFullYear(), joinDate.getMonth() + 1, dueDay)
  if (now < firstDue) return 0

  let months = (now.getFullYear() - firstDue.getFullYear()) * 12 + (now.getMonth() - firstDue.getMonth())
  if (now.getDate() >= dueDay) months += 1
  return Math.max(months, 0)
}

api.get('/fees', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  
  const students = await c.env.DB.prepare('SELECT * FROM students WHERE tutor_id = ?').bind(tutorId).all()
  const paymentsQuery = await c.env.DB.prepare('SELECT student_id, sum(amount) as total_paid FROM payments GROUP BY student_id').all()
  
  const paymentsMap = new Map(paymentsQuery.results.map((p: any) => [p.student_id, p.total_paid || 0]))
  
  const now = new Date()
  
  const results = students.results.map((student: any) => {
      const joinDate = new Date(student.joining_date)
      const monthsPassed = monthsDue(joinDate, now)
      
      const monthlyFee = Number(student.monthly_fee)
      const expectedTotal = monthsPassed * monthlyFee
      const totalPaid = Number(paymentsMap.get(student.id) || 0)
      
      let pendingMonths = 0
      let paidMonths = monthlyFee ? totalPaid / monthlyFee : 0
      let overpaidAmount = 0
      
      if (totalPaid >= expectedTotal) {
          overpaidAmount = totalPaid - expectedTotal
      } else {
          pendingMonths = monthlyFee ? Math.ceil((expectedTotal - totalPaid) / monthlyFee) : 0
      }
      
      return {
          student_id: student.id,
          name: student.name,
          class_name: student.class_name,
          monthly_fee: student.monthly_fee,
          months_passed: monthsPassed,
          total_paid: totalPaid,
          paid_months: paidMonths,
          pending_months: pendingMonths,
          status: pendingMonths > 0 ? (pendingMonths > 1 ? 'OVERDUE' : 'PENDING') : 'PAID'
      }
  })
  
  return c.json(results)
})

api.get('/attendance', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const date = c.req.query('date') || new Date().toISOString().split('T')[0]

  // Get all students for tutor
  const students = await c.env.DB.prepare('SELECT id, name, class_name FROM students WHERE tutor_id = ? ORDER BY name ASC').bind(tutorId).all()
  
  // Get attendance records for date
  const records = await c.env.DB.prepare(
    'SELECT a.* FROM attendance a JOIN students s ON a.student_id = s.id WHERE s.tutor_id = ? AND a.date = ?'
  ).bind(tutorId, date).all()

  const attendanceMap = new Map(records.results.map((r: any) => [r.student_id, r.status]))

  const result = students.results.map((s: any) => ({
    student_id: s.id,
    name: s.name,
    class_name: s.class_name,
    status: attendanceMap.get(s.id) || null // null means not marked yet
  }))

  return c.json(result)
})

api.post('/attendance', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId
  const body = await c.req.json()
  const { date, records } = body // records: { student_id, status }[]
  
  // Delete existing records for this date
  for (const record of records) {
      await c.env.DB.prepare('DELETE FROM attendance WHERE student_id = ? AND date = ?').bind(record.student_id, date).run()
      
      if (record.status) {
          const id = (globalThis as any).crypto.randomUUID()
          await c.env.DB.prepare(
            'INSERT INTO attendance (id, student_id, date, status) VALUES (?, ?, ?, ?)'
          ).bind(id, record.student_id, date, record.status).run()
      }
  }

  return c.json({ message: 'Attendance updated successfully' })
})

api.get('/metrics', async (c) => {
  const auth = getAuth(c)
  const tutorId = auth!.orgId || auth!.userId

  const studentsCount = await c.env.DB.prepare('SELECT COUNT(*) as count FROM students WHERE tutor_id = ?').bind(tutorId).first('count')

  const students = await c.env.DB.prepare('SELECT * FROM students WHERE tutor_id = ?').bind(tutorId).all()
  const paymentsQuery = await c.env.DB.prepare('SELECT student_id, sum(amount) as total_paid FROM payments GROUP BY student_id').all()
  const paymentsMap = new Map(paymentsQuery.results.map((p: any) => [p.student_id, Number(p.total_paid || 0)]))
  
  const now = new Date()
  let totalFeeCollectedThisMonth = 0
  let overdueCount = 0
  let totalDue = 0

  const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  // Collection split by payment mode, for this month plus the previous 5.
  // Requires migration 0003 (payments.payment_mode).
  const trendKeys: string[] = []
  for (let back = 5; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth() - back, 1)
    trendKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  const trend = new Map(trendKeys.map((key) => [key, { month: key, cash: 0, online: 0, total: 0 }]))

  const scopedPayments = await c.env.DB.prepare(
    `SELECT p.billing_period, p.payment_date, p.payment_mode, p.amount
     FROM payments p
     JOIN students s ON p.student_id = s.id
     WHERE s.tutor_id = ?`
  ).bind(tutorId).all()

  let cashThisMonth = 0
  let onlineThisMonth = 0

  for (const row of scopedPayments.results as any[]) {
    const key = toMonthKey(row.billing_period, row.payment_date)
    if (!key) continue

    const amount = Number(row.amount || 0)
    const isOnline = String(row.payment_mode || 'Cash').toLowerCase() === 'online'

    const bucket = trend.get(key)
    if (bucket) {
      if (isOnline) bucket.online += amount
      else bucket.cash += amount
      bucket.total += amount
    }

    if (key === thisMonthKey) {
      if (isOnline) onlineThisMonth += amount
      else cashThisMonth += amount
    }
  }

  totalFeeCollectedThisMonth = cashThisMonth + onlineThisMonth

  for (const student of students.results as any[]) {
    const joinDate = new Date(student.joining_date)
    const monthsPassed = monthsDue(joinDate, now)
    const monthlyFee = Number(student.monthly_fee)
    const expectedTotal = monthsPassed * monthlyFee
    const rawPaid = paymentsMap.get(student.id)
    const totalPaid: number = typeof rawPaid === 'number' ? rawPaid : 0
    if (totalPaid < expectedTotal) {
      const pendingMonths = monthlyFee ? Math.ceil((expectedTotal - totalPaid) / monthlyFee) : 0
      totalDue += pendingMonths * monthlyFee
      if (pendingMonths > 1) overdueCount++
    }
  }

  return c.json({
    totalStudents: studentsCount,
    activeStudents: studentsCount,
    feeCollected: totalFeeCollectedThisMonth,
    feeCollectedCash: cashThisMonth,
    feeCollectedOnline: onlineThisMonth,
    feeDue: totalDue,
    overdue: overdueCount,
    month: thisMonthKey,
    collectionTrend: trendKeys.map((key) => trend.get(key))
  })
})

api.post('/trigger-reminders', async (c) => {
  await checkAndCreateReminders(c.env)
  return c.json({ message: 'Reminder check complete' })
})

api.route('/reminders', remindersRoute)

export default {
  fetch: app.fetch,
  async scheduled(event: any, env: any, ctx: any) {
    await checkAndCreateReminders(env)
  },
}
