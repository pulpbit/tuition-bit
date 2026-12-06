import { useCallback, useEffect, useState } from 'react';
import { useUser, useAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import {
  Banknote, CreditCard, Wallet, TrendingUp, Users, AlertTriangle,
  Hourglass, ArrowUpRight, Plus, GraduationCap, ChevronRight,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { API_URL } from '../lib/api';
import { inr, inrCompact, monthLabel, currentMonthKey } from '../lib/format';
import type { FeeRow, Metrics } from '../types';
import OverdueModal from '../components/OverdueModal';

const StatCard = ({
  label, value, sub, icon: Icon, tone, onClick,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  tone: 'brand' | 'amber' | 'rose' | 'slate';
  onClick?: () => void;
}) => {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    slate: 'bg-ink-100 text-ink-600',
  } as const;

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-500">{label}</p>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tones[tone]}`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="mt-3 font-display text-2xl font-extrabold text-ink-900 tabular">{value}</p>
      {sub && <p className="mt-1 text-xs text-ink-400">{sub}</p>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="card card-hover p-5 text-left">
        {content}
      </button>
    );
  }

  return <div className="card card-hover p-5">{content}</div>;
};

export default function Dashboard() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [pendingReminders, setPendingReminders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [overdueOpen, setOverdueOpen] = useState(false);
  const [overdueRows, setOverdueRows] = useState<FeeRow[]>([]);
  const [overdueLoading, setOverdueLoading] = useState(false);
  const [overdueError, setOverdueError] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const thisMonth = currentMonthKey();

  const fetchData = useCallback(async () => {
    try {
      const token = await getToken();
      if (token) setToken(token);
      const [metricsRes, remindersRes] = await Promise.all([
        fetch(`${API_URL}/api/metrics`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/reminders`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (metricsRes.ok) setMetrics(await metricsRes.json());
      if (remindersRes.ok) setPendingReminders((await remindersRes.json()).length);
    } catch (err) {
      console.error('Failed to fetch metrics', err);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openOverdue = useCallback(async () => {
    setOverdueOpen(true);
    setOverdueLoading(true);
    setOverdueError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/overdue`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not load overdue students.');
      setOverdueRows(await res.json());
    } catch (err) {
      setOverdueError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setOverdueLoading(false);
    }
  }, [getToken]);

  const cash = metrics?.feeCollectedCash ?? 0;
  const online = metrics?.feeCollectedOnline ?? 0;
  const total = metrics?.feeCollected ?? cash + online;
  const cashShare = total > 0 ? Math.round((cash / total) * 100) : 0;
  const onlineShare = total > 0 ? 100 - cashShare : 0;

  const trend = metrics?.collectionTrend ?? [];
  const peak = Math.max(1, ...trend.map((t) => t.total));

  return (
    <div className="page">
      {/* Greeting */}
      <div className="flex flex-col gap-1">
        <h2 className="page-title">
          {loading ? 'Welcome back' : `Welcome back, ${user?.firstName ?? 'tutor'}`}
        </h2>
        <p className="page-subtitle">
          Here is how your tuition business is doing in {monthLabel(thisMonth, { long: true })}.
        </p>
      </div>

      {!loading && (metrics?.reviewCount ?? 0) > 0 && (
        <Link
          to="/setup/review"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900 transition-colors hover:bg-amber-100/70"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">
              {metrics?.reviewCount} account{(metrics?.reviewCount ?? 0) === 1 ? '' : 's'} need a quick history review
            </span>
            <span className="mt-0.5 block text-sm text-amber-800/80">
              Payments or reminders exist before the current joining date. Confirm the real start or mark a leave.
            </span>
          </span>
          <ChevronRight className="mt-1 h-4 w-4 shrink-0" />
        </Link>
      )}

      {/* Collection breakdown — the headline card */}
      <section className="card overflow-hidden">
        <div className="grid lg:grid-cols-[1.1fr_1fr]">
          {/* Total */}
          <div className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-600 to-brand-800 p-6 text-white sm:p-8">
            <div
              className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-white/10 blur-2xl"
              aria-hidden="true"
            />
            <div className="relative">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-brand-200" />
                <p className="text-xs font-semibold tracking-wider text-brand-100 uppercase">
                  Collected this month
                </p>
              </div>

              {loading ? (
                <div className="mt-4 h-11 w-56 rounded-lg bg-white/20" />
              ) : (
                <p className="mt-3 font-display text-4xl font-extrabold sm:text-5xl tabular">
                  {inr(total)}
                </p>
              )}

              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-brand-100">
                    <Banknote className="h-4 w-4" /> Cash
                  </span>
                  <span className="font-semibold tabular">{inr(cash)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-brand-100">
                    <CreditCard className="h-4 w-4" /> Online
                  </span>
                  <span className="font-semibold tabular">{inr(online)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Split + split bar */}
          <div className="flex flex-col justify-center gap-6 p-6 sm:p-8">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-ink-500">
                <span>Cash {cashShare}%</span>
                <span>Online {onlineShare}%</span>
              </div>
              <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-ink-100">
                <div
                  className="h-full rounded-l-full bg-emerald-500 transition-[width] duration-700"
                  style={{ width: `${cashShare}%` }}
                />
                <div
                  className="h-full rounded-r-full bg-sky-500 transition-[width] duration-700"
                  style={{ width: `${onlineShare}%` }}
                />
              </div>
              <div className="mt-4 flex items-center justify-center gap-6 text-xs text-ink-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Cash
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-500" /> Online
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl bg-emerald-50 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <Banknote className="h-3.5 w-3.5" /> Cash
                </p>
                <p className="mt-1.5 font-display text-xl font-bold text-emerald-800 tabular">
                  {inr(cash)}
                </p>
              </div>
              <div className="rounded-xl bg-sky-50 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                  <CreditCard className="h-3.5 w-3.5" /> Online
                </p>
                <p className="mt-1.5 font-display text-xl font-bold text-sky-800 tabular">
                  {inr(online)}
                </p>
              </div>
            </div>

            <Link to="/fees" className="btn btn-secondary w-full">
              <Wallet className="h-4 w-4" /> Manage payments
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Secondary stats */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card h-[122px] p-5">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton mt-4 h-7 w-16" />
            </div>
          ))
        ) : (
          <>
            <StatCard
              label="Total Students"
              value={String(metrics?.totalStudents ?? 0)}
              sub={`${metrics?.activeStudents ?? 0} active · ${metrics?.onLeaveStudents ?? 0} on leave · ${metrics?.leftStudents ?? 0} left`}
              icon={Users}
              tone="slate"
            />
            <Link to="/fees" className="block">
              <StatCard
                label="Total Fee Due"
                value={inr(metrics?.feeDue ?? 0)}
                sub="Tap to open fees"
                icon={Hourglass}
                tone="amber"
              />
            </Link>
            <StatCard
              label="Overdue Students"
              value={String(metrics?.overdue ?? 0)}
              sub="Tap to remind them"
              icon={AlertTriangle}
              tone="rose"
              onClick={openOverdue}
            />
            <Link to="/reminders" className="group">
              <div className="card card-hover h-full p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-ink-500">Pending Reminders</p>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 transition-transform group-hover:scale-110">
                    <Wallet className="h-[18px] w-[18px]" />
                  </span>
                </div>
                <p className="mt-3 font-display text-2xl font-extrabold text-ink-900 tabular">
                  {String(pendingReminders)}
                </p>
                <p className="mt-1 text-xs text-ink-400">Waiting to be sent</p>
              </div>
            </Link>
          </>
        )}
      </section>

      {/* 6-month trend */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink-900">Collection trend</h3>
            <p className="mt-0.5 text-sm text-ink-500">Last 6 months, split by payment mode</p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium text-ink-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Cash
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Online
            </span>
          </div>
        </div>

        {loading ? (
          <div className="mt-8 flex h-48 items-end gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton flex-1 rounded-t-lg" style={{ height: `${40 + i * 8}%` }} />
            ))}
          </div>
        ) : trend.length === 0 ? (
          <div className="empty-state">
            <p className="text-sm text-ink-400">No collection history yet.</p>
          </div>
        ) : (
          <div className="mt-8 flex h-48 items-stretch gap-2 sm:gap-4">
            {trend.map((point) => {
              const cashPct = (point.cash / peak) * 100;
              const onlinePct = (point.online / peak) * 100;
              const isCurrent = point.month === thisMonth;
              return (
                <div key={point.month} className="group relative flex h-full flex-1 flex-col items-center gap-2">
                  <div className="absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 group-hover:block">
                    <div className="rounded-lg bg-ink-900 px-2.5 py-1.5 text-center whitespace-nowrap text-white shadow-pop">
                      <p className="text-[11px] font-semibold tabular">{inr(point.total)}</p>
                      <p className="text-[10px] text-ink-300">
                        {inrCompact(point.cash)} cash · {inrCompact(point.online)} online
                      </p>
                    </div>
                  </div>

                  <div className="flex w-full flex-1 flex-col justify-end overflow-hidden rounded-lg">
                    <div
                      className="w-full rounded-t-lg bg-sky-400 transition-[height] duration-700 group-hover:bg-sky-500"
                      style={{ height: `${onlinePct}%` }}
                    />
                    <div
                      className="w-full bg-emerald-400 transition-[height] duration-700 group-hover:bg-emerald-500"
                      style={{ height: `${cashPct}%` }}
                    />
                    {point.total === 0 && (
                      <div className="w-full rounded-sm bg-ink-200" style={{ height: 3 }} />
                    )}
                  </div>

                  <span
                    className={`text-[11px] font-semibold ${isCurrent ? 'text-brand-700' : 'text-ink-400'}`}
                  >
                    {monthLabel(point.month)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick actions */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link to="/students" className="card card-hover flex items-center gap-4 p-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
            <Plus className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-semibold text-ink-900">Add a student</span>
            <span className="text-sm text-ink-500">Enroll or bulk import</span>
          </span>
        </Link>
        <Link to="/attendance" className="card card-hover flex items-center gap-4 p-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
            <TrendingUp className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-semibold text-ink-900">Mark attendance</span>
            <span className="text-sm text-ink-500">Today&apos;s register</span>
          </span>
        </Link>
        <Link to="/fees" className="card card-hover flex items-center gap-4 p-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <Banknote className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-semibold text-ink-900">Record a fee</span>
            <span className="text-sm text-ink-500">Cash or online</span>
          </span>
        </Link>
        <Link to="/promotions" className="card card-hover flex items-center gap-4 p-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
            <GraduationCap className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-semibold text-ink-900">Promote students</span>
            <span className="text-sm text-ink-500">Next standard</span>
          </span>
        </Link>
      </section>

      {overdueOpen && (
        <OverdueModal
          rows={overdueRows}
          token={token}
          loading={overdueLoading}
          error={overdueError}
          onClose={() => setOverdueOpen(false)}
          onChanged={fetchData}
        />
      )}
    </div>
  );
}