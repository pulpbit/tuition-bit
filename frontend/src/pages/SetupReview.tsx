import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, Save, ShieldCheck } from 'lucide-react';
import { API_URL } from '../lib/api';
import { formatDate, inr, monthLabel } from '../lib/format';

interface Review {
  student_id: string;
  name: string;
  joining_date: string;
  members: Array<{ id: string; name: string; class_name: string; status: string }>;
  enrollments: Array<{ id: string; start_date: string; end_date?: string | null; monthly_fee: number; review_status: string }>;
  ledger: {
    totalDue: number;
    previousDue: number;
    currentDue: number;
    status: string;
    unpaid: Array<{ monthKey: string; fee: number; status: string }>;
    unappliedPayments: Array<{ id: string; amount: number; billing_period: string; billing_month?: string | null }>;
  };
  evidence: {
    first_payment_month: string | null;
    first_reminder_month: string | null;
    payment_months: string[];
    reminder_months: string[];
  };
}

interface FormState {
  start_date: string;
  monthly_fee: number;
  action: 'confirm' | 'leave' | 'left';
  effective_date: string;
}

export default function SetupReview() {
  const { getToken } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [forms, setForms] = useState<Record<string, FormState>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/setup/reviews`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not load the setup review.');
      const data = await res.json();
      const list: Review[] = data.reviews || [];
      setReviews(list);
      const next: Record<string, FormState> = {};
      for (const review of list) {
        const enrollment = review.enrollments.find((item) => item.review_status === 'needs_review') || review.enrollments[0];
        next[review.student_id] = {
          start_date: enrollment?.start_date || review.joining_date,
          monthly_fee: Number(enrollment?.monthly_fee || 0),
          action: 'confirm',
          effective_date: enrollment?.start_date || review.joining_date,
        };
      }
      setForms(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => { load(); }, [load]);

  const update = (studentId: string, patch: Partial<FormState>) => {
    setForms((prev) => ({ ...prev, [studentId]: { ...prev[studentId], ...patch } }));
  };

  const save = async (review: Review) => {
    const form = forms[review.student_id];
    if (!form) return;
    setSavingId(review.student_id);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/setup/reviews/${review.student_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save this review.');
      setSavedId(review.student_id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="page space-y-3">
        {Array.from({ length: 3 }).map((_, index) => <div key={index} className="card h-48 w-full" />)}
      </div>
    );
  }

  return (
    <div className="page">
      <Link to="/students" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> All students
      </Link>

      <div>
        <h2 className="page-title">Review historical accounts</h2>
        <p className="page-subtitle">
          These accounts have payments or reminders before their current joining date. Confirm the real start, or mark a real leave/left period.
          No payment, reminder or joining date is ever deleted.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {reviews.length === 0 ? (
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">All accounts are confirmed</p>
            <p className="mt-1 text-sm text-ink-500">There is no historical data left to review.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {reviews.map((review) => {
            const form = forms[review.student_id];
            const previewDue = form?.action === 'leave' || form?.action === 'left' ? null : review.ledger.totalDue;
            return (
              <section key={review.student_id} className="card overflow-hidden">
                <div className="border-b border-ink-100 bg-amber-50/60 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        <Link to={`/students/${review.student_id}`} className="font-semibold text-ink-900 hover:text-brand-700">
                          {review.name}
                        </Link>
                      </div>
                      <p className="mt-1 text-xs text-ink-600">
                        Joining date on record: {formatDate(review.joining_date)} · First payment: {review.evidence.first_payment_month ? monthLabel(review.evidence.first_payment_month, { long: true }) : 'none'}
                        {' · '}First reminder: {review.evidence.first_reminder_month ? monthLabel(review.evidence.first_reminder_month, { long: true }) : 'none'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {review.members.map((member) => (
                          <span key={member.id} className="badge border-ink-200 bg-white text-ink-700">
                            {member.name} · {member.class_name}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-xl font-extrabold text-rose-600 tabular">{inr(review.ledger.totalDue)}</p>
                      <p className="text-xs text-ink-500">
                        {review.ledger.previousDue > 0 ? `${inr(review.ledger.previousDue)} previous · ` : ''}
                        {review.ledger.status}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 px-5 py-4 lg:grid-cols-[1fr_1fr_auto]">
                  <div>
                    <label htmlFor={`start-${review.student_id}`} className="label">Billing start date</label>
                    <input
                      id={`start-${review.student_id}`}
                      type="date"
                      value={form?.start_date || ''}
                      onChange={(event) => update(review.student_id, { start_date: event.target.value })}
                      className="input"
                    />
                    <p className="mt-1 text-xs text-ink-400">Leave months inside this block are billed in full if the month already started.</p>
                  </div>
                  <div>
                    <label htmlFor={`fee-${review.student_id}`} className="label">Monthly fee</label>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-ink-400">₹</span>
                      <input
                        id={`fee-${review.student_id}`}
                        type="number"
                        min="0"
                        value={form?.monthly_fee ?? 0}
                        onChange={(event) => update(review.student_id, { monthly_fee: Number(event.target.value) })}
                        className="input pl-7"
                      />
                    </div>
                  </div>
                  <div className="flex items-end">
                    <button onClick={() => save(review)} disabled={savingId === review.student_id} className="btn btn-primary w-full lg:w-auto">
                      {savingId === review.student_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      {savingId === review.student_id ? 'Saving...' : 'Confirm'}
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 border-t border-ink-100 px-5 py-4 sm:grid-cols-2">
                  <div>
                    <span className="label">Was this account really continuous?</span>
                    <div className="flex flex-wrap gap-2">
                      {([
                        ['confirm', 'Yes, continuous'],
                        ['leave', 'It was on leave'],
                        ['left', 'It had left'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => update(review.student_id, { action: key })}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            form?.action === key
                              ? 'border-brand-500 bg-brand-50 text-brand-700'
                              : 'border-ink-200 text-ink-600 hover:border-ink-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {form?.action !== 'confirm' && (
                    <div>
                      <label htmlFor={`effective-${review.student_id}`} className="label">
                        {form?.action === 'leave' ? 'Leave from' : 'Left on'}
                      </label>
                      <input
                        id={`effective-${review.student_id}`}
                        type="date"
                        value={form?.effective_date || ''}
                        onChange={(event) => update(review.student_id, { effective_date: event.target.value })}
                        className="input"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50 px-5 py-3 text-xs text-ink-500">
                  <span>
                    Unpaid months: {review.ledger.unpaid.length ? review.ledger.unpaid.map((cycle) => monthLabel(cycle.monthKey)).join(', ') : 'none'}
                  </span>
                  {review.ledger.unappliedPayments.length > 0 && (
                    <span className="font-semibold text-amber-700">
                      {review.ledger.unappliedPayments.length} payment(s) fall in a non-billable month and are preserved as unapplied.
                    </span>
                  )}
                  {savedId === review.student_id && (
                    <span className="flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                    </span>
                  )}
                  {previewDue !== null && previewDue > 0 && (
                    <span>Current preview: {inr(previewDue)} due</span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
