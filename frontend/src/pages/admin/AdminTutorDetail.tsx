import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Building2, CalendarDays, CheckCircle2, Clock, Mail, MessageSquare,
  ShieldAlert, UserRound, Users, Wallet, Sparkles, Loader2, History,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { API_URL } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import type { AdminTutorDetail as AdminTutorDetailData, PlanKey } from '../../types';

const ACCOUNT_TONE: Record<string, string> = {
  active: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  on_leave: 'border-amber-200 bg-amber-50 text-amber-700',
  left: 'border-ink-200 bg-ink-50 text-ink-500',
};

const LEDGER_TONE: Record<string, string> = {
  PAID: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  PENDING: 'border-amber-200 bg-amber-50 text-amber-700',
  OVERDUE: 'border-rose-200 bg-rose-50 text-rose-700',
};

const Stat = ({ label, value, icon: Icon }: { label: string; value: string; icon: LucideIcon }) => (
  <div className="card p-4">
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">{label}</p>
      <Icon className="h-4 w-4 text-ink-400" />
    </div>
    <p className="mt-2 font-display text-xl font-extrabold text-ink-900 tabular">{value}</p>
  </div>
);

export default function AdminTutorDetail() {
  const { id = '' } = useParams();
  const { getToken } = useAuth();
  const [detail, setDetail] = useState<AdminTutorDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [planKey, setPlanKey] = useState<PlanKey>('starter');
  const [planDays, setPlanDays] = useState(30);
  const [planLimit, setPlanLimit] = useState(0);
  const [planNote, setPlanNote] = useState('');
  const [planExtend, setPlanExtend] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [planMessage, setPlanMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/api/admin/tutors/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 404) throw new Error('This workspace does not exist.');
      if (!response.ok) throw new Error('Could not load this workspace.');
      const data: AdminTutorDetailData = await response.json();
      setDetail(data);
      if (data.plan) {
        setPlanKey((data.plan.status === 'active' ? data.plan.plan : 'starter') as PlanKey);
        setPlanLimit(data.plan.limit);
        setPlanNote(data.plan.note ?? '');
        setPlanExtend(data.plan.status === 'active');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [getToken, id]);

  const savePlan = async (plan: PlanKey) => {
    setPlanBusy(true);
    setPlanMessage(null);
    try {
      const token = await getToken();
      const response = await fetch(`${API_URL}/api/admin/tutors/${encodeURIComponent(id)}/plan`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          plan,
          days: planDays,
          student_limit: plan === 'custom' ? planLimit : undefined,
          note: planNote,
          extend: planExtend,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not update the plan.');
      setPlanMessage({ tone: 'ok', text: data.message || 'Plan updated.' });
      await load();
    } catch (err) {
      setPlanMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not update the plan.' });
    } finally {
      setPlanBusy(false);
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="page space-y-4">
        <div className="card h-28" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="card h-24" />)}
        </div>
        <div className="card h-64" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="page">
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">Workspace unavailable</p>
            <p className="mt-1 text-sm text-ink-500">{error || 'Please try again.'}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={load} className="btn btn-secondary">Retry</button>
            <Link to="/admin/tutors" className="btn btn-primary">All teachers</Link>
          </div>
        </div>
      </div>
    );
  }

  const { tutor, members, students, payments, feedback } = detail;
  const typeLabel = tutor.type === 'org' ? 'Organization workspace' : tutor.type === 'unknown' ? 'Unlinked workspace' : 'Tutor workspace';

  return (
    <div className="page">
      <Link to="/admin/tutors" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-800">
        <ArrowLeft className="h-4 w-4" /> All teachers
      </Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-xl font-extrabold text-white shadow-lg shadow-brand-600/20">
            {tutor.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-extrabold text-ink-900">{tutor.name}</h2>
              <span className="badge border-brand-200 bg-brand-50 text-brand-700">
                {tutor.type === 'org' ? <Building2 className="h-3 w-3" /> : <UserRound className="h-3 w-3" />}
                {typeLabel}
              </span>
              {detail.plan && (
                <span className={`badge ${
                  detail.plan.status === 'active'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : detail.plan.status === 'expired'
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : 'border-ink-200 bg-ink-50 text-ink-600'
                }`}>
                  {detail.plan.label} · {detail.plan.used}/{detail.plan.limit} students
                </span>
              )}
              {tutor.hasData && (
                <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> Has data
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-500">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" /> {tutor.email || 'No email on file'}
              </span>
              {tutor.createdAt && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5" /> Joined {formatDate(tutor.createdAt)}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> Last seen {tutor.lastActivityAt ? formatDate(tutor.lastActivityAt) : 'never'}
              </span>
            </div>
            <p className="mt-2 font-mono text-[11px] break-all text-ink-400">{tutor.id}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Students (children)" value={String(tutor.counts.children ?? tutor.counts.students)} icon={Users} />
        <Stat label="Family accounts" value={String(tutor.counts.students)} icon={Building2} />
        <Stat label="Collected (all time)" value={inr(tutor.counts.collected)} icon={Wallet} />
        <Stat label="Outstanding dues" value={inr(tutor.counts.outstanding ?? 0)} icon={Clock} />
      </div>

      {/* ---------- Subscription ---------- */}
      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-ink-900">Subscription</h3>
              <p className="text-xs text-ink-500">Plans are activated manually after payment on WhatsApp.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${
              detail.plan?.status === 'active'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : detail.plan?.status === 'expired'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-ink-200 bg-ink-50 text-ink-600'
            }`}>
              {detail.plan?.status === 'active' ? 'Active' : detail.plan?.status === 'expired' ? 'Expired' : 'Free'}
            </span>
            <span className="badge border-brand-200 bg-brand-50 text-brand-700">
              {detail.plan?.used ?? 0} / {detail.plan?.limit ?? 10} students
            </span>
          </div>
        </div>

        {planMessage && (
          <div className={`mt-3 rounded-xl px-4 py-2.5 text-sm font-medium ${
            planMessage.tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
          }`}>
            {planMessage.text}
          </div>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="plan-key" className="label">Plan</label>
              <select
                id="plan-key"
                value={planKey}
                onChange={(event) => {
                  const next = event.target.value as PlanKey;
                  setPlanKey(next);
                  if (next !== 'custom') {
                    const entry = detail.plan_catalog?.find((item) => item.key === next);
                    if (entry) setPlanLimit(entry.limit);
                  }
                }}
                className="input"
              >
                <option value="starter">Starter · ₹199 · 30 students</option>
                <option value="growth">Growth · ₹299 · 50 students</option>
                <option value="pro">Pro · ₹399 · 100 students</option>
                <option value="custom">Custom limit</option>
              </select>
            </div>

            <div>
              <label htmlFor="plan-days" className="label">Duration (days)</label>
              <input
                id="plan-days"
                type="number"
                min={1}
                max={3650}
                value={planDays}
                onChange={(event) => setPlanDays(Number(event.target.value) || 30)}
                className="input"
              />
            </div>

            {planKey === 'custom' && (
              <div>
                <label htmlFor="plan-limit" className="label">Custom student limit</label>
                <input
                  id="plan-limit"
                  type="number"
                  min={1}
                  value={planLimit}
                  onChange={(event) => setPlanLimit(Number(event.target.value) || 0)}
                  className="input"
                />
              </div>
            )}

            <div>
              <label htmlFor="plan-note" className="label">Note (payment reference)</label>
              <input
                id="plan-note"
                value={planNote}
                onChange={(event) => setPlanNote(event.target.value)}
                maxLength={500}
                className="input"
                placeholder="e.g. UPI ₹399 on 1 Dec"
              />
            </div>
          </div>

          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2 text-sm text-ink-600">
              <input
                type="checkbox"
                checked={planExtend}
                onChange={(event) => setPlanExtend(event.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              Add days to the current expiry
            </label>
            <button onClick={() => savePlan(planKey)} disabled={planBusy} className="btn btn-primary">
              {planBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {detail.plan?.status === 'active' ? 'Update plan' : 'Activate plan'}
            </button>
            <button onClick={() => savePlan('free')} disabled={planBusy} className="btn btn-secondary">
              Set to Free
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-2 text-xs text-ink-500 sm:grid-cols-2">
          <p>
            Started: <span className="font-semibold text-ink-700">
              {detail.plan?.startedAt ? formatDate(detail.plan.startedAt) : '—'}
            </span>
          </p>
          <p>
            Expires: <span className="font-semibold text-ink-700">
              {detail.plan?.expiresAt ? formatDate(detail.plan.expiresAt) : 'No expiry (Free)'}
            </span>
          </p>
        </div>

        {(detail.plan_events?.length ?? 0) > 0 && (
          <div className="mt-4 border-t border-ink-100 pt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-600">
              <History className="h-3.5 w-3.5" /> Recent plan changes
            </p>
            <ul className="mt-2 space-y-1.5">
              {detail.plan_events!.slice(0, 6).map((event) => (
                <li key={event.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
                  <span className="badge border-ink-200 bg-ink-50 text-ink-600">{event.action}</span>
                  <span className="font-semibold text-ink-700">
                    {event.from_plan || 'free'} → {event.to_plan || 'free'}
                  </span>
                  {event.student_limit ? <span>· {event.student_limit} students</span> : null}
                  {event.expires_at ? <span>· till {formatDate(event.expires_at)}</span> : null}
                  <span className="text-ink-400">· {formatDate(event.created_at)}</span>
                  {event.note && <span className="w-full text-ink-400">“{event.note}”</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {members.length > 0 && (
        <section className="card p-5">
          <h3 className="font-display text-base font-bold text-ink-900">Organization members</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {members.map((member) => (
              <div key={member.id} className="flex items-center gap-3 rounded-xl border border-ink-100 px-3 py-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink-100 text-xs font-bold text-ink-600">
                  {member.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink-900">{member.name}</p>
                  <p className="truncate text-xs text-ink-500">{member.email || 'No email'}</p>
                </div>
                <span className="badge border-ink-200 bg-ink-50 text-ink-600">{member.role}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <div>
            <h3 className="font-display text-base font-bold text-ink-900">Students</h3>
            <p className="text-xs text-ink-500">{students.length} account{students.length === 1 ? '' : 's'} in this workspace.</p>
          </div>
        </div>
        {students.length === 0 ? (
          <p className="border-t border-ink-100 px-5 py-10 text-center text-sm text-ink-500">
            This workspace has no students yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="table-head">
                <tr>
                  <th>Student</th>
                  <th>Class</th>
                  <th>Status</th>
                  <th className="text-right">Monthly fee</th>
                  <th className="text-right">Due</th>
                  <th>Ledger</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.id} className="table-row">
                    <td className="px-5 py-3">
                      <p className="text-sm font-semibold text-ink-900">{student.name}</p>
                      <p className="text-xs text-ink-500">{student.school || '—'}</p>
                    </td>
                    <td className="px-5 py-3 text-sm text-ink-700">{student.class_name}</td>
                    <td className="px-5 py-3">
                      <span className={`badge ${ACCOUNT_TONE[student.status] || ACCOUNT_TONE.active}`}>
                        {student.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right text-sm text-ink-700 tabular">{inr(student.monthly_fee)}</td>
                    <td className={`px-5 py-3 text-right text-sm font-semibold tabular ${student.due > 0 ? 'text-rose-600' : 'text-ink-500'}`}>
                      {inr(student.due)}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`badge ${LEDGER_TONE[student.ledgerStatus] || LEDGER_TONE.PAID}`}>
                        {student.ledgerStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <h3 className="px-5 py-4 font-display text-base font-bold text-ink-900">Recent payments</h3>
          {payments.length === 0 ? (
            <p className="border-t border-ink-100 px-5 py-10 text-center text-sm text-ink-500">No payments recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th>Student</th>
                    <th>Date</th>
                    <th>Mode</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id} className="table-row">
                      <td className="px-5 py-3 text-sm font-medium text-ink-900">{payment.student_name}</td>
                      <td className="px-5 py-3 text-sm text-ink-600">{formatDate(payment.payment_date)}</td>
                      <td className="px-5 py-3 text-sm text-ink-600">{payment.payment_mode || 'Cash'}</td>
                      <td className="px-5 py-3 text-right text-sm font-semibold text-ink-900 tabular">{inr(payment.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card p-5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-ink-500" />
            <h3 className="font-display text-base font-bold text-ink-900">Feedback</h3>
          </div>
          {feedback.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-500">No feedback from this workspace.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {feedback.map((item) => (
                <article key={item.id} className="rounded-xl border border-ink-100 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge border-ink-200 bg-ink-50 text-ink-600">{item.category}</span>
                    <span className="badge border-brand-200 bg-brand-50 text-brand-700">{item.status}</span>
                    <span className="text-[11px] text-ink-400">{formatDate(item.created_at)}</span>
                  </div>
                  <p className="mt-2 text-sm whitespace-pre-wrap text-ink-700">{item.message}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      <p className="pb-2 text-center text-[11px] text-ink-400">
        Read-only admin view. Changes are made from the tutor's own dashboard.
      </p>
    </div>
  );
}
