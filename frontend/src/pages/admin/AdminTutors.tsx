import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, Loader2, Search, UsersRound, X,
} from 'lucide-react';
import { API_URL } from '../../lib/api';
import { formatDate, inr, inrCompact } from '../../lib/format';
import type { AdminTutorList } from '../../types';

const TYPE_BADGE: Record<string, { label: string; className: string }> = {
  user: { label: 'Tutor', className: 'border-ink-200 bg-ink-50 text-ink-600' },
  org: { label: 'Org', className: 'border-brand-200 bg-brand-50 text-brand-700' },
  unknown: { label: 'Workspace', className: 'border-amber-200 bg-amber-50 text-amber-700' },
};

const PLAN_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All plans' },
  { value: 'paid', label: 'Any paid plan' },
  { value: 'pro', label: 'Pro' },
  { value: 'growth', label: 'Growth' },
  { value: 'starter', label: 'Starter' },
  { value: 'custom', label: 'Custom' },
  { value: 'free', label: 'Free' },
  { value: 'expired', label: 'Expired' },
  { value: 'expiring', label: 'Expiring in 7 days' },
];

function planBadge(plan: string | null, status?: string) {
  const key = status === 'active' ? plan || 'free' : status === 'expired' ? 'expired' : 'free';
  if (key === 'expired') return { label: 'Expired', className: 'border-rose-200 bg-rose-50 text-rose-700' };
  if (key === 'free') return { label: 'Free', className: 'border-ink-200 bg-ink-50 text-ink-600' };
  if (key === 'starter') return { label: 'Starter', className: 'border-sky-200 bg-sky-50 text-sky-700' };
  if (key === 'growth') return { label: 'Growth', className: 'border-brand-200 bg-brand-50 text-brand-700' };
  return { label: key === 'custom' ? 'Custom' : 'Pro', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' };
}

export default function AdminTutors() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<AdminTutorList | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (appliedQuery.trim()) params.set('q', appliedQuery.trim());
      if (planFilter !== 'all') params.set('plan', planFilter);
      const response = await fetch(`${API_URL}/api/admin/tutors?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Could not load teachers.');
      setData(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, getToken, page, planFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(1);
    setAppliedQuery(search);
  };

  const clearSearch = () => {
    setSearch('');
    setAppliedQuery('');
    setPage(1);
  };

  const clearFilters = () => {
    setSearch('');
    setAppliedQuery('');
    setPlanFilter('all');
    setPage(1);
  };

  const currentPage = data?.page ?? page;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="page">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="page-title">Teachers</h2>
          <p className="page-subtitle">
            {data ? `${data.total} workspace${data.total === 1 ? '' : 's'} across the platform.` : 'Every tutor workspace across the platform.'}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <select
            value={planFilter}
            onChange={(event) => {
              setPlanFilter(event.target.value);
              setPage(1);
            }}
            className="input sm:w-44"
            aria-label="Filter teachers by plan"
          >
            {PLAN_FILTERS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>

          <form onSubmit={submitSearch} className="flex flex-1 gap-2">
            <div className="relative flex-1 sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, email or ID"
              className="input pl-9"
              aria-label="Search teachers"
            />
            {search && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute top-1/2 right-2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-600"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            </div>
            <button type="submit" className="btn btn-primary">Search</button>
          </form>
        </div>
      </div>

      {error ? (
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-rose-50 text-rose-600">
            <UsersRound className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">Could not load teachers</p>
            <p className="mt-1 text-sm text-ink-500">{error}</p>
          </div>
          <button onClick={load} className="btn btn-secondary">Retry</button>
        </div>
      ) : loading && !data ? (
        <div className="card divide-y divide-ink-100">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 p-5">
              <div className="skeleton h-10 w-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-3.5 w-40" />
                <div className="skeleton h-3 w-56" />
              </div>
              <div className="skeleton h-4 w-16" />
            </div>
          ))}
        </div>
      ) : (data?.tutors.length ?? 0) === 0 ? (
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            <UsersRound className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">No teachers found</p>
            <p className="mt-1 text-sm text-ink-500">
              {appliedQuery ? 'Try a different search term.' : 'Tutor workspaces will appear here as people sign in.'}
            </p>
          </div>
          {(appliedQuery !== '' || planFilter !== 'all') && (
            <button onClick={clearFilters} className="btn btn-secondary">Clear filters</button>
          )}
        </div>
      ) : (
        <>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px]">
                <thead className="table-head">
                  <tr>
                    <th>Teacher</th>
                    <th>Plan</th>
                    <th className="text-right">Students</th>
                    <th className="text-right">Collected</th>
                    <th>Last payment</th>
                    <th aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {data?.tutors.map((tutor) => {
                    const badge = TYPE_BADGE[tutor.type] || TYPE_BADGE.unknown;
                    const plan = planBadge(tutor.plan, tutor.planStatus);
                    const children = tutor.counts.children ?? tutor.counts.students;
                    const limit = tutor.planLimit ?? 0;
                    const planExpires = tutor.planStatus === 'active' && tutor.planExpiresAt
                      ? formatDate(tutor.planExpiresAt)
                      : null;
                    return (
                      <tr
                        key={tutor.id}
                        onClick={() => navigate(`/admin/tutors/${encodeURIComponent(tutor.id)}`)}
                        className="table-row cursor-pointer"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                              {tutor.name.slice(0, 1).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <Link
                                to={`/admin/tutors/${encodeURIComponent(tutor.id)}`}
                                onClick={(event) => event.stopPropagation()}
                                className="block truncate text-sm font-semibold text-ink-900 hover:text-brand-700"
                              >
                                {tutor.name}
                              </Link>
                              <span className="block max-w-[220px] truncate text-xs text-ink-500">
                                {tutor.email || (tutor.type === 'org' ? 'Organization workspace' : 'No email on file')}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`badge ${plan.className}`}>{plan.label}</span>
                            <span className={`badge ${badge.className}`}>{badge.label}</span>
                          </div>
                          {planExpires && (
                            <span className="mt-1 block text-[11px] text-ink-400">till {planExpires}</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right text-sm text-ink-700 tabular">
                          <span className="font-semibold">{children}</span>
                          {limit > 0 && <span className="text-xs text-ink-400"> / {limit}</span>}
                          <span className="ml-1 block text-xs text-ink-400">
                            {tutor.counts.students} account{tutor.counts.students === 1 ? '' : 's'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right text-sm font-semibold text-ink-900 tabular">
                          {inrCompact(tutor.counts.collected)}
                          <span className="ml-1 hidden text-xs font-normal text-ink-400 lg:inline">{inr(tutor.counts.collected)}</span>
                        </td>
                        <td className="px-5 py-3.5 text-sm text-ink-600">
                          {tutor.lastPaymentAt ? formatDate(tutor.lastPaymentAt) : '—'}
                        </td>
                        <td className="px-5 py-3.5 text-right text-ink-400">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-ink-500">
              Page {currentPage} of {totalPages}
              {loading && <Loader2 className="ml-2 inline h-3 w-3 animate-spin" />}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1 || loading}
                className="btn btn-secondary btn-sm"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <button
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage >= totalPages || loading}
                className="btn btn-secondary btn-sm"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
