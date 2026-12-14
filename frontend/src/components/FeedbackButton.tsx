import { useCallback, useEffect, useState } from 'react';
import { useAuth, useUser } from '@clerk/clerk-react';
import { useLocation } from 'react-router-dom';
import { MessageSquarePlus, X, Loader2, CheckCircle2, Bug, Lightbulb, HeartHandshake, Inbox } from 'lucide-react';
import { API_URL } from '../lib/api';

const CATEGORIES = [
  { key: 'suggestion', label: 'Suggestion', icon: Lightbulb },
  { key: 'bug', label: 'Something is broken', icon: Bug },
  { key: 'feature', label: 'Feature request', icon: MessageSquarePlus },
  { key: 'other', label: 'Other', icon: HeartHandshake },
] as const;

interface MyFeedback {
  id: string;
  category: string;
  message: string;
  status: string;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
}

export default function FeedbackButton() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'form' | 'history'>('form');
  const [category, setCategory] = useState<string>('suggestion');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [history, setHistory] = useState<MyFeedback[] | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/feedback/mine`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setHistory(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Could not load feedback history', err);
      setHistory([]);
    }
  }, [getToken]);

  useEffect(() => {
    if (open && view === 'history' && history === null) loadHistory();
  }, [open, view, history, loadHistory]);

  const openFeedback = () => {
    setOpen(true);
    setView('form');
    setHistory(null);
  };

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
      setHistory(null);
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
        onClick={openFeedback}
        className="fixed right-4 bottom-20 z-40 inline-flex items-center gap-2 rounded-full bg-ink-900 py-3 pr-4 pl-3 text-sm font-bold text-white shadow-pop transition-transform hover:scale-105 lg:right-6 lg:bottom-6"
        aria-label="Send feedback"
        title="Send feedback"
      >
        <MessageSquarePlus className="h-4.5 w-4.5" />
        Feedback
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/50 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={(event) => event.target === event.currentTarget && close()}
        >
          <div className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-ink-100 px-6 py-5">
              <div>
                <h2 className="font-display text-lg font-bold text-ink-900">
                  {view === 'history' ? 'Your feedback' : 'Send feedback'}
                </h2>
                <p className="text-xs text-ink-500">
                  {view === 'history'
                    ? 'Replies from the team appear here.'
                    : 'We read every message and reply inside the app.'}
                </p>
              </div>
              <button onClick={close} className="btn-icon -mr-2" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-1 border-b border-ink-100 px-4 pt-2">
              {[
                { key: 'form' as const, label: 'Write feedback' },
                { key: 'history' as const, label: 'My feedback' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => { setView(tab.key); setSent(false); }}
                  className={`flex-1 rounded-t-lg px-3 py-2 text-sm font-semibold transition-colors ${
                    view === tab.key
                      ? 'bg-ink-50 text-ink-900'
                      : 'text-ink-500 hover:text-ink-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {view === 'history' ? (
              <div className="max-h-[60vh] space-y-3 overflow-y-auto px-5 py-4">
                {history === null ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-500">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading your messages...
                  </div>
                ) : history.length === 0 ? (
                  <div className="empty-state py-8">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-ink-100 text-ink-400">
                      <Inbox className="h-6 w-6" />
                    </span>
                    <div>
                      <p className="font-semibold text-ink-800">No feedback yet</p>
                      <p className="mt-1 text-sm text-ink-500">Write your first message and we will reply here.</p>
                    </div>
                  </div>
                ) : (
                  history.map((item) => (
                    <article key={item.id} className="rounded-xl border border-ink-100 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="badge border-ink-200 bg-ink-50 text-ink-600">{item.category}</span>
                        <span className={`badge ${
                          item.admin_reply
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}>
                          {item.admin_reply ? 'Replied' : 'Received'}
                        </span>
                        <span className="text-[11px] text-ink-400">
                          {new Date(item.created_at).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <p className="mt-2 text-sm whitespace-pre-wrap text-ink-700">{item.message}</p>
                      {item.admin_reply && (
                        <div className="mt-2 rounded-lg bg-emerald-50 px-3 py-2">
                          <p className="text-[11px] font-bold text-emerald-800">Reply from Tuition Bit</p>
                          <p className="mt-0.5 text-sm whitespace-pre-wrap text-emerald-900">{item.admin_reply}</p>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            ) : sent ? (
              <div className="empty-state px-6 py-10">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </span>
                <div>
                  <p className="font-display text-lg font-bold text-ink-900">Thank you!</p>
                  <p className="mt-1 text-sm text-ink-500">
                    We read every message and will reply here in <strong>My feedback</strong>, usually
                    within a day.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={close} className="btn btn-secondary">Done</button>
                  <button
                    onClick={() => { setView('history'); setSent(false); loadHistory(); }}
                    className="btn btn-primary"
                  >
                    View replies
                  </button>
                </div>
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
