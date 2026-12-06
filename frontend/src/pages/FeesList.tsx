import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2, Clock, AlertCircle, IndianRupee, Search, X, ChevronRight,
  BellRing, Loader2, Users, AlertTriangle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { API_URL } from '../lib/api';
import { inr } from '../lib/format';
import { redirectWhatsAppMessage } from '../lib/whatsapp';
import type { AccountStatus, FeeRow, FeeStatus } from '../types';

type Filter = 'ALL' | 'PAID' | 'PENDING' | 'OVERDUE';

const STATUS: Record<FeeStatus, { label: string; classes: string; icon: LucideIcon }> = {
  PAID: {
    label: 'Paid',
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    icon: CheckCircle2,
  },
  PENDING: {
    label: 'Pending',
    classes: 'border-amber-200 bg-amber-50 text-amber-700',
    icon: Clock,
  },
  OVERDUE: {
    label: 'Overdue',
    classes: 'border-rose-200 bg-rose-50 text-rose-700',
    icon: AlertCircle,
  },
};

const ACCOUNT: Record<AccountStatus, { label: string; classes: string }> = {
  active: { label: 'Active', classes: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  on_leave: { label: 'On leave', classes: 'border-amber-200 bg-amber-50 text-amber-700' },
  left: { label: 'Left', classes: 'border-ink-200 bg-ink-100 text-ink-600' },
};

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'OVERDUE', label: 'Overdue' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'PAID', label: 'Paid' },
];

export default function FeesList() {
  const { getToken } = useAuth();
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [reminded, setReminded] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);

  const fetchFees = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/fees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setFees(await res.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchFees();
  }, [fetchFees]);

  const counts = useMemo(
    () => ({
      ALL: fees.length,
      PAID: fees.filter((f) => f.status === 'PAID').length,
      PENDING: fees.filter((f) => f.status === 'PENDING').length,
      OVERDUE: fees.filter((f) => f.status === 'OVERDUE').length,
    }),
    [fees],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return fees.filter((f) => {
      const matchesStatus = filter === 'ALL' || f.status === filter;
      const matchesQuery = !q
        || f.name?.toLowerCase().includes(q)
        || f.class_name?.toLowerCase().includes(q)
        || f.members?.some((member) => member.name.toLowerCase().includes(q));
      return matchesStatus && matchesQuery;
    });
  }, [fees, filter, query]);

  const totalDue = fees.reduce((sum, f) => sum + Number(f.due_amount || 0), 0);
  const totalCollected = fees.reduce((sum, f) => sum + Number(f.total_paid || 0), 0);

  const remind = async (row: FeeRow) => {
    const whatsappWindow = window.open('about:blank', '_blank');
    setRemindingId(row.student_id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students/${row.student_id}/reminders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create a reminder.');
      setReminded((prev) => ({ ...prev, [row.student_id]: Number(data.reminder_number || 1) }));
      if (!data.whatsapp) {
        whatsappWindow?.close();
        setError('Reminder created, but no WhatsApp number is saved for this family.');
      } else if (!redirectWhatsAppMessage(whatsappWindow, data.whatsapp, data.message || '')) {
        setError('Reminder created, but the WhatsApp window was blocked. Allow popups and try again.');
      }
    } catch (err) {
      whatsappWindow?.close();
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setRemindingId(null);
    }
  };

  return (
    <div className="page">
      <div>
        <h2 className="page-title">Fees &amp; Payments</h2>
        <p className="page-subtitle">Track fee status for every enrolled student.</p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Summary */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card flex items-center gap-4 p-5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <IndianRupee className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-sm text-ink-500">Total collected</p>
            <p className="font-display text-2xl font-extrabold text-ink-900 tabular">
              {loading ? '—' : inr(totalCollected)}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-4 p-5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
            <Clock className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-sm text-ink-500">Total fee due</p>
            <p className="font-display text-2xl font-extrabold text-amber-600 tabular">
              {loading ? '—' : inr(totalDue)}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-4 p-5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600">
            <AlertCircle className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-sm text-ink-500">Overdue students</p>
            <p className="font-display text-2xl font-extrabold text-rose-600 tabular">
              {loading ? '—' : counts.OVERDUE}
            </p>
          </div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
                filter === f.key
                  ? 'bg-ink-900 text-white shadow-sm'
                  : 'border border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900'
              }`}
            >
              {f.label}
              <span className={`ml-1.5 text-xs tabular ${filter === f.key ? 'text-ink-300' : 'text-ink-400'}`}>
                {counts[f.key]}
              </span>
            </button>
          ))}
        </div>

        <div className="relative lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search students..."
            aria-label="Search students"
            className="input pl-10"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-0.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skeleton h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-100 text-ink-400">
              <IndianRupee className="h-6 w-6" />
            </span>
            <div>
              <p className="font-semibold text-ink-800">Nothing to show</p>
              <p className="mt-1 text-sm text-ink-500">
                {fees.length === 0
                  ? 'Add students to start tracking fees.'
                  : 'No students match the current filter or search.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th>Student</th>
                    <th>Monthly fee</th>
                    <th>Paid</th>
                    <th>Due months</th>
                    <th>Due amount</th>
                    <th>Status</th>
                    <th className="pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((f) => {
                    const info = STATUS[f.status] ?? STATUS.PENDING;
                    const Icon = info.icon;
                    const account = ACCOUNT[f.account_status] ?? ACCOUNT.active;
                    return (
                      <tr key={f.student_id} className="table-row">
                        <td>
                          <Link
                            to={`/students/${f.student_id}`}
                            className="font-semibold text-ink-900 transition-colors hover:text-brand-700"
                          >
                            {f.name}
                          </Link>
                          <p className="flex items-center gap-1 text-xs text-ink-500">
                            {f.class_name}
                            {(f.member_count || 0) > 1 && (
                              <span className="inline-flex items-center gap-0.5 text-ink-400">
                                · <Users className="h-3 w-3" /> {f.member_count}
                              </span>
                            )}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <span className={`badge ${account.classes}`}>{account.label}</span>
                            {f.review_status === 'needs_review' && (
                              <span className="badge border-amber-200 bg-amber-50 text-amber-700">
                                <AlertTriangle className="h-3 w-3" /> Review
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="tabular">{inr(f.monthly_fee)}</td>
                        <td className="font-medium text-emerald-700 tabular">{Math.floor(f.paid_months)}</td>
                        <td>
                          <span className="font-semibold text-rose-600 tabular">{f.pending_months}</span>
                          {f.unpaid_cycles?.length > 0 && (
                            <p className="mt-0.5 max-w-[13rem] truncate text-xs text-ink-400">
                              {f.unpaid_cycles.map((cycle) => cycle.label).join(', ')}
                            </p>
                          )}
                        </td>
                        <td>
                          <span className="font-semibold text-ink-900 tabular">{inr(f.due_amount)}</span>
                          {f.previous_due > 0 && (
                            <p className="text-xs text-amber-600">{inr(f.previous_due)} previous</p>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${info.classes}`}>
                            <Icon className="h-3 w-3" />
                            {info.label}
                          </span>
                        </td>
                        <td className="pr-5">
                          <div className="flex justify-end gap-1.5">
                            {f.due_amount > 0 && (
                              <button
                                onClick={() => remind(f)}
                                disabled={remindingId === f.student_id}
                                className="btn btn-secondary !px-2.5 !py-1.5 !text-xs"
                                title="Create a payment reminder"
                              >
                                {remindingId === f.student_id
                                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  : <BellRing className="h-3.5 w-3.5" />}
                                {reminded[f.student_id]
                                  ? `R${reminded[f.student_id]}`
                                  : f.reminder_count
                                    ? `R${f.reminder_count}`
                                    : 'Remind'}
                              </button>
                            )}
                            <Link
                              to={`/students/${f.student_id}`}
                              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 transition-colors hover:text-brand-800"
                            >
                              Record fee <ChevronRight className="h-4 w-4" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile */}
            <ul className="divide-y divide-ink-100 lg:hidden">
              {visible.map((f) => {
                const info = STATUS[f.status] ?? STATUS.PENDING;
                const Icon = info.icon;
                const account = ACCOUNT[f.account_status] ?? ACCOUNT.active;
                return (
                  <li key={f.student_id} className="p-4">
                    <Link to={`/students/${f.student_id}`} className="block">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink-900">{f.name}</p>
                          <p className="text-xs text-ink-500">{f.class_name}</p>
                        </div>
                        <span className={`badge shrink-0 ${info.classes}`}>
                          <Icon className="h-3 w-3" />
                          {info.label}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <span className={`badge ${account.classes}`}>{account.label}</span>
                        {f.review_status === 'needs_review' && (
                          <span className="badge border-amber-200 bg-amber-50 text-amber-700">Review</span>
                        )}
                      </div>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-ink-50 py-2">
                          <dt className="text-[10px] font-semibold tracking-wide text-ink-500 uppercase">Fee</dt>
                          <dd className="mt-0.5 text-sm font-semibold text-ink-900 tabular">{inr(f.monthly_fee)}</dd>
                        </div>
                        <div className="rounded-lg bg-ink-50 py-2">
                          <dt className="text-[10px] font-semibold tracking-wide text-ink-500 uppercase">Paid</dt>
                          <dd className="mt-0.5 text-sm font-semibold text-emerald-700 tabular">{Math.floor(f.paid_months)}</dd>
                        </div>
                        <div className="rounded-lg bg-ink-50 py-2">
                          <dt className="text-[10px] font-semibold tracking-wide text-ink-500 uppercase">Due</dt>
                          <dd className="mt-0.5 text-sm font-semibold text-rose-600 tabular">{inr(f.due_amount)}</dd>
                        </div>
                      </dl>
                    </Link>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-xs text-ink-400">{f.pending_months} month(s) due</span>
                      {f.due_amount > 0 && (
                        <button
                          onClick={() => remind(f)}
                          disabled={remindingId === f.student_id}
                          className="btn btn-secondary !px-3 !py-1.5 !text-xs"
                        >
                          {remindingId === f.student_id
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <BellRing className="h-3.5 w-3.5" />}
                          {reminded[f.student_id]
                            ? `Reminder R${reminded[f.student_id]}`
                            : f.reminder_count
                              ? `R${f.reminder_count} sent`
                              : 'Remind'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
