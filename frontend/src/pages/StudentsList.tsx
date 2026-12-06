import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Plus, Search, Pencil, Trash2, Upload, Users, X, ArrowUpDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { API_URL } from '../lib/api';
import { inr, formatDate } from '../lib/format';
import type { Student } from '../types';
import StudentModal from '../components/StudentModal';
import BulkImportModal from '../components/BulkImportModal';

type SortKey = 'name' | 'monthly_fee' | 'joining_date';

export default function StudentsList() {
  const { getToken } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setStudents(await res.json());
    } catch (err) {
      console.error('Failed to fetch students', err);
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? students.filter((s) =>
          [s.name, s.class_name, s.school, s.board, s.whatsapp]
            .filter(Boolean)
            .some((field) => field?.toLowerCase().includes(q)),
        )
      : students;

    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === 'name') return a.name.localeCompare(b.name) * dir;
      if (sort.key === 'monthly_fee') return (Number(a.monthly_fee) - Number(b.monthly_fee)) * dir;
      return String(a.joining_date).localeCompare(String(b.joining_date)) * dir;
    });
  }, [students, query, sort]);

  const monthlyRevenue = students.reduce((sum, s) => sum + Number(s.monthly_fee || 0), 0);

  const toggleSort = (key: SortKey) =>
    setSort((prev) => ({ key, dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc' }));

  const handleEditStudent = (student: Student) => {
    setSelectedStudent(student);
    setIsModalOpen(true);
  };

  const handleDeleteStudent = async (student: Student) => {
    if (
      !window.confirm(
        `Delete ${student.name}?\n\nThis also removes their payment history and attendance records. This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/students/${student.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchStudents();
      } else {
        const data = await res.json().catch(() => ({}));
        window.alert(data.error || 'Failed to delete student.');
      }
    } catch (err) {
      console.error(err);
      window.alert('Something went wrong. Please try again.');
    }
  };

  const SortButton = ({ label, sortKey }: { label: string; sortKey: SortKey }) => (
    <button
      onClick={() => toggleSort(sortKey)}
      className="inline-flex items-center gap-1 transition-colors hover:text-ink-800"
    >
      {label}
      <ArrowUpDown
        className={`h-3 w-3 ${sort.key === sortKey ? 'opacity-100' : 'opacity-30'}`}
      />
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
              : `${students.length} student${students.length === 1 ? '' : 's'} · ${inr(monthlyRevenue)} expected per month`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setIsBulkOpen(true)} className="btn btn-secondary">
            <Upload className="h-4 w-4" />
            <span className="hidden sm:inline">Bulk import</span>
          </button>
          <button
            onClick={() => {
              setSelectedStudent(null);
              setIsModalOpen(true);
            }}
            className="btn btn-primary"
          >
            <Plus className="h-4 w-4" /> Add student
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        {/* Search */}
        <div className="border-b border-ink-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, class, school..."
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
                {query ? 'No matching students' : 'No students yet'}
              </p>
              <p className="mt-1 text-sm text-ink-500">
                {query
                  ? `Nothing matches "${query}". Try a different search.`
                  : 'Add your first student or import a list to get started.'}
              </p>
            </div>
            {!query && (
              <button onClick={() => setIsModalOpen(true)} className="btn btn-primary mt-1">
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
                    <th>Class</th>
                    <th><SortButton label="Monthly fee" sortKey="monthly_fee" /></th>
                    <th><SortButton label="Joined" sortKey="joining_date" /></th>
                    <th className="pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((student) => (
                    <tr key={student.id} className="table-row">
                      <td>
                        <Link
                          to={`/students/${student.id}`}
                          className="group/name inline-flex items-center gap-3"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                            {student.name?.charAt(0).toUpperCase()}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-ink-900 group-hover/name:text-brand-700">
                              {student.name}
                            </span>
                            <span className="block truncate text-xs text-ink-500">{student.school}</span>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <span className="badge border-ink-200 bg-ink-50 text-ink-700">{student.class_name}</span>
                      </td>
                      <td className="font-semibold text-ink-900 tabular">{inr(student.monthly_fee)}</td>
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
                            className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Delete ${student.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-ink-100 md:hidden">
              {visible.map((student) => (
                <li key={student.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                      {student.name?.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        to={`/students/${student.id}`}
                        className="block truncate font-semibold text-ink-900"
                      >
                        {student.name}
                      </Link>
                      <p className="truncate text-xs text-ink-500">
                        {student.class_name} · {student.school}
                      </p>
                      <p className="mt-1.5 text-sm font-semibold text-ink-900 tabular">
                        {inr(student.monthly_fee)}
                        <span className="ml-1 font-normal text-ink-400">/month</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        onClick={() => handleEditStudent(student)}
                        className="btn-icon"
                        aria-label={`Edit ${student.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteStudent(student)}
                        className="btn-icon hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Delete ${student.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <StudentModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchStudents}
        student={selectedStudent}
      />

      <BulkImportModal
        isOpen={isBulkOpen}
        onClose={() => setIsBulkOpen(false)}
        onSuccess={fetchStudents}
      />
    </div>
  );
}