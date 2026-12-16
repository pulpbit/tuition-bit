import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import '../src/index.css';
import DashboardLayout from '../src/layouts/DashboardLayout';
import Dashboard from '../src/pages/Dashboard';
import StudentsList from '../src/pages/StudentsList';
import FeesList from '../src/pages/FeesList';
import Attendance from '../src/pages/Attendance';
import Reminders from '../src/pages/Reminders';
import StudentDetails from '../src/pages/StudentDetails';

const month = (back: number) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - back);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const METRICS = {
  totalStudents: 24,
  activeStudents: 24,
  feeCollected: 46000,
  feeCollectedCash: 29000,
  feeCollectedOnline: 17000,
  feeDue: 18500,
  overdue: 3,
  month: month(0),
  collectionTrend: [
    { month: month(5), cash: 31000, online: 12000, total: 43000 },
    { month: month(4), cash: 28000, online: 16000, total: 44000 },
    { month: month(3), cash: 34000, online: 14000, total: 48000 },
    { month: month(2), cash: 22000, online: 21000, total: 43000 },
    { month: month(1), cash: 26000, online: 19000, total: 45000 },
    { month: month(0), cash: 29000, online: 17000, total: 46000 },
  ],
};

const STUDENTS = [
  { id: 's1', name: 'Aarav Sharma', class_name: '10th', school: 'Delhi Public School', board: 'CBSE', whatsapp: '+919876543210', monthly_fee: 2000, joining_date: '2026-01-15' },
  { id: 's2', name: 'Sara Ahmed', class_name: '8th', school: "St Mary's High", board: 'ICSE', whatsapp: '+919876543211', monthly_fee: 1500, joining_date: '2026-02-01' },
  { id: 's3', name: 'Rohan Verma', class_name: '9th', school: 'Nehru Public School', board: 'CBSE', whatsapp: '+919876543212', monthly_fee: 1800, joining_date: '2025-11-01' },
  { id: 's4', name: 'Ishaan Kapoor', class_name: '11th', school: 'Modern School', board: 'CBSE', whatsapp: null, monthly_fee: 2500, joining_date: '2026-03-10' },
  { id: 's5', name: 'Meera Nair', class_name: '7th', school: 'Springdale Academy', board: 'ICSE', whatsapp: '+919876543214', monthly_fee: 1200, joining_date: '2026-01-05' },
  { id: 's6', name: 'Kabir Singh', class_name: '10th', school: 'DPS R.K. Puram', board: 'CBSE', whatsapp: '+919876543215', monthly_fee: 2200, joining_date: '2025-09-01' },
];

const FEES = STUDENTS.map((s, i) => ({
  student_id: s.id,
  name: s.name,
  class_name: s.class_name,
  monthly_fee: s.monthly_fee,
  months_passed: 9,
  total_paid: (9 - (i % 4)) * s.monthly_fee,
  paid_months: 9 - (i % 4),
  pending_months: i % 4,
  status: i % 4 === 0 ? 'PAID' : i % 4 === 1 ? 'PENDING' : 'OVERDUE',
}));

const ATTENDANCE = STUDENTS.map((s, i) => ({
  student_id: s.id,
  name: s.name,
  class_name: s.class_name,
  status: i % 3 === 0 ? ('present' as const) : i % 3 === 1 ? ('absent' as const) : null,
}));

const REMINDERS = [
  { id: 'r1', student_name: 'Aarav Sharma', whatsapp: '+919876543210', message: 'Dear parent, fees for October 2026 are pending. Please pay ₹2000 at your convenience. Thank you.', reminder_number: 1, created_at: '2026-10-01T09:00:00Z', status: 'pending' },
  { id: 'r2', student_name: 'Rohan Verma', whatsapp: '+919876543212', message: 'Dear parent, this is a reminder that fees are overdue. Please clear the dues at the earliest.', reminder_number: 2, created_at: '2026-10-01T09:00:00Z', status: 'pending' },
];

const PAYMENTS = [
  { id: 'p1', student_id: 's1', amount: 2000, payment_date: '2026-10-02', billing_period: '2026-10', payment_mode: 'Online', notes: 'UPI' },
  { id: 'p2', student_id: 's1', amount: 2000, payment_date: '2026-09-02', billing_period: '2026-09', payment_mode: 'Cash', notes: '' },
  { id: 'p3', student_id: 's1', amount: 2000, payment_date: '2026-08-03', billing_period: '2026-08', payment_mode: 'Cash', notes: '' },
];

let reminders = REMINDERS.map((r) => ({ ...r }));

const ROUTES: Record<string, () => unknown> = {
  '/api/metrics': () => METRICS,
  '/api/students': () => STUDENTS,
  '/api/fees': () => FEES,
  '/api/attendance': () => ATTENDANCE,
  '/api/reminders': () => reminders,
  '/api/students/s1/fees': () => PAYMENTS,
  '/api/students/s1': () => STUDENTS[0],
};

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(typeof input === 'object' && 'url' in input ? input.url : input);
  const method = (init?.method || 'GET').toUpperCase();

  // Mirror the real API: sent/dismiss removes the reminder from the pending list.
  const settle = /\/api\/reminders\/([^/?]+)\/(sent|dismiss)/.exec(url);
  if (settle && method === 'POST') {
    const id = decodeURIComponent(settle[1]);
    if (!reminders.some((r) => r.id === id)) return json({ error: 'Reminder not found' }, 404);
    reminders = reminders.filter((r) => r.id !== id);
    return json({ message: 'Reminder updated', status: settle[2] });
  }

  const key = Object.keys(ROUTES).find((k) => url.includes(k));
  return json(key ? ROUTES[key]() : []);
}) as typeof fetch;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/students" element={<StudentsList />} />
          <Route path="/students/:id" element={<StudentDetails />} />
          <Route path="/fees" element={<FeesList />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/reminders" element={<Reminders />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);