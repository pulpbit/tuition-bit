import { useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { X, Check, Send, Loader2, PartyPopper, AlertTriangle } from 'lucide-react';
import { redirectWhatsAppMessage } from '../../lib/whatsapp';
import { clearPendingSend, resolveReminder } from '../../lib/reminders';

interface Reminder {
  id: string;
  student_name: string;
  whatsapp: string;
  message: string;
  reminder_number: number;
  created_at: string;
  status: string;
}

interface SendAllModalProps {
  reminders: Reminder[];
  onClose: () => void;
  onComplete: () => void;
  onHandled: (id: string) => void;
}

export default function SendAllModal({ reminders, onClose, onComplete, onHandled }: SendAllModalProps) {
  const { getToken } = useAuth();
  const [queue] = useState<Reminder[]>([...reminders]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [handledCount, setHandledCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const current = queue[currentIndex];
  const advance = () => {
    setConfirmError(null);
    setError(null);
    if (currentIndex < queue.length - 1) {
      setShowConfirm(false);
      setCurrentIndex((i) => i + 1);
    } else {
      setShowConfirm(false);
      setCompleted(true);
    }
  };

  const openCurrent = () => {
    if (!current) return;
    setError(null);
    setConfirmError(null);
    // Open the window inside the tap so browsers do not block the popup.
    const popup = window.open('about:blank', '_blank');
    const opened = redirectWhatsAppMessage(popup, current.whatsapp, current.message);
    if (!opened) {
      setError('Could not open WhatsApp. Allow pop-ups for this site and try again.');
      return;
    }
    setShowConfirm(true);
  };

  const handleYes = async () => {
    if (!current) return;
    setLoading(true);
    setConfirmError(null);
    try {
      const result = await resolveReminder(getToken, current.id, 'sent');
      if (!result.ok) {
        setConfirmError(result.error || 'Could not mark this reminder as sent. Please try again.');
        return;
      }
      clearPendingSend(current.id);
      setHandledCount((n) => n + 1);
      onHandled(current.id);
      advance();
    } finally {
      setLoading(false);
    }
  };

  const skipCurrent = () => {
    if (loading) return;
    setConfirmError(null);
    advance();
  };

  const handleClose = () => {
    if (!completed && handledCount > 0) onComplete();
    onClose();
  };

  if (completed) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/50 p-4 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Send all reminders finished"
          className="animate-rise w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-pop"
        >
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50">
            <PartyPopper className="h-6 w-6 text-emerald-600" />
          </span>
          <p className="mt-4 font-display text-lg font-bold text-ink-900">All caught up</p>
          <p className="mt-1 text-sm text-ink-500">
            {handledCount > 0
              ? `Marked ${handledCount} reminder${handledCount !== 1 ? 's' : ''} as sent.`
              : 'Reviewed every reminder in this list.'}
          </p>
          <button onClick={handleClose} className="btn btn-primary mt-6 w-full">
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send all reminders"
        className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink-900">Send all reminders</h2>
            <p className="text-xs text-ink-500">One student at a time</p>
          </div>
          <button onClick={handleClose} className="btn-icon" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Progress */}
        <div className="px-5 pt-5">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-500">
            <span>
              {currentIndex + 1} of {queue.length}
            </span>
            <span className="tabular">{Math.round((currentIndex / queue.length) * 100)}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-200">
            <div
              className="h-full rounded-full bg-brand-600 transition-[width] duration-300"
              style={{ width: `${(currentIndex / queue.length) * 100}%` }}
            />
          </div>
        </div>

        <div className="p-5">
          {showConfirm ? (
            <div className="py-4 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50">
                {loading ? (
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                ) : (
                  <Check className="h-6 w-6 text-emerald-600" />
                )}
              </span>
              <p className="mt-4 font-semibold text-ink-900">Message sent to {current?.student_name}?</p>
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
                <button onClick={skipCurrent} disabled={loading} className="btn btn-secondary flex-1">
                  No
                </button>
                <button onClick={handleYes} disabled={loading} className="btn btn-primary flex-1">
                  {loading ? 'Saving...' : 'Yes, sent'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-ink-200 bg-ink-50 p-4">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-ink-900">{current?.student_name}</span>
                  <span className="badge shrink-0 border-amber-200 bg-amber-50 text-amber-700">
                    R{current?.reminder_number}
                  </span>
                </div>
                <p className="mt-1 text-sm text-ink-500">
                  {current?.whatsapp ? `+${current.whatsapp.replace(/\D/g, '')}` : 'No WhatsApp number on file'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="mt-4 flex gap-3">
                <button
                  onClick={openCurrent}
                  disabled={!current?.whatsapp}
                  className="btn btn-primary flex-1"
                >
                  <Send className="h-4 w-4" /> Open WhatsApp
                </button>
                <button onClick={advance} className="btn btn-secondary">
                  Skip
                </button>
              </div>
            </>
          )}
        </div>

        <div className="border-t border-ink-100 bg-ink-50 px-5 py-4">
          <div className="flex flex-wrap gap-1.5">
            {queue.map((r, i) => (
              <span
                key={r.id}
                className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold ${
                  i < currentIndex
                    ? 'bg-emerald-100 text-emerald-700'
                    : i === currentIndex
                      ? 'bg-brand-100 text-brand-700 ring-2 ring-brand-400'
                      : 'bg-ink-200 text-ink-500'
                }`}
              >
                {i < currentIndex ? <Check className="h-3 w-3" /> : i + 1}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
