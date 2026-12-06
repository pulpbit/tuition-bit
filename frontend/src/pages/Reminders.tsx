import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Send, Inbox, RefreshCw } from 'lucide-react';
import { API_URL } from '../lib/api';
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
  const [token, setToken] = useState<string>('');

  useEffect(() => {
    getToken().then((t) => {
      if (t) setToken(t);
    });
  }, [getToken]);

  const fetchReminders = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const t = await getToken();
        const res = await fetch(`${API_URL}/api/reminders`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (res.ok) setReminders(await res.json());
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getToken],
  );

  useEffect(() => {
    fetchReminders();
  }, [fetchReminders]);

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
            <ReminderCard key={r.id} reminder={r} token={token} onUpdate={() => fetchReminders(true)} />
          ))}
        </div>
      )}

      {sendAllOpen && (
        <SendAllModal
          reminders={reminders}
          token={token}
          onClose={() => setSendAllOpen(false)}
          onComplete={() => fetchReminders(true)}
        />
      )}
    </div>
  );
}