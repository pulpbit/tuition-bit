import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import { ArrowLeft, GraduationCap, Loader2, CheckCircle2, ArrowRight, Users, AlertTriangle } from 'lucide-react';
import { API_URL } from '../lib/api';
import { inr } from '../lib/format';
import { isPlanLimitError } from '../lib/plan';
import PlanLimitDialog from '../components/PlanLimitDialog';
import type { PlanInfo } from '../types';

interface PreviewMember {
  id: string;
  name: string;
  class_name: string;
  status: string;
  next_class: string;
}

interface PreviewAccount {
  student_id: string;
  name: string;
  school: string;
  account_status: string;
  monthly_fee: number;
  current_classes: string;
  review_status: string;
  members: PreviewMember[];
}

interface MemberChoice {
  action: 'promote' | 'left' | 'graduated';
  new_class: string;
}

function defaultEffectiveDate() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString().slice(0, 10);
}

export default function PromotionWizard() {
  const { getToken } = useAuth();
  const [effectiveDate, setEffectiveDate] = useState(defaultEffectiveDate);
  const [accounts, setAccounts] = useState<PreviewAccount[]>([]);
  const [choices, setChoices] = useState<Record<string, { monthly_fee: number; members: Record<string, MemberChoice> }>>({});
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any | null>(null);
  const [planBlock, setPlanBlock] = useState<{ plan: PlanInfo; adding: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/promotions/preview?effective_date=${effectiveDate}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not load the promotion preview.');
      const data = await res.json();
      const list: PreviewAccount[] = data.accounts || [];
      setAccounts(list);
      const next: Record<string, { monthly_fee: number; members: Record<string, MemberChoice> }> = {};
      for (const account of list) {
        const members: Record<string, MemberChoice> = {};
        for (const member of account.members) {
          members[member.id] = {
            action: member.class_name.toLowerCase().includes('graduat') ? 'graduated' : 'promote',
            new_class: member.next_class || member.class_name,
          };
        }
        next[account.student_id] = { monthly_fee: account.monthly_fee, members };
      }
      setChoices(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, [effectiveDate, getToken]);

  useEffect(() => { load(); }, [load]);

  const summary = useMemo(() => {
    let promote = 0;
    let left = 0;
    let graduated = 0;
    let continuing = 0;
    let closing = 0;
    let revenue = 0;

    for (const account of accounts) {
      const choice = choices[account.student_id];
      if (!choice) continue;
      let active = 0;
      for (const member of account.members) {
        const memberChoice = choice.members[member.id];
        if (!memberChoice) continue;
        if (memberChoice.action === 'left') left++;
        else if (memberChoice.action === 'graduated' || memberChoice.new_class.toLowerCase() === 'graduated') graduated++;
        else {
          promote++;
          active++;
        }
      }
      if (active > 0) {
        continuing++;
        revenue += Number(choice.monthly_fee || 0);
      } else {
        closing++;
      }
    }

    return { promote, left, graduated, continuing, closing, revenue };
  }, [accounts, choices]);

  const setMember = (studentId: string, memberId: string, patch: Partial<MemberChoice>) => {
    setChoices((prev) => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        members: {
          ...prev[studentId]?.members,
          [memberId]: { ...prev[studentId]?.members?.[memberId], ...patch } as MemberChoice,
        },
      },
    }));
  };

  const setFee = (studentId: string, fee: number) => {
    setChoices((prev) => ({ ...prev, [studentId]: { ...prev[studentId], monthly_fee: fee } }));
  };

  const apply = async () => {
    if (!window.confirm(`Apply promotion from ${effectiveDate}? Past dues stay unchanged.`)) return;
    setApplying(true);
    setError(null);
    try {
      const token = await getToken();
      const payload = {
        effective_date: effectiveDate,
        note: 'Bulk promotion',
        accounts: accounts.map((account) => ({
          student_id: account.student_id,
          monthly_fee: choices[account.student_id]?.monthly_fee ?? account.monthly_fee,
          members: account.members.map((member) => ({
            id: member.id,
            ...(choices[account.student_id]?.members?.[member.id] || { action: 'promote', new_class: member.next_class }),
          })),
        })),
      };
      const res = await fetch(`${API_URL}/api/promotions/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isPlanLimitError(data)) {
          setPlanBlock({ plan: data.plan, adding: Number(data.adding || 1) });
        }
        throw new Error(data.error || 'Could not apply the promotion.');
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setApplying(false);
    }
  };

  if (result) {
    return (
      <div className="page">
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </span>
          <div>
            <p className="font-display text-xl font-bold text-ink-900">Promotion applied</p>
            <p className="mt-1 text-sm text-ink-500">
              {result.summary?.promoted || 0} children promoted, {result.summary?.graduated || 0} graduated,{' '}
              {result.summary?.left || 0} marked left. {result.summary?.accountsContinued || 0} accounts continue.
            </p>
          </div>
          <div className="flex gap-2">
            <Link to="/students" className="btn btn-primary">Back to students</Link>
            <Link to="/fees" className="btn btn-secondary">Check fees</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <Link to="/students" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> All students
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="page-title">Promote students</h2>
          <p className="page-subtitle">Move every child to the next standard, mark leavers, and update fees in one batch.</p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label htmlFor="promotion-date" className="label">Effective date</label>
            <input
              id="promotion-date"
              type="date"
              value={effectiveDate}
              onChange={(event) => setEffectiveDate(event.target.value)}
              className="input"
            />
          </div>
          <button onClick={load} disabled={loading} className="btn btn-secondary">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
            Reload
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Promoting</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-ink-900 tabular">{summary.promote}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Graduating</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-amber-600 tabular">{summary.graduated}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Leaving</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-rose-600 tabular">{summary.left}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold tracking-wide text-ink-500 uppercase">Next month revenue</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700 tabular">{inr(summary.revenue)}</p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => <div key={index} className="card h-40 w-full" />)}
        </div>
      ) : accounts.length === 0 ? (
        <div className="card empty-state">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ink-100 text-ink-400">
            <GraduationCap className="h-6 w-6" />
          </span>
          <div>
            <p className="font-semibold text-ink-800">No active accounts</p>
            <p className="mt-1 text-sm text-ink-500">Add students or resume an account first.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.map((account) => {
            const choice = choices[account.student_id];
            return (
              <section key={account.student_id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link to={`/students/${account.student_id}`} className="font-semibold text-ink-900 hover:text-brand-700">
                      {account.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-ink-500">{account.school}</p>
                    {account.review_status === 'needs_review' && (
                      <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-600">
                        <AlertTriangle className="h-3 w-3" /> Needs historical review
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor={`fee-${account.student_id}`} className="label">Monthly fee</label>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-semibold text-ink-400">₹</span>
                      <input
                        id={`fee-${account.student_id}`}
                        type="number"
                        min="0"
                        value={choice?.monthly_fee ?? account.monthly_fee}
                        onChange={(event) => setFee(account.student_id, Number(event.target.value))}
                        className="input w-32 pl-7"
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {account.members.map((member) => {
                    const memberChoice = choice?.members?.[member.id];
                    return (
                      <div key={member.id} className="flex flex-col gap-2 rounded-xl bg-ink-50 p-3 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-ink-900">{member.name}</p>
                          <p className="text-xs text-ink-500">
                            Currently {member.class_name}
                            {member.status !== 'active' ? ` · ${member.status}` : ''}
                          </p>
                        </div>
                        <select
                          value={memberChoice?.action || 'promote'}
                          onChange={(event) => setMember(account.student_id, member.id, { action: event.target.value as MemberChoice['action'] })}
                          className="input w-full sm:w-36"
                          aria-label={`Action for ${member.name}`}
                        >
                          <option value="promote">Promote</option>
                          <option value="left">Left</option>
                          <option value="graduated">Graduated</option>
                        </select>
                        {(memberChoice?.action || 'promote') === 'promote' && (
                          <div className="flex items-center gap-1.5">
                            <ArrowRight className="h-4 w-4 shrink-0 text-ink-400" />
                            <input
                              value={memberChoice?.new_class || ''}
                              onChange={(event) => setMember(account.student_id, member.id, { new_class: event.target.value })}
                              placeholder={member.next_class}
                              className="input w-full sm:w-32"
                              aria-label={`New class for ${member.name}`}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-white/95 p-4 shadow-pop backdrop-blur lg:bottom-6">
        <p className="text-sm text-ink-600">
          <strong>{summary.continuing}</strong> accounts continue, <strong>{summary.closing}</strong> close. Past dues are untouched.
        </p>
        <button onClick={apply} disabled={applying || accounts.length === 0} className="btn btn-primary">
          {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />}
          {applying ? 'Applying...' : 'Apply promotion'}
        </button>
      </div>

      <PlanLimitDialog
        open={planBlock !== null}
        onClose={() => setPlanBlock(null)}
        plan={planBlock?.plan ?? null}
        adding={planBlock?.adding ?? 1}
      />
    </div>
  );
}
