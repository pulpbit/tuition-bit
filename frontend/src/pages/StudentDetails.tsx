import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import {
  ArrowLeft, MessageCircle, Pencil, Plus, Banknote, CreditCard, CheckCircle2,
  CalendarClock, Wallet, BellRing, Loader2, AlertTriangle, X, Users,
  CalendarDays, Trash2, RotateCcw, LogOut, ChevronRight, GraduationCap,
} from 'lucide-react';
import { API_URL } from '../lib/api';
import {
  inr,
  formatDate,
  monthLabel,
  cycleLabel,
  parseISODate,
  indianMobileDigits,
  formatWhatsApp,
  whatsAppLinkNumber,
} from '../lib/format';
import { redirectWhatsAppMessage } from '../lib/whatsapp';
import { isPlanLimitError } from '../lib/plan';
import PlanLimitDialog from '../components/PlanLimitDialog';
import type { LedgerCycle, Payment, PlanInfo, Reminder, Student } from '../types';

const MODES = [
  { key: 'Cash', icon: Banknote, active: 'border-emerald-500 bg-emerald-50 text-emerald-700', idle: 'border-ink-200 text-ink-500 hover:border-emerald-300 hover:bg-emerald-50/50' },
  { key: 'Online', icon: CreditCard, active: 'border-sky-500 bg-sky-50 text-sky-700', idle: 'border-ink-200 text-ink-500 hover:border-sky-300 hover:bg-sky-50/50' },
] as const;

const MEMBER_TONE: Record<string, string> = {
  active: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  on_leave: 'border-amber-200 bg-amber-50 text-amber-700',
  left: 'border-ink-200 bg-ink-100 text-ink-600',
  graduated: 'border-sky-200 bg-sky-50 text-sky-700',
};

const REMINDER_TONE: Record<string, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  sent: 'border-sky-200 bg-sky-50 text-sky-700',
  cleared: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  dismissed: 'border-ink-200 bg-ink-100 text-ink-600',
};

type LifecycleAction = 'leave' | 'left' | 'resume' | 'billing-start';

export default function StudentDetails() {
  const { id } = useParams();
  const { getToken } = useAuth();

  const [student, setStudent] = useState<Student | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [form, setForm] = useState({
    payment_mode: 'Cash',
    notes: '',
  });
  const [selectedCycles, setSelectedCycles] = useState<string[]>([]);

  const [lifecycle, setLifecycle] = useState<LifecycleAction | null>(null);
  const [lifecycleForm, setLifecycleForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    expected_return_date: '',
    monthly_fee: 0,
  });
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [planBlock, setPlanBlock] = useState<{ plan: PlanInfo; adding: number } | null>(null);
  const [reminderBusy, setReminderBusy] = useState(false);

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      const token = await getToken();
      const [feesRes, remindersRes] = await Promise.all([
        fetch(`${API_URL}/api/students/${id}/fees`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/students/${id}/reminders`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (feesRes.ok) {
        const data = await feesRes.json();
        setPayments(Array.isArray(data) ? data : data.payments ?? []);
        if (data.student) setStudent(data.student);
      } else {
        setLoadError(feesRes.status === 404 ? 'Student not found.' : 'Could not load this student’s billing details.');
      }

      if (remindersRes.ok) {
        const data = await remindersRes.json();
        setReminders(Array.isArray(data) ? data : []);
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

  const ledger = student?.ledger;
  const unappliedIds = useMemo(
    () => new Set((ledger?.unappliedPayments ?? []).map((payment) => payment.id)),
    [ledger],
  );

  const cycleOptions = useMemo(() => {
    const map = new Map<string, LedgerCycle>();
    // Include all unpaid cycles that have started (including current cycle)
    for (const cycle of ledger?.unpaid ?? []) {
      const start = parseISODate(cycle.periodStart)
      if (start !== null && start <= new Date()) {
        map.set(cycle.key, cycle)
      }
    }
    if (editingId) {
      const payment = payments.find((item) => item.id === editingId)
      const key = payment?.cycle_key || ''
      const cycle = ledger?.cycles.find((item) => item.key === key)
      if (key && cycle) map.set(key, cycle)
    }
    return [...map.values()].sort((a, b) => a.periodStart.localeCompare(b.periodStart))
  }, [ledger, editingId, payments])

  const paymentTotal = useMemo(
    () => selectedCycles.reduce((sum, key) => {
      const cycle = cycleOptions.find((item) => item.key === key);
      return sum + Number(cycle?.fee || 0);
    }, 0),
    [selectedCycles, cycleOptions],
  );

  const totals = useMemo(() => {
    const active = payments.filter((payment) => !payment.voided_at);
    const cash = active
      .filter((payment) => (payment.payment_mode || 'Cash') !== 'Online')
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const online = active
      .filter((payment) => payment.payment_mode === 'Online')
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    return { cash, online, total: cash + online };
  }, [payments]);

  const openAdd = () => {
    if (!student || cycleOptions.length === 0) {
      setActionError('There is no unpaid cycle to record right now.');
      return;
    }
    const oldest = cycleOptions[0];
    setEditingId(null);
    setFormError(null);
    setSelectedCycles([oldest.key]);
    setForm({
      payment_mode: 'Cash',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (payment: Payment) => {
    if (!student) return;
    const key = payment.cycle_key || '';
    const cycle = ledger?.cycles.find((item) => item.key === key);
    if (!key || !cycle) {
      setActionError(
        'This payment is older history and is not attached to a billing cycle, so it cannot be edited.',
      );
      return;
    }
    setEditingId(payment.id);
    setFormError(null);
    setSelectedCycles([key]);
    setForm({
      payment_mode: payment.payment_mode || 'Cash',
      notes: payment.notes || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectedCycles.length === 0) {
      setFormError('Choose at least one cycle.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setActionError(null);
    try {
      const token = await getToken();
      const res = await fetch(
        editingId ? `${API_URL}/api/payments/${editingId}` : `${API_URL}/api/students/${id}/payments`,
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ...form, cycle_keys: selectedCycles, cycle_key: selectedCycles[0] }),
        },
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save this payment.');

      setModalOpen(false);
      setNotice(data.message || 'Payment saved.');
      setActionError(data.warning || null);
      await fetchData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePayment = async (payment: Payment) => {
    const cycle = ledger?.cycles.find((item) => item.key === payment.cycle_key);
    const label = cycle
      ? cycleLabel(cycle.periodStart, cycle.periodEnd)
      : `${inr(payment.amount)} payment`;
    if (
      !window.confirm(
        `Permanently delete the ${inr(payment.amount)} payment for ${label}?\n\nThis removes the payment and its history. The cycle becomes due again. This cannot be undone.`,
      )
    ) {
      return;
    }
    setDeletingPaymentId(payment.id);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/payments/${payment.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete this payment.');
      setNotice(data.message || 'Payment permanently deleted.');
      await fetchData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setDeletingPaymentId(null);
    }
  };

  const sendReminder = async () => {
    const whatsappWindow = window.open('about:blank', '_blank');
    setReminderBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students/${id}/reminders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create a reminder.');
      const opened = redirectWhatsAppMessage(whatsappWindow, data.whatsapp || '', data.message || '');
      setNotice(
        !data.whatsapp
          ? `Reminder R${data.reminder_number} created, but no WhatsApp number is saved for this family.`
          : opened
            ? `Reminder R${data.reminder_number} opened in WhatsApp. Review and send it there.`
            : 'Reminder created, but the WhatsApp window was blocked. Allow popups and try again.',
      );
      await fetchData();
    } catch (err) {
      whatsappWindow?.close();
      setActionError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setReminderBusy(false);
    }
  };

  const openLifecycle = (action: LifecycleAction) => {
    setLifecycleForm({
      date: new Date().toISOString().slice(0, 10),
      expected_return_date: '',
      monthly_fee: Number(ledger?.monthlyFee || student?.monthly_fee || 0),
    });
    setLifecycle(action);
    setActionError(null);
  };

  const submitLifecycle = async () => {
    if (!lifecycle) return;
    setLifecycleBusy(true);
    setActionError(null);
    try {
      const token = await getToken();
      if (lifecycle === 'billing-start') {
        const res = await fetch(`${API_URL}/api/students/${id}/billing-start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ start_date: lifecycleForm.date, monthly_fee: lifecycleForm.monthly_fee }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not set the billing start.');
        setNotice(data.message || 'Billing start set.');
        setLifecycle(null);
        await fetchData();
        return;
      }
      const path = lifecycle === 'leave' ? 'leave' : lifecycle === 'left' ? 'left' : 'resume';
      const body = lifecycle === 'resume'
        ? { start_date: lifecycleForm.date, monthly_fee: lifecycleForm.monthly_fee }
        : { effective_date: lifecycleForm.date, expected_return_date: lifecycleForm.expected_return_date || null };

      const res = await fetch(`${API_URL}/api/students/${id}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isPlanLimitError(data)) {
          setPlanBlock({ plan: data.plan, adding: Number(data.adding || 1) });
        }
        throw new Error(data.error || 'Could not update this account.');
      }
      setNotice(data.message || 'Account updated.');
      setLifecycle(null);
      await fetchData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLifecycleBusy(false);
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

  const whatsApp = indianMobileDigits(String(student.whatsapp || ''));
  const whatsAppDisplay = formatWhatsApp(String(student.whatsapp || ''));
  const whatsAppNumber = whatsAppLinkNumber(String(student.whatsapp || ''));
  const active = student.accountStatus === 'active';
  const accountLabel = (student.accountStatus || 'active').replace('_', ' ');
  const activeMembers = (student.members || []).filter((member) => member.status === 'active');

  return (
    <div className="page">
      <Link
        to="/students"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 transition-colors hover:text-ink-900"
      >
        <ArrowLeft className="h-4 w-4" /> All students
      </Link>

      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <span className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</span>
          <button onClick={() => setNotice(null)} className="rounded p-0.5 hover:bg-emerald-100" aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <span className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{actionError}</span>
          <button onClick={() => setActionError(null)} className="rounded p-0.5 hover:bg-rose-100" aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {student.reviewStatus === 'needs_review' && (
        <Link
          to="/setup/review"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900 transition-colors hover:bg-amber-100/70"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">This account needs a history review</span>
            <span className="mt-0.5 block text-sm text-amber-800/80">
              Payments or reminders exist before the joining date. Confirm the real start or mark a leave.
            </span>
          </span>
          <ChevronRight className="mt-1 h-4 w-4 shrink-0" />
        </Link>
      )}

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
                <p className="mt-1.5 text-sm leading-5 text-ink-500">
                  {student.class_name}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className={`badge ${active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : student.accountStatus === 'on_leave' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-ink-200 bg-ink-100 text-ink-600'}`}>
                    {accountLabel}
                  </span>
                  {activeMembers.length > 1 && (
                    <span className="badge border-brand-200 bg-brand-50 text-brand-700">
                      <Users className="h-3 w-3" /> {activeMembers.length} children
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={openAdd} disabled={cycleOptions.length === 0} className="btn btn-primary" title={cycleOptions.length === 0 ? 'No started, unpaid cycle to record yet' : 'Record a cycle payment'}>
                <Plus className="h-4 w-4" /> Record fee
              </button>
              <button onClick={() => openLifecycle('billing-start')} className="btn btn-secondary">
                <CalendarDays className="h-4 w-4" /> Billing start
              </button>
              {active ? (
                <>
                  <button onClick={() => openLifecycle('leave')} className="btn btn-secondary">
                    <CalendarClock className="h-4 w-4" /> On leave
                  </button>
                  <button onClick={() => openLifecycle('left')} className="btn btn-secondary">
                    <LogOut className="h-4 w-4" /> Mark left
                  </button>
                </>
              ) : (
                <button onClick={() => openLifecycle('resume')} className="btn btn-secondary">
                  <RotateCcw className="h-4 w-4" /> Resume
                </button>
              )}
            </div>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-ink-100 pt-5 sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Monthly fee</dt>
              <dd className="mt-1 font-display text-xl font-bold text-ink-900 tabular">
                {inr(ledger?.monthlyFee || student.monthly_fee)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Months paid</dt>
              <dd className="mt-1 font-display text-xl font-bold text-emerald-600 tabular">{ledger?.paidMonths ?? 0}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Months due</dt>
              <dd className="mt-1 font-display text-xl font-bold text-rose-600 tabular">{ledger?.dueMonths ?? 0}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Joined</dt>
              <dd className="mt-1 font-display text-xl font-bold text-ink-900">{formatDate(student.joining_date)}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_21rem]">
        <div className="space-y-6">
          {/* Members */}
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-ink-900">Children on this account</h3>
                <p className="text-sm text-ink-500">Promotion, leave and graduation are tracked per child.</p>
              </div>
              <Link to="/promotions" className="btn btn-secondary !px-3 !py-1.5 !text-xs">
                <GraduationCap className="h-4 w-4" /> Promote
              </Link>
            </div>
            <ul className="divide-y divide-ink-100">
              {(student.members || []).map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-900">{member.name}</p>
                    <p className="text-xs text-ink-500">
                      {[member.class_name, member.school, member.board].filter(Boolean).join(' · ')}
                      {member.left_on ? ` · left ${formatDate(member.left_on)}` : ''}
                    </p>
                  </div>
                  <span className={`badge ${MEMBER_TONE[member.status] || MEMBER_TONE.active}`}>
                    {member.status.replace('_', ' ')}
                  </span>
                </li>
              ))}
              {(student.members || []).length === 0 && (
                <li className="px-5 py-6 text-sm text-ink-500">No children have been split out for this account yet.</li>
              )}
            </ul>
          </section>

          {/* Payment history */}
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-ink-900">Payment history</h3>
                <p className="text-sm text-ink-500">One full monthly fee per billable month. Deleted payments are permanently removed.</p>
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
                <button onClick={openAdd} disabled={cycleOptions.length === 0} className="btn btn-primary mt-1">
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
                      {payments.map((payment) => {
                        const isOnline = payment.payment_mode === 'Online';
                        const period = payment.billing_month || payment.billing_period;
                        const isUnapplied = unappliedIds.has(payment.id);
                        return (
                          <tr key={payment.id} className={`table-row ${payment.voided_at ? 'opacity-60' : ''}`}>
                            <td className="font-semibold text-ink-900">
                              {monthLabel(period, { long: true })}
                              {payment.voided_at && (
                                <span className="ml-2 badge border-rose-200 bg-rose-50 text-rose-600">Voided</span>
                              )}
                              {isUnapplied && !payment.voided_at && (
                                <span className="ml-2 badge border-amber-200 bg-amber-50 text-amber-700">Unapplied</span>
                              )}
                            </td>
                            <td className="text-ink-500">{formatDate(payment.payment_date)}</td>
                            <td>
                              <span className={`badge ${isOnline ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                                {isOnline ? <CreditCard className="h-3 w-3" /> : <Banknote className="h-3 w-3" />}
                                {isOnline ? 'Online' : 'Cash'}
                              </span>
                              {payment.notes && <p className="mt-1 text-xs text-ink-400">{payment.notes}</p>}
                            </td>
                            <td className="text-right font-semibold text-ink-900 tabular">{inr(payment.amount)}</td>
                            <td className="pr-5">
                              <div className="flex justify-end gap-1">
                                {!payment.voided_at && !isUnapplied && (
                                  <button onClick={() => openEdit(payment)} className="btn-icon" aria-label={`Edit ${period} payment`}>
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                )}
                                <button
                                  onClick={() => handleDeletePayment(payment)}
                                  disabled={deletingPaymentId === payment.id}
                                  className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                                  aria-label={`Permanently delete ${period} payment`}
                                  title="Permanently delete payment"
                                >
                                  {deletingPaymentId === payment.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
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
                  {payments.map((payment) => {
                    const isOnline = payment.payment_mode === 'Online';
                    const period = payment.billing_month || payment.billing_period;
                    const isUnapplied = unappliedIds.has(payment.id);
                    return (
                      <li key={payment.id} className={`p-4 ${payment.voided_at ? 'opacity-60' : ''}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-ink-900">
                              {monthLabel(period, { long: true })}
                              {payment.voided_at && (
                                <span className="ml-2 badge border-rose-200 bg-rose-50 text-rose-600">Voided</span>
                              )}
                              {isUnapplied && !payment.voided_at && (
                                <span className="ml-2 badge border-amber-200 bg-amber-50 text-amber-700">Unapplied</span>
                              )}
                            </p>
                            <p className="text-xs text-ink-500">Paid on {formatDate(payment.payment_date)}</p>
                          </div>
                          <span className={`badge shrink-0 ${isOnline ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                            {isOnline ? 'Online' : 'Cash'}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center justify-between">
                          <span className="font-display text-lg font-bold text-ink-900 tabular">{inr(payment.amount)}</span>
                          <span className="flex gap-1">
                            {!payment.voided_at && !isUnapplied && (
                              <button onClick={() => openEdit(payment)} className="btn-icon" aria-label="Edit payment">
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              onClick={() => handleDeletePayment(payment)}
                              disabled={deletingPaymentId === payment.id}
                              className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                              aria-label="Permanently delete payment"
                              title="Permanently delete payment"
                            >
                              {deletingPaymentId === payment.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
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

          {/* Billing timeline */}
          <section className="card overflow-hidden">
            <div className="border-b border-ink-100 px-5 py-4">
              <h3 className="text-base font-bold text-ink-900">Billing timeline</h3>
              <p className="text-sm text-ink-500">Each billing cycle runs from the joining date through the day before the next cycle.</p>
            </div>
            <ul className="divide-y divide-ink-100">
              {(ledger?.cycles || []).map((cycle) => (
                <li key={cycle.key} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                      <CalendarDays className="h-4 w-4 text-ink-400" />
                      {cycleLabel(cycle.periodStart, cycle.periodEnd)}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {inr(cycle.fee)}/month
                      {cycle.previous ? ' · previous billing period' : ''}
                    </p>
                  </div>
                  <span className={`badge ${
                    cycle.paid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : cycle.due
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : cycle.current
                          ? 'border-amber-200 bg-amber-50 text-amber-700'
                          : 'border-ink-200 bg-ink-50 text-ink-600'
                  }`}>
                    {cycle.paid ? 'Paid' : cycle.due ? 'Due' : cycle.current ? 'Current' : 'Upcoming'}
                  </span>
                </li>
              ))}
              {(!ledger || ledger.cycles.length === 0) && (
                <li className="px-5 py-4 text-sm text-ink-500">No billing cycles have started yet.</li>
              )}
            </ul>
          </section>

          {/* Reminder history */}
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-ink-900">Reminder history</h3>
                <p className="text-sm text-ink-500">Every reminder counts up: R1, R2, R3...</p>
              </div>
              <button onClick={sendReminder} disabled={reminderBusy || (ledger?.totalDue ?? 0) <= 0} className="btn btn-secondary !px-3 !py-1.5 !text-xs">
                {reminderBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                Send reminder
              </button>
            </div>
            {reminders.length === 0 ? (
              <div className="px-5 py-6 text-sm text-ink-500">No reminders sent for this account yet.</div>
            ) : (
              <ul className="divide-y divide-ink-100">
                {reminders.slice(0, 12).map((reminder) => (
                  <li key={reminder.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <div>
                      <p className="text-sm font-semibold text-ink-900">
                        R{reminder.reminder_number}
                        {reminder.billing_month ? ` · ${monthLabel(reminder.billing_month, { long: true })}` : ''}
                      </p>
                      <p className="text-xs text-ink-500">{formatDate(reminder.created_at)}</p>
                    </div>
                    <span className={`badge ${REMINDER_TONE[reminder.status] || REMINDER_TONE.dismissed}`}>
                      {reminder.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Sidebar */}
        <aside className="space-y-6">
          {ledger && ledger.totalDue > 0 ? (
            <div className="card border-rose-200 bg-rose-50/60 p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-600">
                  <CalendarClock className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold text-rose-900">{inr(ledger.totalDue)} outstanding</p>
                  <p className="mt-0.5 text-sm text-rose-700">{ledger.dueMonths} month{ledger.dueMonths === 1 ? '' : 's'} due</p>
                  {ledger.previousDue > 0 && (
                    <p className="mt-1 text-xs font-semibold text-amber-700">
                      {inr(ledger.previousDue)} is from a previous cycle
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {ledger.dueCycles.map((cycle) => (
                      <span key={cycle.key} className="badge border-rose-200 bg-white text-rose-700">
                        {cycleLabel(cycle.periodStart, cycle.periodEnd)}
                      </span>
                    ))}
                  </div>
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
                  <p className="font-bold text-emerald-900">
                    {ledger?.currentCycle && !ledger.currentCycle.paid ? 'No fees due yet' : 'Fully paid'}
                  </p>
                  <p className="mt-0.5 text-sm text-emerald-700">
                    {ledger?.currentCycle && !ledger.currentCycle.paid
                      ? 'The current billing cycle is in progress.'
                      : 'All dues are cleared for this account.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="card p-5">
            <p className="text-sm font-bold text-ink-900">Reminder counter</p>
            <p className="mt-1 text-sm text-ink-500">
              {student.reminder_count
                ? `${student.reminder_count} reminder${student.reminder_count === 1 ? '' : 's'} sent in this cycle.`
                : 'No reminders sent in this cycle.'}
            </p>
            <p className="mt-2 text-xs text-ink-400">
              The counter resets to R1 automatically when every due is paid.
            </p>
            <button onClick={sendReminder} disabled={reminderBusy || (ledger?.totalDue ?? 0) <= 0} className="btn btn-secondary mt-3 w-full">
              {reminderBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
              Send another reminder
            </button>
          </div>

          {whatsApp && (
            <a
              href={`https://wa.me/${whatsAppNumber}`}
              target="_blank"
              rel="noreferrer noopener"
              className="card card-hover flex items-center gap-3 p-5"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <MessageCircle className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-ink-900">Message on WhatsApp</span>
                <span className="block truncate text-sm text-ink-500">{whatsAppDisplay}</span>
              </span>
            </a>
          )}

          {ledger && ledger.unappliedPayments.length > 0 && (
            <div className="card border-amber-200 bg-amber-50/60 p-5">
              <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
                <AlertTriangle className="h-4 w-4" /> Unapplied payments
              </p>
              <p className="mt-1 text-xs text-amber-800">
                {ledger.unappliedPayments.length} payment(s) could not be matched to a billing cycle. They are kept safe and are not counted as dues or credit.
              </p>
              <ul className="mt-2 space-y-1 text-xs text-amber-900">
                {ledger.unappliedPayments.map((payment) => (
                  <li key={payment.id}>
                    {inr(payment.amount)} · paid {formatDate(payment.payment_date)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* Payment modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(e) => e.target === e.currentTarget && setModalOpen(false)}
        >
          <div className="animate-rise flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-ink-100 px-6 py-5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink-900">
                  {editingId ? 'Edit payment' : 'Record payment'}
                </h2>
                <p className="text-xs text-ink-500">{student.name}</p>
              </div>
              <button onClick={() => setModalOpen(false)} className="btn-icon -mr-2" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">
              {formError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <span className="label">Billing cycles</span>
                <div className="space-y-2">
                  {cycleOptions.map((cycle) => {
                    const checked = selectedCycles.includes(cycle.key);
                    return (
                      <label
                        key={cycle.key}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-3 text-sm transition-all ${
                          checked ? 'border-brand-500 bg-brand-50' : 'border-ink-200 hover:border-ink-300'
                        } ${editingId ? 'pointer-events-none opacity-70' : ''}`}
                      >
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...selectedCycles, cycle.key]
                                : selectedCycles.filter((key) => key !== cycle.key);
                              setSelectedCycles(next);
                            }}
                            className="h-4 w-4 rounded border-ink-300 text-brand-600"
                          />
                          <span>
                            <span className="block font-semibold text-ink-900">
                              {cycleLabel(cycle.periodStart, cycle.periodEnd)}
                            </span>
                            <span className="text-xs text-ink-500">
                              {cycle.due ? 'Due' : cycle.current ? 'Current cycle' : 'Started'}
                              {cycle.previous ? ' · previous' : ''}
                            </span>
                          </span>
                        </span>
                        <span className="font-semibold text-ink-700 tabular">{inr(cycle.fee)}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-ink-400">
                  Each cycle is recorded as its own payment. Only started cycles are listed; future cycles cannot be paid in advance.
                </p>
              </div>

              <div>
                <span className="label">Amount</span>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink-400">₹</span>
                  <input
                    readOnly
                    value={paymentTotal}
                    aria-label="Payment total"
                    className="input pl-8 font-semibold text-ink-500"
                  />
                </div>
                <p className="mt-1.5 text-xs text-ink-400">
                  {selectedCycles.length > 1
                    ? `${selectedCycles.length} cycles × ${inr(ledger?.monthlyFee || student.monthly_fee)} monthly fee.`
                    : 'Fixed to the full fee of the selected cycle.'}
                </p>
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
                  onChange={(event) => setForm({ ...form, notes: event.target.value })}
                  placeholder="e.g. paid via UPI, received in cash..."
                  className="input resize-none"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setModalOpen(false)} className="btn btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary flex-1">
                  {submitting ? 'Saving...' : editingId ? 'Update' : 'Save payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lifecycle modal */}
      {lifecycle && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(event) => event.target === event.currentTarget && setLifecycle(null)}
        >
          <div className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink-900">
                  {lifecycle === 'billing-start'
                    ? 'Set billing start'
                    : lifecycle === 'leave'
                      ? 'Mark on leave'
                      : lifecycle === 'left'
                        ? 'Mark as left'
                        : 'Resume account'}
                </h2>
                <p className="text-xs text-ink-500">
                  {lifecycle === 'billing-start'
                    ? 'Cycles run every month from this day, e.g. 24 Nov – 23 Dec, 24 Dec – 23 Jan.'
                    : lifecycle === 'resume'
                      ? 'A new billing block starts from this date.'
                      : 'No new dues are created after this date. Previous dues stay tracked.'}
                </p>
              </div>
              <button onClick={() => setLifecycle(null)} className="btn-icon -mr-2" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <label htmlFor="lifecycle-date" className="label">
                  {lifecycle === 'billing-start'
                    ? 'Billing start date'
                    : lifecycle === 'resume'
                      ? 'Resume date'
                      : lifecycle === 'leave'
                        ? 'Leave from'
                        : 'Left on'}
                </label>
                <input
                  id="lifecycle-date"
                  type="date"
                  value={lifecycleForm.date}
                  onChange={(event) => setLifecycleForm({ ...lifecycleForm, date: event.target.value })}
                  className="input"
                />
              </div>

              {lifecycle === 'leave' && (
                <div>
                  <label htmlFor="return-date" className="label">Expected return (optional)</label>
                  <input
                    id="return-date"
                    type="date"
                    value={lifecycleForm.expected_return_date}
                    onChange={(event) => setLifecycleForm({ ...lifecycleForm, expected_return_date: event.target.value })}
                    className="input"
                  />
                </div>
              )}

              {(lifecycle === 'resume' || lifecycle === 'billing-start') && (
                <div>
                  <label htmlFor="resume-fee" className="label">Monthly fee</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink-400">₹</span>
                    <input
                      id="resume-fee"
                      type="number"
                      min="1"
                      value={lifecycleForm.monthly_fee}
                      onChange={(event) => setLifecycleForm({ ...lifecycleForm, monthly_fee: Number(event.target.value) })}
                      className="input pl-8"
                    />
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-ink-50 px-4 py-3 text-xs text-ink-500">
                {lifecycle === 'resume'
                  ? 'Previous unpaid months remain collectible. Leave months are never billed.'
                  : 'A month that has already started is billed in full. This keeps old dues accurate.'}
              </div>

              <div className="flex gap-3">
                <button type="button" onClick={() => setLifecycle(null)} className="btn btn-secondary flex-1">Cancel</button>
                <button onClick={submitLifecycle} disabled={lifecycleBusy} className="btn btn-primary flex-1">
                  {lifecycleBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {lifecycleBusy ? 'Saving...' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <PlanLimitDialog
        open={planBlock !== null}
        onClose={() => setPlanBlock(null)}
        plan={planBlock?.plan ?? null}
        adding={planBlock?.adding ?? 1}
      />
    </div>
  );
}
