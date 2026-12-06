import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/clerk-react';
import {
  Calendar, Check, X, MinusCircle, Users, Save, CalendarDays,
} from 'lucide-react';
import { API_URL } from '../lib/api';
import { formatDate } from '../lib/format';
import type { AttendanceRow } from '../types';

type Status = 'present' | 'absent' | null;

export default function Attendance() {
  const { getToken } = useAuth();
  const today = new Date().toISOString().split('T')[0];
  const [date, setDate] = useState(today);
  const [students, setStudents] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    setSavedAt(null);
    setSaveError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/attendance?date=${date}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setStudents(
          data.map((s: AttendanceRow) => ({
            ...s,
            status: (s.status === 'present' || s.status === 'absent' ? s.status : null) as Status,
          })),
        );
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [date, getToken]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  const setStatus = (studentId: string, status: Status) => {
    setSavedAt(null);
    setStudents((prev) =>
      prev.map((s) => (s.student_id === studentId ? { ...s, status: s.status === status ? null : status } : s)),
    );
  };

  const markAllPresent = () => {
    setSavedAt(null);
    setStudents((prev) => prev.map((s) => ({ ...s, status: 'present' as Status })));
  };

  const clearAll = () => {
    setSavedAt(null);
    setStudents((prev) => prev.map((s) => ({ ...s, status: null })));
  };

  const saveAttendance = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          date,
          records: students.map((s) => ({ student_id: s.student_id, status: s.status })),
        }),
      });
      if (res.ok) {
        setSavedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
      } else {
        const data = await res.json().catch(() => ({}));
        setSaveError(data.error || 'Could not save attendance.');
      }
    } catch (err) {
      console.error(err);
      setSaveError('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const summary = useMemo(
    () => ({
      present: students.filter((s) => s.status === 'present').length,
      absent: students.filter((s) => s.status === 'absent').length,
      unmarked: students.filter((s) => s.status === null).length,
    }),
    [students],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.name?.toLowerCase().includes(q) || s.class_name?.toLowerCase().includes(q));
  }, [students, query]);

  const marked = summary.present + summary.absent;

  return (
    <div className="page">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="page-title">Attendance</h2>
          <p className="page-subtitle">Mark the daily register, then save it once.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Calendar className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Attendance date"
              className="input pl-10 sm:w-48"
            />
          </div>
          {date !== today && (
            <button onClick={() => setDate(today)} className="btn btn-secondary">
              Today
            </button>
          )}
        </div>
      </div>

      {/* Summary */}
      <section className="grid gap-4 sm:grid-cols-4">
        <div className="card flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink-100 text-ink-600">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Students</p>
            <p className="font-display text-xl font-bold text-ink-900 tabular">
              {loading ? '—' : students.length}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <Check className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Present</p>
            <p className="font-display text-xl font-bold text-emerald-600 tabular">
              {loading ? '—' : summary.present}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600">
            <X className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Absent</p>
            <p className="font-display text-xl font-bold text-rose-600 tabular">
              {loading ? '—' : summary.absent}
            </p>
          </div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
            <MinusCircle className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Unmarked</p>
            <p className="font-display text-xl font-bold text-amber-600 tabular">
              {loading ? '—' : summary.unmarked}
            </p>
          </div>
        </div>
      </section>

      {/* Progress */}
      {!loading && students.length > 0 && (
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
              style={{ width: `${(marked / students.length) * 100}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-ink-500 tabular">
            {marked}/{students.length} marked
          </span>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-ink-900">{formatDate(date)}</h3>
            {savedAt && (
              <p className="mt-0.5 text-xs font-medium text-emerald-600">Saved at {savedAt}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search..."
              aria-label="Search students"
              className="input sm:w-48"
            />
            <button onClick={markAllPresent} className="btn btn-secondary btn-sm">
              All present
            </button>
            <button onClick={clearAll} className="btn btn-ghost btn-sm">
              Clear
            </button>
          </div>
        </div>

        {saveError && (
          <div role="alert" className="border-b border-rose-100 bg-rose-50 px-5 py-3 text-sm font-medium text-rose-700">
            {saveError}
          </div>
        )}

        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-100 text-ink-400">
              <CalendarDays className="h-6 w-6" />
            </span>
            <div>
              <p className="font-semibold text-ink-800">
                {students.length === 0 ? 'No students to mark' : 'No matches'}
              </p>
              <p className="mt-1 text-sm text-ink-500">
                {students.length === 0
                  ? 'Add students first, then come back to mark attendance.'
                  : `Nothing matches "${query}".`}
              </p>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {visible.map((s) => (
              <li key={s.student_id} className="flex items-center gap-3 p-4 transition-colors hover:bg-ink-50/70">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                  {s.name?.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink-900">{s.name}</span>
                  <span className="block truncate text-xs text-ink-500">{s.class_name}</span>
                </span>

                <div className="flex shrink-0 gap-2">
                  <button
                    onClick={() => setStatus(s.student_id, 'present')}
                    aria-label={`Mark ${s.name} present`}
                    aria-pressed={s.status === 'present'}
                    className={`flex h-10 w-14 items-center justify-center rounded-xl border-2 transition-all ${
                      s.status === 'present'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-600'
                        : 'border-ink-200 text-ink-300 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-500'
                    }`}
                  >
                    <Check className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => setStatus(s.student_id, 'absent')}
                    aria-label={`Mark ${s.name} absent`}
                    aria-pressed={s.status === 'absent'}
                    className={`flex h-10 w-14 items-center justify-center rounded-xl border-2 transition-all ${
                      s.status === 'absent'
                        ? 'border-rose-500 bg-rose-50 text-rose-600'
                        : 'border-ink-200 text-ink-300 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-500'
                    }`}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {students.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 bg-ink-50 p-4">
            <p className="text-sm text-ink-500">
              {summary.unmarked > 0
                ? `${summary.unmarked} student${summary.unmarked === 1 ? '' : 's'} still unmarked.`
                : 'Everyone is marked.'}
            </p>
            <button onClick={saveAttendance} disabled={saving} className="btn btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save attendance'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}