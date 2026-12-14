import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import { Inbox, Loader2, Mail, CheckCircle2, Clock, MessageSquareText, RefreshCw, ShieldAlert } from 'lucide-react';
import { API_URL } from '../lib/api';
import { formatDate } from '../lib/format';
import type { FeedbackItem } from '../types';

const STATUS_TONE: Record<string, string> = {
  new: 'border-amber-200 bg-amber-50 text-amber-700',
  reviewing: 'border-sky-200 bg-sky-50 text-sky-700',
  resolved: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

export default function FeedbackInbox() {
  const { getToken } = useAuth();
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<'all' | 'new' | 'reviewing' | 'resolved'>('all');
  const [updating, setUpdating] = useState<string | null>(null);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const token = await getToken();
      const accessRes = await fetch(`${API_URL}/api/feedback/access`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const access = accessRes.ok ? await accessRes.json() : { isAdmin: false };
      setIsAdmin(Boolean(access.isAdmin));
      if (!access.isAdmin) return;

      const res = await fetch(`${API_URL}/api/feedback`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setItems(await res.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getToken]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((item) => item.status === filter)),
    [items, filter],
  );

  const counts = useMemo(() => ({
    all: items.length,
    new: items.filter((item) => item.status === 'new').length,
    reviewing: items.filter((item) => item.status === 'reviewing').length,
    resolved: items.filter((item) => item.status === 'resolved').length,
  }), [items]);

  const updateStatus = async (item: FeedbackItem, status: FeedbackItem['status']) => {
    setUpdating(item.id);
    try {
      const token = await getToken();
      await fetch(`${API_URL}/api/feedback/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, status } : row)));
    } catch (err) {
      console.error(err);
    } finally {
      setUpdating(null);
    }
  };

  const sendReply = async (item: FeedbackItem) => {
    if (replyText.trim().length < 2) return;
    setReplyBusy(true);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/feedback/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ admin_reply: replyText.trim() }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((row) => (
          row.id === item.id
            ? { ...row, admin_reply: replyText.trim(), status: 'resolved', replied_at: new Date().toISOString() }
            : row
        )));
        setReplyFor(null);
        setReplyText('');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setReplyBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="page space-y-3">
        {Array.from({ length: 3 }).map((_, index) => <div key={index} className="card h-36 w-full" />)}
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="page">
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">Admin inbox</p>
            <p className="mt-1 max-w-sm text-sm text-ink-500">
              This inbox is restricted to platform administrators. Ask an existing admin to add
              your email to the admin list.
            </p>
          </div>
          <Link to="/dashboard" className="btn btn-secondary">Back to dashboard</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="page-title">Feedback inbox</h2>
          <p className="page-subtitle">{items.length} message{items.length === 1 ? '' : 's'} from your tutors.</p>
        </div>
        <button onClick={() => load(true)} disabled={refreshing} className="btn btn-secondary">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'new', 'reviewing', 'resolved'] as const).map((key) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
              filter === key
                ? 'bg-ink-900 text-white shadow-sm'
                : 'border border-ink-200 bg-white text-ink-600 hover:border-ink-300'
            }`}
          >
            {key === 'all' ? 'All' : key[0].toUpperCase() + key.slice(1)}
            <span className={`ml-1.5 text-xs tabular ${filter === key ? 'text-ink-300' : 'text-ink-400'}`}>
              {counts[key]}
            </span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="card empty-state">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            <Inbox className="h-7 w-7" />
          </span>
          <div>
            <p className="font-display text-lg font-bold text-ink-900">No feedback here</p>
            <p className="mt-1 text-sm text-ink-500">New messages will show up automatically.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((item) => (
            <article key={item.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`badge ${STATUS_TONE[item.status] || STATUS_TONE.new}`}>
                      {item.status === 'new' ? <Mail className="h-3 w-3" /> : item.status === 'reviewing' ? <Clock className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                      {item.status}
                    </span>
                    <span className="badge border-ink-200 bg-ink-50 text-ink-600">{item.category}</span>
                    <span className="text-xs text-ink-400">{formatDate(item.created_at)}</span>
                  </div>
                  <p className="mt-3 text-sm whitespace-pre-wrap text-ink-800">{item.message}</p>
                  <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-500">
                    <MessageSquareText className="h-3.5 w-3.5" />
                    {item.user_name || 'Tutor'}
                    {item.user_email ? ` · ${item.user_email}` : ''}
                    {item.page_path ? ` · ${item.page_path}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  {item.status !== 'reviewing' && (
                    <button
                      onClick={() => updateStatus(item, 'reviewing')}
                      disabled={updating === item.id}
                      className="btn btn-secondary !px-3 !py-1.5 !text-xs"
                    >
                      {updating === item.id && <Loader2 className="h-3 w-3 animate-spin" />} Reviewing
                    </button>
                  )}
                  {item.status !== 'resolved' && (
                    <button
                      onClick={() => updateStatus(item, 'resolved')}
                      disabled={updating === item.id}
                      className="btn btn-secondary !px-3 !py-1.5 !text-xs"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Resolve
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setReplyFor(item.id);
                      setReplyText(item.admin_reply ?? '');
                    }}
                    className="btn btn-primary !px-3 !py-1.5 !text-xs"
                  >
                    <MessageSquareText className="h-3 w-3" /> {item.admin_reply ? 'Edit reply' : 'Reply'}
                  </button>
                </div>
              </div>

              {item.admin_reply && replyFor !== item.id && (
                <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2">
                  <p className="text-[11px] font-bold text-emerald-800">Replied to the tutor</p>
                  <p className="mt-0.5 text-sm whitespace-pre-wrap text-emerald-900">{item.admin_reply}</p>
                </div>
              )}

              {replyFor === item.id && (
                <div className="mt-3 rounded-xl border border-ink-200 p-3">
                  <label htmlFor={`reply-${item.id}`} className="label">
                    Reply — the tutor sees this in their app
                  </label>
                  <textarea
                    id={`reply-${item.id}`}
                    value={replyText}
                    onChange={(event) => setReplyText(event.target.value)}
                    rows={3}
                    maxLength={2000}
                    className="input resize-none"
                    placeholder="Thanks for reporting this. We have fixed it in today's update..."
                  />
                  <div className="mt-2 flex justify-end gap-2">
                    <button onClick={() => setReplyFor(null)} className="btn btn-secondary !py-1.5 !text-xs">
                      Cancel
                    </button>
                    <button
                      onClick={() => sendReply(item)}
                      disabled={replyBusy || replyText.trim().length < 2}
                      className="btn btn-primary !py-1.5 !text-xs"
                    >
                      {replyBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      Send reply
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
