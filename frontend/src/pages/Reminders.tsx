import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Send, Inbox, RefreshCw, AlertTriangle } from 'lucide-react';
import { API_URL } from '../lib/api';
import { clearPendingSend, notifyRemindersChanged, readPendingSend } from '../lib/reminders';
import ReminderCard from '../components/reminders/ReminderCard';
import SendAllModal from '../components/reminders/SendAllModal';

interface Reminder {
  id: string;
  student_name: string;
  whatsapp: string;
  message: string;
  reminder_number: number;
  created_at: string;
  status: string;
}

export default function Reminders() {
  const { getToken } = useAuth();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sendAllOpen, setSendAllOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastFocusRefresh = useRef(0);
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const fetchReminders = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const t = await getTokenRef.current();
        if (!t) throw new Error('Not signed in');
        const res = await fetch(`${API_URL}/api/reminders`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (!res.ok) throw new Error(`Request failed with ${res.status}`);
        const data = (await res.json()) as Reminder[];
        setReminders(data);
        setError(null);
        // Drop a stale handoff marker once its reminder is no longer pending.
        const pending = readPendingSend();
        if (pending && !data.some((r) => r.id === pending.id)) clearPendingSend();
      } catch (err) {
        console.error(err);
        if (!silent) setError('Could not load reminders. Check your connection and try again.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    fetchReminders();
  }, [fetchReminders]);

  // When the tutor comes back from WhatsApp, pick up anything already handled
  // so the list never shows a reminder that is done.
  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefresh.current < 1500) return;
      lastFocusRefresh.current = now;
      fetchReminders(true);
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
    };
  }, [fetchReminders]);

  // Clear the reminder from the list immediately, then resync quietly.
  const handleHandled = useCallback(
    (id: string) => {
      setReminders((prev) => prev.filter((r) => r.id !== id));
      setError(null);
      notifyRemindersChanged();
      fetchReminders(true);
    },
    [fetchReminders],
  );

  const sendable = reminders.filter((r) => r.whatsapp).length;

  return (
    <div className="page">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="page-title">Fee reminders</h2>
          <p className="page-subtitle">
            {loading
              ? 'Loading reminders...'
              : reminders.length === 0
                ? 'New reminders are generated automatically every morning.'
                : `${reminders.length} pending · ${sendable} with a WhatsApp number`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchReminders(true)}
            disabled={refreshing || loading}
            className="btn btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          {reminders.length > 1 && (
            <button onClick={() => setSendAllOpen(true)} className="btn btn-primary">
              <Send className="h-4 w-4" /> Send all
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <button
            onClick={() => fetchReminders()}
            className="shrink-0 rounded-lg px-2 py-0.5 text-sm font-semibold text-rose-700 underline underline-offset-2 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card h-36 w-full" />
          ))}
        </div>
      ) : reminders.length === 0 ? (
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-500">
            <Inbox className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">Nothing to chase</p>
            <p className="mt-1 max-w-sm text-sm text-ink-500">
              No reminders are pending right now. New ones appear automatically when fees fall due.
            </p>
          </div>
          <button onClick={() => fetchReminders(true)} className="btn btn-secondary mt-1">
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Check again
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {reminders.map((r) => (
            <ReminderCard key={r.id} reminder={r} onHandled={handleHandled} />
          ))}
        </div>
      )}

      {sendAllOpen && (
        <SendAllModal
          reminders={reminders}
          onClose={() => setSendAllOpen(false)}
          onComplete={() => fetchReminders(true)}
          onHandled={handleHandled}
        />
      )}
    </div>
  );
}
