import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import {
  ArrowLeft, MessageCircle, Pencil, Trash2, Plus, Banknote,
  CreditCard, CheckCircle2, CalendarClock, Wallet,
} from 'lucide-react';
import { API_URL } from '../lib/api';
import { inr, formatDate, monthLabel, currentMonthKey } from '../lib/format';
import type { Payment, Student } from '../types';

/** Mirrors the backend's anniversary-based dues rule so the UI never disagrees with the API. */
function monthsDueUntilNow(joiningDate: string): number {
  const join = new Date(joiningDate);
  if (Number.isNaN(join.getTime())) return 0;
  const now = new Date();
  const dueDay = Math.max(1, join.getDate() - 1);
  const firstDue = new Date(join.getFullYear(), join.getMonth() + 1, dueDay);
  if (now < firstDue) return 0;
  let months = (now.getFullYear() - firstDue.getFullYear()) * 12 + (now.getMonth() - firstDue.getMonth());
  if (now.getDate() >= dueDay) months += 1;
  return Math.max(months, 0);
}

const MODES = [
  { key: 'Cash', icon: Banknote, active: 'border-emerald-500 bg-emerald-50 text-emerald-700', idle: 'border-ink-200 text-ink-500 hover:border-emerald-300 hover:bg-emerald-50/50' },
  { key: 'Online', icon: CreditCard, active: 'border-sky-500 bg-sky-50 text-sky-700', idle: 'border-ink-200 text-ink-500 hover:border-sky-300 hover:bg-sky-50/50' },
] as const;

export default function StudentDetails() {
  const { id } = useParams();
  const { getToken } = useAuth();

  const [student, setStudent] = useState<Student | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    amount: 0,
    billing_period: currentMonthKey(),
    payment_mode: 'Cash',
    notes: '',
  });

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      const token = await getToken();
      const [studentRes, feesRes] = await Promise.all([
        fetch(`${API_URL}/api/students/${id}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/students/${id}/fees`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (studentRes.ok) {
        setStudent(await studentRes.json());
      } else {
        setLoadError('Student not found.');
      }

      if (feesRes.ok) {
        const data = await feesRes.json();
        setPayments(Array.isArray(data) ? data : data.payments ?? []);
      }
    } catch (err) {
      console.error(err);
      setLoadError('Could not load this student. Check your connection and retry.');
    } finally {
      setLoading(false);
    }
  }, [id, getToken]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const paidPeriods = useMemo(() => new Set(payments.map((p) => p.billing_period)), [payments]);

  const totals = useMemo(() => {
    const cash = payments
      .filter((p) => (p.payment_mode || 'Cash') !== 'Online')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const online = payments
      .filter((p) => p.payment_mode === 'Online')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    return { cash, online, total: cash + online };
  }, [payments]);

  const dueMonths = useMemo(
    () => Math.max(monthsDueUntilNow(student?.joining_date ?? '') - payments.length, 0),
    [student, payments.length],
  );

  const openAdd = () => {
    if (!student) return;
    setEditingId(null);
    setFormError(null);
    setForm({
      amount: Number(student.monthly_fee) || 0,
      billing_period: currentMonthKey(),
      payment_mode: 'Cash',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (payment: Payment) => {
    if (!student) return;
    setEditingId(payment.id);
    setFormError(null);
    setForm({
      amount: Number(student.monthly_fee) || 0,
      billing_period: payment.billing_period || currentMonthKey(),
      payment_mode: payment.payment_mode || 'Cash',
      notes: payment.notes || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const token = await getToken();
      const res = await fetch(
        editingId ? `${API_URL}/api/payments/${editingId}` : `${API_URL}/api/students/${id}/payments`,
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(form),
        },
      );

      if (res.ok) {
        setModalOpen(false);
        fetchData();
      } else {
        const data = await res.json().catch(() => ({}));
        setFormError(data.error || 'Could not save this payment.');
      }
    } catch (err) {
      console.error(err);
      setFormError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (payment: Payment) => {
    if (!window.confirm(`Delete the ${inr(payment.amount)} payment for ${monthLabel(payment.billing_period, { long: true })}?`)) {
      return;
    }
    setDeletingId(payment.id);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/payments/${payment.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchData();
      } else {
        const data = await res.json().catch(() => ({}));
        window.alert(data.error || 'Could not delete this payment.');
      }
    } catch (err) {
      console.error(err);
      window.alert('Something went wrong. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="page space-y-6">
        <div className="skeleton h-9 w-40" />
        <div className="card h-44 w-full" />
        <div className="card h-72 w-full" />
      </div>
    );
  }

  if (loadError || !student) {
    return (
      <div className="page">
        <div className="card empty-state">
          <p className="font-semibold text-ink-800">{loadError ?? 'Student not found.'}</p>
          <Link to="/students" className="btn btn-secondary mt-2">
            <ArrowLeft className="h-4 w-4" /> Back to students
          </Link>
        </div>
      </div>
    );
  }

  const whatsApp = String(student.whatsapp || '').replace(/\D/g, '');

  return (
    <div className="page">
      <Link
        to="/students"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 transition-colors hover:text-ink-900"
      >
        <ArrowLeft className="h-4 w-4" /> All students
      </Link>

      {/* Profile header */}
      <section className="card overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-brand-600 to-brand-400" />
        <div className="px-5 pb-6 sm:px-7">
          <div className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-white font-display text-3xl font-extrabold text-brand-700 ring-4 ring-white">
                {student.name?.charAt(0).toUpperCase()}
              </span>
              <div className="pb-1">
                <h2 className="font-display text-2xl font-extrabold text-ink-900">{student.name}</h2>
                <p className="mt-0.5 text-sm text-ink-500">
                  {student.class_name} · {student.school}
                </p>
                {student.board && (
                  <span className="badge mt-2 border-ink-200 bg-ink-50 text-ink-600">{student.board}</span>
                )}
              </div>
            </div>

            <button onClick={openAdd} className="btn btn-primary">
              <Plus className="h-4 w-4" /> Record fee
            </button>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-ink-100 pt-5 sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Monthly fee</dt>
              <dd className="mt-1 font-display text-xl font-bold text-ink-900 tabular">{inr(student.monthly_fee)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Months paid</dt>
              <dd className="mt-1 font-display text-xl font-bold text-emerald-600 tabular">{payments.length}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Months due</dt>
              <dd className="mt-1 font-display text-xl font-bold text-rose-600 tabular">{dueMonths}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Joined</dt>
              <dd className="mt-1 font-display text-xl font-bold text-ink-900">{formatDate(student.joining_date)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        {/* Payment history */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
            <div>
              <h3 className="text-base font-bold text-ink-900">Payment history</h3>
              <p className="text-sm text-ink-500">One full monthly fee per month.</p>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <Banknote className="h-4 w-4" /> {inr(totals.cash)}
              </span>
              <span className="flex items-center gap-1.5 text-sky-700">
                <CreditCard className="h-4 w-4" /> {inr(totals.online)}
              </span>
            </div>
          </div>

          {payments.length === 0 ? (
            <div className="empty-state">
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-100 text-ink-400">
                <Wallet className="h-6 w-6" />
              </span>
              <div>
                <p className="font-semibold text-ink-800">No payments recorded</p>
                <p className="mt-1 text-sm text-ink-500">Record the first monthly fee to get started.</p>
              </div>
              <button onClick={openAdd} className="btn btn-primary mt-1">
                <Plus className="h-4 w-4" /> Record fee
              </button>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full">
                  <thead className="table-head">
                    <tr>
                      <th>Period</th>
                      <th>Paid on</th>
                      <th>Mode</th>
                      <th className="text-right">Amount</th>
                      <th className="pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => {
                      const isOnline = p.payment_mode === 'Online';
                      return (
                        <tr key={p.id} className="table-row">
                          <td className="font-semibold text-ink-900">{monthLabel(p.billing_period, { long: true })}</td>
                          <td className="text-ink-500">{formatDate(p.payment_date)}</td>
                          <td>
                            <span
                              className={`badge ${
                                isOnline
                                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {isOnline ? <CreditCard className="h-3 w-3" /> : <Banknote className="h-3 w-3" />}
                              {isOnline ? 'Online' : 'Cash'}
                            </span>
                            {p.notes && <p className="mt-1 text-xs text-ink-400">{p.notes}</p>}
                          </td>
                          <td className="text-right font-semibold text-ink-900 tabular">{inr(p.amount)}</td>
                          <td className="pr-5">
                            <div className="flex justify-end gap-1">
                              <button
                                onClick={() => openEdit(p)}
                                className="btn-icon"
                                aria-label={`Edit ${p.billing_period} payment`}
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleDelete(p)}
                                disabled={deletingId === p.id}
                                className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                                aria-label={`Delete ${p.billing_period} payment`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-ink-100 sm:hidden">
                {payments.map((p) => {
                  const isOnline = p.payment_mode === 'Online';
                  return (
                    <li key={p.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-ink-900">{monthLabel(p.billing_period, { long: true })}</p>
                          <p className="text-xs text-ink-500">Paid on {formatDate(p.payment_date)}</p>
                        </div>
                        <span
                          className={`badge shrink-0 ${
                            isOnline
                              ? 'border-sky-200 bg-sky-50 text-sky-700'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {isOnline ? 'Online' : 'Cash'}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="font-display text-lg font-bold text-ink-900 tabular">{inr(p.amount)}</span>
                        <span className="flex gap-1">
                          <button onClick={() => openEdit(p)} className="btn-icon" aria-label="Edit payment">
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(p)}
                            disabled={deletingId === p.id}
                            className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Delete payment"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        {/* Sidebar */}
        <aside className="space-y-6">
          {dueMonths > 0 ? (
            <div className="card border-rose-200 bg-rose-50/60 p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-600">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-bold text-rose-900">
                    {dueMonths} month{dueMonths === 1 ? '' : 's'} due
                  </p>
                  <p className="mt-0.5 text-sm text-rose-700">
                    {inr(dueMonths * Number(student.monthly_fee))} outstanding.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="card border-emerald-200 bg-emerald-50/60 p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-bold text-emerald-900">Fully paid</p>
                  <p className="mt-0.5 text-sm text-emerald-700">All dues are cleared for this student.</p>
                </div>
              </div>
            </div>
          )}

          {whatsApp && (
            <a
              href={`https://wa.me/${whatsApp}`}
              target="_blank"
              rel="noreferrer noopener"
              className="card card-hover flex items-center gap-3 p-5"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <MessageCircle className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-ink-900">Message on WhatsApp</span>
                <span className="block truncate text-sm text-ink-500">+{whatsApp}</span>
              </span>
            </a>
          )}
        </aside>
      </div>

      {/* Payment modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink-900">
                  {editingId ? 'Edit payment' : 'Record payment'}
                </h2>
                <p className="text-xs text-ink-500">{student.name}</p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="btn-icon -mr-2"
                aria-label="Close"
              >
                <span className="sr-only">Close</span>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
              {formError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="payment-amount" className="label">Amount</label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink-400">
                    ₹
                  </span>
                  <input
                    id="payment-amount"
                    readOnly
                    value={form.amount}
                    className="input pl-8 font-semibold text-ink-500"
                  />
                </div>
                <p className="mt-1.5 text-xs text-ink-400">Fixed to the full monthly fee.</p>
              </div>

              <div>
                <label htmlFor="payment-period" className="label">Billing period</label>
                <input
                  id="payment-period"
                  type="month"
                  required
                  value={form.billing_period}
                  onChange={(e) => setForm({ ...form, billing_period: e.target.value })}
                  className="input"
                />
                {paidPeriods.has(form.billing_period) && !editingId && (
                  <p className="mt-1.5 text-xs font-medium text-amber-600">
                    A payment already exists for this month. Editing it keeps the count correct.
                  </p>
                )}
              </div>

              <fieldset>
                <legend className="label">Payment mode</legend>
                <div className="grid grid-cols-2 gap-2">
                  {MODES.map((mode) => (
                    <button
                      key={mode.key}
                      type="button"
                      onClick={() => setForm({ ...form, payment_mode: mode.key })}
                      aria-pressed={form.payment_mode === mode.key}
                      className={`flex items-center justify-center gap-2 rounded-xl border-2 py-3 text-sm font-semibold transition-all ${
                        form.payment_mode === mode.key ? mode.active : mode.idle
                      }`}
                    >
                      <mode.icon className="h-4 w-4" />
                      {mode.key}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div>
                <label htmlFor="payment-notes" className="label">Notes (optional)</label>
                <textarea
                  id="payment-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="e.g. paid via UPI, received in cash..."
                  className="input resize-none"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalOpen(false)} className="btn btn-secondary flex-1">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn btn-primary flex-1">
                  {submitting ? 'Saving...' : editingId ? 'Update' : 'Save payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}