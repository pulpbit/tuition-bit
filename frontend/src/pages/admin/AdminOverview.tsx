import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight, Loader2, MessageSquare, ShieldCheck, Users, UsersRound, Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { API_URL } from '../../lib/api';
import { formatDate, inr, inrCompact } from '../../lib/format';
import type { AdminOverview as AdminOverviewData, AdminPlanHistory, AdminTutorList } from '../../types';

const StatCard = ({
  label, value, sub, icon: Icon, tone,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  tone: 'brand' | 'amber' | 'emerald' | 'slate';
}) => {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    slate: 'bg-ink-100 text-ink-600',
  } as const;

  return (
    <div className="card card-hover p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-500">{label}</p>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tones[tone]}`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="mt-3 font-display text-2xl font-extrabold text-ink-900 tabular">{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-400">{sub}</p>}
    </div>
  );
};

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthLabel(month: string) {
  const index = Number(month.split('-')[1] || 0);
  return MONTH_SHORT[index - 1] || month;
}

export default function AdminOverview() {
  const { getToken } = useAuth();
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [recent, setRecent] = useState<AdminTutorList | null>(null);
  const [history, setHistory] = useState<AdminPlanHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const headers = { Authorization: `Bearer ${token}` };
      const [overviewRes, recentRes, historyRes] = await Promise.all([
        fetch(`${API_URL}/api/admin/overview`, { headers }),
        fetch(`${API_URL}/api/admin/tutors?limit=5`, { headers }),
        fetch(`${API_URL}/api/admin/plans/history?months=6`, { headers }),
      ]);
      if (!overviewRes.ok) throw new Error('Could not load platform stats.');
      setOverview(await overviewRes.json());
      if (recentRes.ok) setRecent(await recentRes.json());
      if (historyRes.ok) setHistory(await historyRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="page">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="card h-32" />)}
        </div>
        <div className="card h-64" />
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="page">
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <Loader2 className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">Could not load the overview</p>
            <p className="mt-1 text-sm text-ink-500">{error || 'Please try again.'}</p>
          </div>
          <button onClick={load} className="btn btn-secondary">Retry</button>
        </div>
      </div>
    );
  }

  const peakMrr = Math.max(...(history?.months.map((month) => month.mrr) ?? [0]), 1);

  return (
    <div className="page">
      <div className="flex flex-col gap-1">
        <h2 className="page-title">Platform overview</h2>
        <p className="page-subtitle">Every tutor workspace on Tuition Bit, at a glance.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Tutor workspaces"
          value={String(overview.tutors.total)}
          sub={`${overview.tutors.withData} with student data · ${overview.tutors.newThisMonth} new this month`}
          icon={UsersRound}
          tone="brand"
        />
        <StatCard
          label="Students"
          value={String(overview.students.children ?? overview.students.total)}
          sub={`${overview.students.total} family accounts · ${overview.students.active} active`}
          icon={Users}
          tone="emerald"
        />
        <StatCard
          label="Collected this month"
          value={inr(overview.payments.collectedThisMonth)}
          sub={`${inrCompact(overview.payments.collectedAllTime)} collected all time`}
          icon={Wallet}
          tone="amber"
        />
        <StatCard
          label="New feedback"
          value={String(overview.feedback.new)}
          sub={`${overview.feedback.total} messages in total`}
          icon={MessageSquare}
          tone="slate"
        />
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-ink-900">Subscriptions</h3>
            <p className="text-xs text-ink-500">Arranged on WhatsApp, activated by hand.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(overview.tutors.plans ? Object.entries(overview.tutors.plans) : []).map(([key, count]) => (
              <span key={key} className="badge border-ink-200 bg-ink-50 text-ink-600">
                {key} · {count}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Paid plans', value: String(overview.tutors.paid ?? 0) },
            { label: 'Free / expired', value: String((overview.tutors.free ?? 0) + (overview.tutors.expired ?? 0)) },
            { label: 'Expiring in 7 days', value: String(overview.tutors.expiringSoon ?? 0) },
            { label: 'Monthly recurring', value: inr(overview.tutors.mrr ?? 0) },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-ink-50 px-4 py-3">
              <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">{item.label}</p>
              <p className="mt-1 font-display text-lg font-extrabold text-ink-900 tabular">{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      {(overview.tutors.expiring ?? []).length > 0 && (
        <section className="card border-amber-200 bg-amber-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-ink-900">Renewals due this week</h3>
              <p className="text-xs text-ink-500">Message them on WhatsApp, then extend the plan.</p>
            </div>
            <Link to="/admin/tutors" className="btn btn-ghost btn-sm">
              All teachers <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 space-y-1">
            {(overview.tutors.expiring ?? []).map((tutor) => (
              <Link
                key={tutor.id}
                to={`/admin/tutors/${encodeURIComponent(tutor.id)}`}
                className="flex flex-wrap items-center gap-3 rounded-xl bg-white/70 px-3 py-2.5 transition-colors hover:bg-white"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink-900">{tutor.name}</span>
                  <span className="block truncate text-xs text-ink-500">
                    {tutor.email || 'No email on file'} · {tutor.plan} · up to {tutor.planLimit}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold text-amber-700 tabular">
                    {tutor.daysLeft <= 0 ? 'Expires today' : `${tutor.daysLeft} day${tutor.daysLeft === 1 ? '' : 's'} left`}
                  </span>
                  <span className="block text-[11px] text-ink-400">{formatDate(tutor.expiresAt)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {history && (
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-ink-900">Revenue</h3>
              <p className="text-xs text-ink-500">Recurring revenue at the end of each month.</p>
            </div>
            <span className="badge border-emerald-200 bg-emerald-50 text-emerald-700">
              {inr(history.months[history.months.length - 1]?.mrr ?? 0)} this month
            </span>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
            <div className="flex items-end gap-2 sm:gap-3">
              {history.months.map((month) => {
                const height = month.mrr > 0 ? Math.max(8, Math.round((month.mrr / peakMrr) * 100)) : 3;
                return (
                  <div key={month.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-ink-500 tabular">
                      {month.mrr > 0 ? inrCompact(month.mrr) : ''}
                    </span>
                    <div className="flex h-28 w-full items-end">
                      <div
                        className={`w-full rounded-t-md ${month.mrr > 0 ? 'bg-brand-500' : 'bg-ink-200'}`}
                        style={{ height: `${height}%` }}
                        title={`${month.month}: ${inr(month.mrr)} · ${month.paid} paid`}
                      />
                    </div>
                    <span className="text-[11px] text-ink-400">{monthLabel(month.month)}</span>
                  </div>
                );
              })}
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Recent changes</p>
              <div className="mt-2 space-y-1">
                {history.recent.length === 0 ? (
                  <p className="text-sm text-ink-500">No plan changes yet.</p>
                ) : (
                  history.recent.slice(0, 5).map((event) => (
                    <Link
                      key={event.id}
                      to={`/admin/tutors/${encodeURIComponent(event.tutorId)}`}
                      className="block rounded-lg px-2 py-1.5 hover:bg-ink-50"
                    >
                      <span className="block truncate text-xs font-semibold text-ink-900">
                        {event.tutorName}
                      </span>
                      <span className="block truncate text-[11px] text-ink-500">
                        {event.action}
                        {event.toPlan ? ` → ${event.toPlan}` : ''}
                        {event.expiresAt ? ` · till ${formatDate(event.expiresAt)}` : ''}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-ink-900">Recent activity</h3>
              <p className="text-xs text-ink-500">The tutors who used the app last.</p>
            </div>
            <Link to="/admin/tutors" className="btn btn-ghost btn-sm">
              All teachers <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-1">
            {(recent?.tutors ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-500">No tutor activity yet.</p>
            ) : (
              recent?.tutors.map((tutor) => (
                <Link
                  key={tutor.id}
                  to={`/admin/tutors/${encodeURIComponent(tutor.id)}`}
                  className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-ink-50"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                    {tutor.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-900">{tutor.name}</span>
                    <span className="block truncate text-xs text-ink-500">
                      {tutor.email || (tutor.type === 'org' ? 'Organization workspace' : 'No email on file')}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-semibold text-ink-800 tabular">
                      {tutor.counts.students}
                    </span>
                    <span className="block text-[11px] text-ink-400">students</span>
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-brand-600" />
            <h3 className="font-display text-lg font-bold text-ink-900">Admin tools</h3>
          </div>
          <p className="mt-1 text-xs text-ink-500">Investigate a workspace or read the feedback inbox.</p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Link to="/admin/tutors" className="card card-hover flex items-start gap-3 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <UsersRound className="h-[18px] w-[18px]" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink-900">Teachers</span>
                <span className="text-xs text-ink-500">Browse every tutor and drill into their data.</span>
              </span>
            </Link>
            <Link to="/admin/feedback" className="card card-hover flex items-start gap-3 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                <MessageSquare className="h-[18px] w-[18px]" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ink-900">Feedback inbox</span>
                <span className="text-xs text-ink-500">Triage bugs, ideas and feature requests.</span>
              </span>
            </Link>
          </div>

          <p className="mt-4 text-[11px] text-ink-400">
            Snapshot generated {formatDate(overview.generatedAt)}.
          </p>
        </section>
      </div>
    </div>
  );
}
