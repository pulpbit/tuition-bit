import { useState } from 'react';
import { X, Check, Send, Loader2, PartyPopper } from 'lucide-react';
import { API_URL } from '../../lib/api';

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
  token: string;
  onClose: () => void;
  onComplete: () => void;
}

export default function SendAllModal({ reminders, token, onClose, onComplete }: SendAllModalProps) {
  const [queue] = useState<Reminder[]>([...reminders]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(false);

  const current = queue[currentIndex];
  const advance = () => {
    if (currentIndex < queue.length - 1) {
      setShowConfirm(false);
      setCurrentIndex((i) => i + 1);
    } else {
      setShowConfirm(false);
      setCompleted(true);
      onComplete();
    }
  };

  const openCurrent = () => {
    const number = current?.whatsapp?.replace(/[^0-9]/g, '') || '';
    if (!number) return;
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(current.message)}`, '_blank');
    setShowConfirm(true);
  };

  const handleYes = async () => {
    setLoading(true);
    try {
      await fetch(`${API_URL}/api/reminders/${current.id}/sent`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
    advance();
  };

  const handleClose = () => {
    if (!completed && currentIndex > 0) onComplete();
    onClose();
  };

  if (completed) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/50 p-4 backdrop-blur-sm">
        <div className="animate-rise w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-pop">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50">
            <PartyPopper className="h-6 w-6 text-emerald-600" />
          </span>
          <p className="mt-4 font-display text-lg font-bold text-ink-900">All caught up</p>
          <p className="mt-1 text-sm text-ink-500">
            Processed {queue.length} reminder{queue.length !== 1 ? 's' : ''}.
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
      <div className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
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
              <div className="mt-6 flex gap-3">
                <button onClick={advance} className="btn btn-secondary flex-1">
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