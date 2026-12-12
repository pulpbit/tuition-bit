import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Building2, CalendarDays, CheckCircle2, Clock, Mail, MessageSquare,
  ShieldAlert, UserRound, Users, Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { API_URL } from '../../lib/api';
import { formatDate, inr } from '../../lib/format';
import type { AdminTutorDetail as AdminTutorDetailData } from '../../types';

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
      setDetail(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [getToken, id]);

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
              {tutor.plan && (
                <span className="badge border-ink-200 bg-ink-50 text-ink-600">
                  {tutor.plan} · {tutor.billingEngine || 'enrollment'}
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
        <Stat label="Students" value={String(tutor.counts.students)} icon={Users} />
        <Stat label="Active" value={String(tutor.counts.activeStudents)} icon={CheckCircle2} />
        <Stat label="Collected (all time)" value={inr(tutor.counts.collected)} icon={Wallet} />
        <Stat label="Outstanding dues" value={inr(tutor.counts.outstanding ?? 0)} icon={Clock} />
      </div>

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
