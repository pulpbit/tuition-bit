import { useState } from 'react';
import { useAuth, useUser } from '@clerk/clerk-react';
import { useLocation } from 'react-router-dom';
import { MessageSquarePlus, X, Loader2, CheckCircle2, Bug, Lightbulb, HeartHandshake } from 'lucide-react';
import { API_URL } from '../lib/api';

const CATEGORIES = [
  { key: 'suggestion', label: 'Suggestion', icon: Lightbulb },
  { key: 'bug', label: 'Something is broken', icon: Bug },
  { key: 'feature', label: 'Feature request', icon: MessageSquarePlus },
  { key: 'other', label: 'Other', icon: HeartHandshake },
] as const;

export default function FeedbackButton() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>('suggestion');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          category,
          message,
          page_path: location.pathname,
          user_email: user?.primaryEmailAddress?.emailAddress ?? '',
          user_name: user?.fullName ?? user?.firstName ?? '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send feedback.');
      setSent(true);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  };

  const close = () => {
    setOpen(false);
    setSent(false);
    setError(null);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-20 z-40 grid h-12 w-12 place-items-center rounded-full bg-ink-900 text-white shadow-pop transition-transform hover:scale-105 lg:right-6 lg:bottom-6"
        aria-label="Send feedback"
        title="Send feedback"
      >
        <MessageSquarePlus className="h-5 w-5" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(event) => event.target === event.currentTarget && close()}
        >
          <div className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink-900">Send feedback</h2>
                <p className="text-xs text-ink-500">Suggestions, bugs, anything.</p>
              </div>
              <button onClick={close} className="btn-icon -mr-2" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {sent ? (
              <div className="empty-state px-6 py-10">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </span>
                <div>
                  <p className="font-display text-lg font-bold text-ink-900">Thank you!</p>
                  <p className="mt-1 text-sm text-ink-500">Your feedback has been sent to the admin inbox.</p>
                </div>
                <button onClick={close} className="btn btn-primary mt-1">Done</button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-5 px-6 py-5">
                {error && (
                  <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                    {error}
                  </div>
                )}

                <div>
                  <span className="label">What is this about?</span>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES.map((item) => {
                      const Icon = item.icon;
                      const active = category === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setCategory(item.key)}
                          aria-pressed={active}
                          className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2.5 text-left text-sm font-semibold transition-all ${
                            active
                              ? 'border-brand-500 bg-brand-50 text-brand-700'
                              : 'border-ink-200 text-ink-600 hover:border-ink-300'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label htmlFor="feedback-message" className="label">Your message</label>
                  <textarea
                    id="feedback-message"
                    required
                    rows={5}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Tell us what to improve..."
                    className="input resize-none"
                    maxLength={4000}
                  />
                  <p className="mt-1.5 text-right text-xs text-ink-400">{message.length}/4000</p>
                </div>

                <div className="flex gap-3">
                  <button type="button" onClick={close} className="btn btn-secondary flex-1">Cancel</button>
                  <button type="submit" disabled={sending || message.trim().length < 3} className="btn btn-primary flex-1">
                    {sending && <Loader2 className="h-4 w-4 animate-spin" />}
                    {sending ? 'Sending...' : 'Send feedback'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
