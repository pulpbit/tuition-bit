import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import {
  Send, XCircle, ChevronDown, ChevronUp, Check, Loader2, MessageSquareText, AlertTriangle,
} from 'lucide-react';
import { redirectWhatsAppMessage } from '../../lib/whatsapp';
import {
  clearPendingSend, readPendingSend, rememberPendingSend, resolveReminder,
} from '../../lib/reminders';

interface Reminder {
  id: string;
  student_name: string;
  whatsapp: string;
  message: string;
  reminder_number: number;
  created_at: string;
  status: string;
}

interface ReminderCardProps {
  reminder: Reminder;
  onHandled: (id: string) => void;
}

export default function ReminderCard({ reminder, onHandled }: ReminderCardProps) {
  const { getToken } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [sentLoading, setSentLoading] = useState(false);
  const [dismissLoading, setDismissLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const isFirst = reminder.reminder_number === 1;
  const tone = isFirst
    ? 'border-amber-200 bg-amber-50 text-amber-700'
    : 'border-rose-200 bg-rose-50 text-rose-700';

  // If the tab was reloaded while the tutor was inside WhatsApp, bring the
  // "Did you send it?" prompt back so the reminder can still be marked sent.
  useEffect(() => {
    const pending = readPendingSend();
    if (pending && pending.id === reminder.id) {
      setShowConfirm(true);
    }
  }, [reminder.id]);

  const handleSend = () => {
    setSendError(null);
    setConfirmError(null);
    // Open the window inside the tap so browsers do not block the popup.
    const popup = window.open('about:blank', '_blank');
    const opened = redirectWhatsAppMessage(popup, reminder.whatsapp, reminder.message);
    if (!opened) {
      setSendError('Could not open WhatsApp. Allow pop-ups for this site and try again.');
      return;
    }
    rememberPendingSend(reminder.id, reminder.student_name);
    setShowConfirm(true);
  };

  const markSent = async () => {
    setSentLoading(true);
    setConfirmError(null);
    try {
      const result = await resolveReminder(getToken, reminder.id, 'sent');
      if (!result.ok) {
        setConfirmError(result.error || 'Could not mark this reminder as sent. Please try again.');
        return;
      }
      clearPendingSend(reminder.id);
      setShowConfirm(false);
      onHandled(reminder.id);
    } finally {
      setSentLoading(false);
    }
  };

  const notSent = () => {
    if (sentLoading) return;
    clearPendingSend(reminder.id);
    setConfirmError(null);
    setShowConfirm(false);
  };

  const handleDismiss = async () => {
    setDismissLoading(true);
    setSendError(null);
    try {
      const result = await resolveReminder(getToken, reminder.id, 'dismiss');
      if (!result.ok) {
        setSendError(result.error || 'Could not dismiss this reminder. Please try again.');
        return;
      }
      clearPendingSend(reminder.id);
      setShowConfirm(false);
      onHandled(reminder.id);
    } finally {
      setDismissLoading(false);
    }
  };

  return (
    <div className="card overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border text-xs font-bold ${tone}`}>
            R{reminder.reminder_number}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-ink-900">{reminder.student_name}</h3>
                <p className="mt-0.5 text-xs text-ink-500">
                  {new Date(reminder.created_at).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                  {reminder.whatsapp ? ` · +${reminder.whatsapp.replace(/\D/g, '')}` : ' · no WhatsApp number'}
                </p>
              </div>
              <button
                onClick={() => setExpanded((v) => !v)}
                className="btn-icon shrink-0"
                aria-label={expanded ? 'Hide message' : 'Show message'}
                aria-expanded={expanded}
              >
                {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            </div>

            {expanded ? (
              <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-ink-200 bg-ink-50 p-4 text-sm leading-relaxed whitespace-pre-wrap text-ink-700">
                {reminder.message}
              </div>
            ) : (
              <p className="mt-2 line-clamp-2 text-sm text-ink-500">{reminder.message}</p>
            )}

            {sendError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{sendError}</span>
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                onClick={handleSend}
                disabled={sentLoading || dismissLoading || !reminder.whatsapp}
                className="btn btn-primary flex-1"
              >
                {sentLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send on WhatsApp
              </button>
              <button
                onClick={handleDismiss}
                disabled={dismissLoading || sentLoading}
                className="btn btn-secondary"
              >
                {dismissLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                Dismiss
              </button>
            </div>
          </div>
        </div>
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm reminder sent"
            className="animate-rise w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-pop"
          >
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50">
              <MessageSquareText className="h-6 w-6 text-emerald-600" />
            </span>
            <p className="mt-4 font-semibold text-ink-900">Did you send the message?</p>
            <p className="mt-1 text-sm text-ink-500">
              Marking it sent removes it from your pending list.
            </p>
            {confirmError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-left text-sm font-medium text-rose-700"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{confirmError}</span>
              </div>
            )}
            <div className="mt-6 flex gap-3">
              <button onClick={notSent} disabled={sentLoading} className="btn btn-secondary flex-1">
                No
              </button>
              <button onClick={markSent} disabled={sentLoading} className="btn btn-primary flex-1">
                {sentLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {sentLoading ? 'Saving...' : 'Yes, sent'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
