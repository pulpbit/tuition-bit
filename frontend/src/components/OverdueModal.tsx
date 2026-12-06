import { useState } from 'react';
import { Link } from 'react-router-dom';
import { X, BellRing, Loader2, AlertTriangle, CheckCircle2, Send } from 'lucide-react';
import { API_URL } from '../lib/api';
import { inr } from '../lib/format';
import { redirectWhatsAppMessage } from '../lib/whatsapp';
import type { FeeRow } from '../types';

interface OverdueModalProps {
  rows: FeeRow[];
  token: string;
  onClose: () => void;
  onChanged: () => void;
  loading?: boolean;
  error?: string | null;
}

export default function OverdueModal({ rows, token, onClose, onChanged, loading, error: loadError }: OverdueModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [created, setCreated] = useState<Record<string, number>>({});
  const [bulkDone, setBulkDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remind = async (row: FeeRow, openWhatsApp: boolean) => {
    const whatsappWindow = openWhatsApp ? window.open('about:blank', '_blank') : null;
    setBusyId(row.student_id);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/students/${row.student_id}/reminders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create a reminder.');
      setCreated((prev) => ({ ...prev, [row.student_id]: Number(data.reminder_number || 1) }));
      if (openWhatsApp) {
        if (!data.whatsapp) {
          whatsappWindow?.close();
          setError('Reminder created, but no WhatsApp number is saved for this family.');
        } else if (!redirectWhatsAppMessage(whatsappWindow, data.whatsapp, data.message || '')) {
          setError('Reminder created, but the WhatsApp window was blocked. Allow popups and try again.');
        }
      }
      onChanged();
    } catch (err) {
      whatsappWindow?.close();
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  };

  const remindAll = async () => {
    setBulkBusy(true);
    setError(null);
    let count = 0;
    for (const row of rows) {
      try {
        const res = await fetch(`${API_URL}/api/students/${row.student_id}/reminders`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setCreated((prev) => ({ ...prev, [row.student_id]: Number(data.reminder_number || 1) }));
          count++;
        }
      } catch {
        // Keep going; the per-row button can retry.
      }
    }
    setBulkBusy(false);
    setBulkDone(true);
    if (count > 0) onChanged();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="animate-rise flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-ink-900">Overdue students</h2>
              <p className="text-xs text-ink-500">
                {rows.length} account{rows.length === 1 ? '' : 's'} with a past-due month
              </p>
            </div>
          </div>
          <button onClick={onClose} className="btn-icon" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {(error || loadError) && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error || loadError}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading overdue students...
            </div>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-500">No overdue students. Everything is on track.</div>
          ) : null}

          {bulkDone && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              Reminders are ready. Open the Reminders page to send them on WhatsApp.
            </div>
          )}

          <div className="space-y-3">
            {rows.map((row) => (
              <div key={row.student_id} className="rounded-xl border border-ink-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/students/${row.student_id}`} className="font-semibold text-ink-900 hover:text-brand-700">
                      {row.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {row.class_name} · {row.member_count} child{row.member_count === 1 ? '' : 'ren'}
                      {row.account_status !== 'active' ? ` · ${row.account_status.replace('_', ' ')}` : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {row.unpaid_cycles.map((cycle) => (
                        <span key={cycle.key} className="badge border-rose-200 bg-rose-50 text-rose-700">
                          {cycle.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-lg font-extrabold text-rose-600 tabular">{inr(row.due_amount)}</p>
                    <p className="text-xs text-ink-500">
                      {row.previous_due > 0 ? `${inr(row.previous_due)} previous` : 'current dues'}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-ink-100 pt-3">
                  <span className="text-xs text-ink-500">
                    {created[row.student_id]
                      ? `Reminder R${created[row.student_id]} created`
                      : row.reminder_count
                        ? `${row.reminder_count} reminder${row.reminder_count === 1 ? '' : 's'} sent so far`
                        : 'No reminders yet'}
                  </span>
                  <button
                    onClick={() => remind(row, true)}
                    disabled={busyId === row.student_id || bulkBusy}
                    className="btn btn-primary !px-3 !py-1.5 !text-xs"
                  >
                    {busyId === row.student_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Remind
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 bg-ink-50 px-5 py-4 sm:px-6">
          <Link to="/reminders" className="text-sm font-semibold text-brand-700 hover:text-brand-800">
            Open reminders
          </Link>
          <div className="flex gap-2">
            <button onClick={onClose} className="btn btn-secondary">Close</button>
            <button onClick={remindAll} disabled={bulkBusy || rows.length === 0} className="btn btn-primary">
              {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
              {bulkBusy ? 'Creating...' : 'Remind all'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
