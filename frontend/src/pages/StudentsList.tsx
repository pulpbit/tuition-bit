import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Plus, Search, Pencil, Upload, Users, X, ArrowUpDown, Trash2, GraduationCap, AlertTriangle, ChevronRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { API_URL } from '../lib/api';
import { inr, formatDate } from '../lib/format';
import { schoolOptionsWithSaved } from '../lib/studentOptions';
import { usePlan } from '../lib/plan';
import type { AccountStatus, PlanInfo, Student } from '../types';
import StudentModal from '../components/StudentModal';
import BulkImportModal from '../components/BulkImportModal';
import PlanLimitDialog from '../components/PlanLimitDialog';

type SortKey = 'name' | 'monthly_fee' | 'joining_date';
type Tab = 'all' | AccountStatus;

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'on_leave', label: 'On leave' },
  { key: 'left', label: 'Left' },
];

const STATUS_TONE: Record<AccountStatus, string> = {
  active: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  on_leave: 'border-amber-200 bg-amber-50 text-amber-700',
  left: 'border-ink-200 bg-ink-100 text-ink-600',
};

const MEMBER_TONE: Record<string, string> = {
  active: 'border-ink-200 bg-white text-ink-700',
  on_leave: 'border-amber-200 bg-amber-50 text-amber-700',
  left: 'border-ink-200 bg-ink-100 text-ink-500',
  graduated: 'border-sky-200 bg-sky-50 text-sky-700',
};

export default function StudentsList() {
  const { getToken } = useAuth();
  const { plan, refresh: refreshPlan } = usePlan();
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab>('all');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' });
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [planDialog, setPlanDialog] = useState<{ plan: PlanInfo | null; adding: number } | null>(null);
  const schoolOptions = useMemo(
    () => schoolOptionsWithSaved(students.flatMap((student) => (student.members || []).map((member) => member.school))),
    [students],
  );

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setStudents(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Failed to fetch students', err);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const counts = useMemo(() => ({
    all: students.length,
    active: students.filter((student) => (student.accountStatus || 'active') === 'active').length,
    on_leave: students.filter((student) => student.accountStatus === 'on_leave').length,
    left: students.filter((student) => student.accountStatus === 'left').length,
  }), [students]);

  const reviewCount = useMemo(
    () => students.filter((student) => student.reviewStatus === 'needs_review').length,
    [students],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = students.filter((student) => {
      const status = student.accountStatus || 'active';
      if (tab !== 'all' && status !== tab) return false;
      if (!q) return true;
      return [student.name, student.class_name, student.school, student.board, student.whatsapp]
        .concat((student.members || []).flatMap((member) => [
          member.name,
          member.class_name,
          member.school,
          member.board ?? '',
        ]))
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === 'name') return a.name.localeCompare(b.name) * dir;
      if (sort.key === 'monthly_fee') return (Number(a.monthly_fee) - Number(b.monthly_fee)) * dir;
      return String(a.joining_date).localeCompare(String(b.joining_date)) * dir;
    });
  }, [students, query, sort, tab]);

  const monthlyRevenue = students
    .filter((student) => (student.accountStatus || 'active') !== 'left')
    .reduce((sum, student) => sum + Number(student.ledger?.monthlyFee || student.monthly_fee || 0), 0);

  const toggleSort = (key: SortKey) =>
    setSort((prev) => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));

  const handleEditStudent = (student: Student) => {
    setSelectedStudent(student);
    setIsModalOpen(true);
  };

  const handleSaved = () => {
    fetchStudents();
    refreshPlan();
  };

  const openAddStudent = () => {
    if (plan && plan.remaining <= 0) {
      setPlanDialog({ plan, adding: 1 });
      return;
    }
    setSelectedStudent(null);
    setIsModalOpen(true);
  };

  const openBulkImport = () => {
    if (plan && plan.remaining <= 0) {
      setPlanDialog({ plan, adding: 1 });
      return;
    }
    setIsBulkOpen(true);
  };

  const handleDeleteStudent = async (student: Student) => {
    if (
      !window.confirm(
        `Permanently delete ${student.name} and all associated data?\n\nThis removes children, billing cycles, payments, reminders, and attendance. This cannot be undone.`,
      )
    ) {
      return;
    }
    setDeletingId(student.id);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students/${student.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchStudents();
        refreshPlan();
      } else {
        const data = await res.json().catch(() => ({}));
        window.alert(data.error || 'Failed to delete this student.');
      }
    } catch (err) {
      console.error(err);
      window.alert('Something went wrong. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const SortButton = ({ label, sortKey }: { label: string; sortKey: SortKey }) => (
    <button
      onClick={() => toggleSort(sortKey)}
      className="inline-flex items-center gap-1 transition-colors hover:text-ink-800"
    >
      {label}
      <ArrowUpDown className={`h-3 w-3 ${sort.key === sortKey ? 'opacity-100' : 'opacity-30'}`} />
    </button>
  );

  return (
    <div className="page">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="page-title">Students</h2>
          <p className="page-subtitle">
            {loading
              ? 'Loading your enrollments...'
              : `${counts.all} account${counts.all === 1 ? '' : 's'} · ${inr(monthlyRevenue)} expected per month`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/promotions" className="btn btn-secondary">
            <GraduationCap className="h-4 w-4" />
            <span className="hidden sm:inline">Promote</span>
          </Link>
          <button onClick={openBulkImport} className="btn btn-secondary">
            <Upload className="h-4 w-4" />
            <span className="hidden sm:inline">Bulk import</span>
          </button>
          <button onClick={openAddStudent} className="btn btn-primary">
            <Plus className="h-4 w-4" /> Add student
          </button>
        </div>
      </div>

      {plan && (
        <div className={`card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
          plan.overLimit ? 'border-rose-200 bg-rose-50/60' : ''
        }`}>
          <div className="flex min-w-0 items-center gap-3">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
              plan.overLimit ? 'bg-rose-100 text-rose-700' : 'bg-brand-50 text-brand-700'
            }`}>
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-900">
                {plan.status === 'expired' ? 'Plan expired · Free limit active' : `${plan.label} plan`}
                <span className="ml-2 text-ink-500 tabular">{plan.used} / {plan.limit} students</span>
              </p>
              <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-ink-200">
                <div
                  className={`h-full rounded-full ${
                    plan.overLimit ? 'bg-rose-500' : plan.remaining <= 2 ? 'bg-amber-400' : 'bg-brand-500'
                  }`}
                  style={{ width: `${Math.max(3, Math.min(100, Math.round((plan.used / Math.max(plan.limit, 1)) * 100)))}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-ink-500">
                {plan.overLimit
                  ? 'You are above your plan limit. Existing students are safe; upgrade to add more.'
                  : plan.remaining <= 2
                    ? `${plan.remaining} slot${plan.remaining === 1 ? '' : 's'} left. Left or graduated students free a slot.`
                    : `${plan.remaining} slots available. Siblings each use one slot.`}
              </p>
            </div>
          </div>
          <Link to="/settings#plan" className="btn btn-secondary shrink-0">
            {plan.status === 'active' ? 'Manage plan' : 'Upgrade plan'}
          </Link>
        </div>
      )}

      {reviewCount > 0 && (
        <Link
          to="/setup/review"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900 transition-colors hover:bg-amber-100/70"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">
              {reviewCount} account{reviewCount === 1 ? '' : 's'} need a quick history review
            </span>
            <span className="mt-0.5 block text-sm text-amber-800/80">
              Payments or reminders exist before the current joining date. Confirm the start or mark a leave.
            </span>
          </span>
          <ChevronRight className="mt-1 h-4 w-4 shrink-0" />
        </Link>
      )}

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {TABS.map((item) => (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
                  tab === item.key
                    ? 'bg-ink-900 text-white shadow-sm'
                    : 'border border-ink-200 bg-white text-ink-600 hover:border-ink-300'
                }`}
              >
                {item.label}
                <span className={`ml-1.5 text-xs tabular ${tab === item.key ? 'text-ink-300' : 'text-ink-400'}`}>
                  {counts[item.key]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex items-center gap-2 text-sm text-ink-500">
              <span className="shrink-0">Sort by</span>
              <select
                value={sort.key}
                onChange={(e) => setSort((previous) => ({
                  key: e.target.value as SortKey,
                  dir: previous.key === e.target.value ? previous.dir : 'asc',
                }))}
                aria-label="Sort students by"
                className="input !w-auto min-w-36 !py-2"
              >
                <option value="name">Name</option>
                <option value="joining_date">Joining date</option>
                <option value="monthly_fee">Monthly fee</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => setSort((previous) => ({ ...previous, dir: previous.dir === 'asc' ? 'desc' : 'asc' }))}
              className="btn btn-secondary !px-3"
              aria-label={`Sort ${sort.dir === 'asc' ? 'ascending' : 'descending'}`}
              title={`Currently ${sort.dir === 'asc' ? 'ascending' : 'descending'}`}
            >
              <ArrowUpDown className={`h-4 w-4 ${sort.dir === 'desc' ? 'rotate-180' : ''}`} />
              {sort.dir === 'asc' ? 'Ascending' : 'Descending'}
            </button>
            <div className="relative max-w-sm sm:w-64 lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, class, school..."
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
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="skeleton h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-4 w-1/3" />
                  <div className="skeleton h-3 w-1/4" />
                </div>
                <div className="skeleton h-4 w-16" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-100 text-ink-400">
              <Users className="h-6 w-6" />
            </span>
            <div>
              <p className="font-semibold text-ink-800">
                {query ? 'No matching students' : 'No students here'}
              </p>
              <p className="mt-1 text-sm text-ink-500">
                {query
                  ? `Nothing matches "${query}". Try a different search.`
                  : tab === 'left'
                    ? 'No archived or left accounts.'
                    : 'Add your first student or import a list to get started.'}
              </p>
            </div>
            {!query && tab !== 'left' && (
              <button onClick={openAddStudent} className="btn btn-primary mt-1">
                <Plus className="h-4 w-4" /> Add student
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th><SortButton label="Student" sortKey="name" /></th>
                    <th>Children</th>
                    <th>Status</th>
                    <th><SortButton label="Monthly fee" sortKey="monthly_fee" /></th>
                    <th><SortButton label="Joined" sortKey="joining_date" /></th>
                    <th className="pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((student) => {
                    const status = (student.accountStatus || 'active') as AccountStatus;
                    const schools = [...new Set((student.members || []).map((member) => member.school).filter(Boolean))];
                    return (
                      <tr key={student.id} className="table-row">
                        <td>
                          <Link to={`/students/${student.id}`} className="group/name inline-flex items-center gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                              {student.name?.charAt(0).toUpperCase()}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-ink-900 group-hover/name:text-brand-700">
                                {student.name}
                              </span>
                              <span className="block truncate text-xs text-ink-500">
                                {schools.join(', ') || student.school}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td>
                          <div className="flex max-w-[15rem] flex-wrap gap-1">
                            {(student.members || []).map((member) => (
                              <span key={member.id} className={`badge !px-3.5 !py-1.5 ${MEMBER_TONE[member.status] || MEMBER_TONE.active}`}>
                                {[member.name, member.class_name, member.school, member.board].filter(Boolean).join(' · ')}
                              </span>
                            ))}
                            {(!student.members || student.members.length === 0) && (
                              <span className="badge !px-3.5 !py-1.5 border-ink-200 bg-ink-50 text-ink-700">{student.class_name}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="flex flex-col gap-1">
                            <span className={`badge w-fit ${STATUS_TONE[status]}`}>{status.replace('_', ' ')}</span>
                            {student.reviewStatus === 'needs_review' && (
                              <span className="badge w-fit border-amber-200 bg-amber-50 text-amber-700">
                                <AlertTriangle className="h-3 w-3" /> Review
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="font-semibold text-ink-900 tabular">
                          {inr(student.ledger?.monthlyFee || student.monthly_fee)}
                          {student.ledger && student.ledger.totalDue > 0 && (
                            <p className="text-xs font-medium text-rose-600">{inr(student.ledger.totalDue)} due</p>
                          )}
                        </td>
                        <td className="text-ink-500">{formatDate(student.joining_date)}</td>
                        <td className="pr-5">
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => handleEditStudent(student)}
                              className="btn-icon"
                              aria-label={`Edit ${student.name}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteStudent(student)}
                              disabled={deletingId === student.id}
                              className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Permanently delete ${student.name}`}
                              title="Permanently delete student and related data"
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

            {/* Mobile cards */}
            <ul className="divide-y divide-ink-100 md:hidden">
              {visible.map((student) => {
                const status = (student.accountStatus || 'active') as AccountStatus;
                const schools = [...new Set((student.members || []).map((member) => member.school).filter(Boolean))];
                return (
                  <li key={student.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                        {student.name?.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <Link to={`/students/${student.id}`} className="block truncate font-semibold text-ink-900">
                          {student.name}
                        </Link>
                        <p className="truncate text-xs text-ink-500">{schools.join(', ') || student.school}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <span className={`badge ${STATUS_TONE[status]}`}>{status.replace('_', ' ')}</span>
                          {(student.members || []).slice(0, 3).map((member) => (
                          <span key={member.id} className={`badge !px-3.5 !py-1.5 ${MEMBER_TONE[member.status] || MEMBER_TONE.active}`}>
                              {[member.name, member.class_name, member.school, member.board].filter(Boolean).join(' · ')}
                            </span>
                          ))}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-ink-900 tabular">
                          {inr(student.ledger?.monthlyFee || student.monthly_fee)}
                          <span className="ml-1 font-normal text-ink-400">/month</span>
                          {student.ledger && student.ledger.totalDue > 0 && (
                            <span className="ml-2 font-medium text-rose-600">{inr(student.ledger.totalDue)} due</span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button onClick={() => handleEditStudent(student)} className="btn-icon" aria-label={`Edit ${student.name}`}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteStudent(student)}
                          disabled={deletingId === student.id}
                          className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Permanently delete ${student.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <StudentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={handleSaved}
        onPlanLimit={(rejected, adding) => setPlanDialog({ plan: rejected, adding })}
        student={selectedStudent}
        schoolOptions={schoolOptions}
      />

      <BulkImportModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        onSuccess={handleSaved}
        onPlanLimit={(rejected, adding) => setPlanDialog({ plan: rejected, adding })}
      />

      <PlanLimitDialog
        open={Boolean(planDialog)}
        onClose={() => setPlanDialog(null)}
        plan={planDialog?.plan}
        adding={planDialog?.adding ?? 1}
      />
    </div>
  );
}
