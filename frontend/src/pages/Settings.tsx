import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, useClerk, useUser } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import {
  BellRing, CheckCircle2, Download, Loader2, MessageCircle, Save, ShieldCheck,
  Sparkles, Trash2, TriangleAlert, Undo2, Bell, BellOff, Send, Smartphone, RotateCcw,
} from 'lucide-react';
import { API_URL } from '../lib/api';
import { formatDate } from '../lib/format';
import { usePlan } from '../lib/plan';
import {
  disablePush, enablePush, isIOS, isStandalone, pushSupported,
} from '../lib/push';
import { PLAN_FEATURES, WHATSAPP_DISPLAY, upgradeLink } from '../components/PlanLimitDialog';
import type { AccountSettings, PushStatus } from '../types';

type Notice = { tone: 'ok' | 'error'; text: string } | null;

const DELAY_OPTIONS = [
  { value: 0, label: 'On the due date', hint: 'The reminder is ready the same day fees fall due.' },
  { value: 1, label: '1 day later', hint: 'Give parents one day before nudging.' },
  { value: 2, label: '2 days later', hint: 'Recommended. Follows the old behaviour.' },
];

const PLACEHOLDERS = [
  { key: '{student}', text: 'Student / family name' },
  { key: '{cycles}', text: 'Months pending, e.g. 24 Nov – 24 Dec' },
  { key: '{total}', text: 'Total pending amount' },
  { key: '{fee}', text: 'Monthly fee' },
  { key: '{tutor}', text: 'Your name from the field above' },
];

function previewTemplate(template: string, tutor: string) {
  return template
    .replace(/\{student\}/g, 'Ayaan Khan')
    .replace(/\{cycles\}/g, '24 Nov 2026 – 24 Dec 2026')
    .replace(/\{total\}/g, '3,000')
    .replace(/\{fee\}/g, '3,000')
    .replace(/\{tutor\}/g, tutor || 'Your name')
    .replace(/^\s*[—–-]\s*$/gm, '');
}

export default function Settings() {
  const { getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const { plan, catalog, refresh: refreshPlan } = usePlan();

  const [settings, setSettings] = useState<AccountSettings | null>(null);
  const [push, setPush] = useState<PushStatus | null>(null);
  const [pushKey, setPushKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice>(null);

  const [displayName, setDisplayName] = useState('');
  const [delay, setDelay] = useState(2);
  const [template, setTemplate] = useState('');
  const [usingDefault, setUsingDefault] = useState(true);
  const [savingReminders, setSavingReminders] = useState(false);

  const [pushBusy, setPushBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);

  const authHeaders = useCallback(async () => {
    const token = await getToken();
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  }, [getToken]);

  const loadSettings = useCallback(async () => {
    try {
      const headers = await authHeaders();
      const [settingsRes, pushRes, keyRes] = await Promise.all([
        fetch(`${API_URL}/api/account/settings`, { headers }),
        fetch(`${API_URL}/api/push/status`, { headers }),
        fetch(`${API_URL}/api/push/key`, { headers }),
      ]);
      if (!settingsRes.ok) throw new Error('Could not load your settings.');
      const data: AccountSettings = await settingsRes.json();
      setSettings(data);
      setDisplayName(data.display_name ?? '');
      setDelay(data.reminder_delay_days);
      setTemplate(data.reminder_template ?? data.default_template);
      setUsingDefault(data.using_default_template);
      if (pushRes.ok) setPush(await pushRes.json());
      if (keyRes.ok) {
        const key = await keyRes.json();
        setPushKey(key.publicKey ?? null);
      }
      await refreshPlan();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not load settings.' });
    } finally {
      setLoading(false);
    }
  }, [authHeaders, refreshPlan]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveReminders = async () => {
    setSavingReminders(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_URL}/api/account/settings`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          display_name: displayName,
          reminder_delay_days: delay,
          reminder_template: usingDefault ? '' : template,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save reminder settings.');
      setSettings(data);
      setUsingDefault(data.using_default_template);
      setTemplate(data.reminder_template ?? data.default_template);
      setNotice({ tone: 'ok', text: 'Reminder settings saved.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save.' });
    } finally {
      setSavingReminders(false);
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      if (push?.subscribed) {
        const endpoint = await disablePush();
        await fetch(`${API_URL}/api/push/unsubscribe`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ endpoint }),
        });
        setPush((prev) => (prev ? { ...prev, subscribed: false, devices: 0 } : prev));
        setNotice({ tone: 'ok', text: 'Notifications turned off on this device.' });
      } else {
        const subscription = await enablePush(pushKey || '');
        const json = subscription.toJSON();
        const res = await fetch(`${API_URL}/api/push/subscribe`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ subscription: json }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not save this device.');
        setPush((prev) => (prev ? { ...prev, subscribed: true, devices: Math.max(1, prev.devices) } : prev));
        setNotice({ tone: 'ok', text: 'Notifications are on. You will be alerted when reminders are ready.' });
      }
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not change notifications.' });
    } finally {
      setPushBusy(false);
    }
  };

  const sendTest = async () => {
    setPushBusy(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_URL}/api/push/test`, { method: 'POST', headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send a test notification.');
      setNotice({ tone: 'ok', text: 'Test notification sent to this device.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not send a test.' });
    } finally {
      setPushBusy(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/api/account/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not prepare your download.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tuition-bit-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice({ tone: 'ok', text: 'Your data file has been downloaded.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not download your data.' });
    } finally {
      setExporting(false);
    }
  };

  const resetData = async () => {
    const typed = window.prompt(
      'This deletes every student, payment, reminder and attendance record but keeps your login. Type RESET to continue.',
    );
    if (typed !== 'RESET') return;
    setResetting(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_URL}/api/account/reset`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirm: 'RESET' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not reset your data.');
      setNotice({ tone: 'ok', text: data.message || 'Your tuition data was deleted.' });
      await loadSettings();
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not reset.' });
    } finally {
      setResetting(false);
    }
  };

  const deleteAccount = async () => {
    const typed = window.prompt(
      'This permanently deletes your account, students, payments and reminders. It cannot be undone. Type DELETE to continue.',
    );
    if (typed !== 'DELETE') return;
    setDeleting(true);
    setNotice(null);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${API_URL}/api/account`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ confirm: 'DELETE' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete your account.');
      window.alert(data.message || 'Your account was deleted.');
      await signOut({ redirectUrl: '/' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete your account.' });
    } finally {
      setDeleting(false);
    }
  };

  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const preview = useMemo(() => previewTemplate(template, displayName), [template, displayName]);

  if (loading) {
    return (
      <div className="page space-y-4">
        {Array.from({ length: 4 }).map((_, index) => <div key={index} className="card h-40" />)}
      </div>
    );
  }

  const expired = plan?.status === 'expired';
  const expiringSoon = plan?.status === 'active' && plan.daysLeft !== null && plan.daysLeft >= 0 && plan.daysLeft <= 7;

  return (
    <div className="page">
      <div>
        <h2 className="page-title">Settings</h2>
        <p className="page-subtitle">Your plan, reminder message, notifications and data.</p>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* ---------------- Plan ---------------- */}
      <section id="plan" className="card scroll-mt-20 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-ink-900">Plan & students</h3>
              <p className="text-xs text-ink-500">
                Students are counted per child. Left or graduated children free a slot.
              </p>
            </div>
          </div>
          <span className={`badge ${
            expired
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : plan?.status === 'active'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-ink-200 bg-ink-50 text-ink-600'
          }`}>
            {expired ? 'Expired' : plan?.status === 'active' ? 'Active' : 'Free'}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-ink-50 px-4 py-3">
            <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Current plan</p>
            <p className="mt-1 font-display text-lg font-extrabold text-ink-900">{plan?.label ?? 'Free'}</p>
            <p className="text-xs text-ink-500">
              {plan && plan.price > 0 ? `₹${plan.price} per month` : 'No charge'}
            </p>
          </div>
          <div className="rounded-xl bg-ink-50 px-4 py-3">
            <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">Students used</p>
            <p className="mt-1 font-display text-lg font-extrabold text-ink-900 tabular">
              {plan?.used ?? 0} / {plan?.limit ?? 10}
            </p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-200">
              <div
                className={`h-full rounded-full ${
                  plan?.overLimit ? 'bg-rose-500' : (plan?.remaining ?? 0) <= 2 ? 'bg-amber-400' : 'bg-brand-500'
                }`}
                style={{ width: `${Math.max(3, Math.min(100, Math.round(((plan?.used ?? 0) / Math.max(plan?.limit ?? 10, 1)) * 100)))}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl bg-ink-50 px-4 py-3">
            <p className="text-[11px] font-semibold tracking-wide text-ink-500 uppercase">
              {plan?.expiresAt ? 'Valid till' : 'Renewal'}
            </p>
            <p className="mt-1 font-display text-lg font-extrabold text-ink-900">
              {plan?.expiresAt ? formatDate(plan.expiresAt) : 'No expiry'}
            </p>
            <p className="text-xs text-ink-500">
              {plan?.status === 'active' && plan.daysLeft !== null
                ? plan.daysLeft >= 0
                  ? `${plan.daysLeft} day${plan.daysLeft === 1 ? '' : 's'} left`
                  : 'Renewal due'
                : 'Upgrade on WhatsApp'}
            </p>
          </div>
        </div>

        {(expiringSoon || expired) && (
          <div className={`mt-4 flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${
            expired ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'
          }`}>
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                {expired ? 'Your plan has expired' : `Your plan renews in ${plan?.daysLeft} day${plan?.daysLeft === 1 ? '' : 's'}`}
              </p>
              <p className="mt-0.5 text-xs">
                {expired
                  ? 'Your account is now on the Free limit of 10 students. Nothing has been deleted — existing students stay visible and editable.'
                  : 'Renew on WhatsApp to keep your higher limit. After the expiry date the Free limit applies.'}
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(catalog.length > 0 ? catalog : []).map((entry) => {
            const current = plan?.status === 'active' && plan.plan === entry.key;
            return (
              <div
                key={entry.key}
                className={`rounded-xl border px-4 py-3 ${
                  current ? 'border-brand-500 bg-brand-50/60' : 'border-ink-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-ink-900">{entry.label}</p>
                  {current && <CheckCircle2 className="h-4 w-4 text-brand-600" />}
                </div>
                <p className="mt-1 font-display text-lg font-extrabold text-ink-900 tabular">
                  {entry.price === 0 ? 'Free' : `₹${entry.price}`}
                </p>
                <p className="text-xs text-ink-500">{entry.blurb}</p>
              </div>
            );
          })}
        </div>

        <ul className="mt-4 space-y-1.5 rounded-xl bg-ink-50 px-4 py-3">
          {PLAN_FEATURES.map((feature) => (
            <li key={feature} className="flex items-start gap-2 text-xs text-ink-600">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              {feature}
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <a
            href={upgradeLink(plan, email)}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary flex-1"
          >
            <MessageCircle className="h-4 w-4" />
            {plan?.status === 'active' ? 'Renew or upgrade on WhatsApp' : 'Upgrade on WhatsApp'}
          </a>
          <span className="self-center text-center text-[11px] text-ink-400">
            Message {WHATSAPP_DISPLAY}. No card, no auto-debit.
          </span>
        </div>
      </section>

      {/* ---------------- Reminders ---------------- */}
      <section id="reminders" className="card scroll-mt-20 p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-700">
            <BellRing className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-ink-900">Reminder message</h3>
            <p className="text-xs text-ink-500">
              One message for everyone. Reminder 2, 3 and so on are labelled automatically.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <label htmlFor="display-name" className="label">Your name in the signature</label>
              <input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                className="input"
                maxLength={80}
                placeholder="e.g. Sir Abdul"
              />
              <p className="mt-1 text-xs text-ink-400">
                Appears where you write {'{tutor}'}. Leave blank to end without a signature.
              </p>
            </div>

            <div>
              <span className="label">When should the reminder appear?</span>
              <div className="space-y-2">
                {DELAY_OPTIONS.map((option) => (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 px-3 py-2.5 transition-all ${
                      delay === option.value
                        ? 'border-brand-500 bg-brand-50/60'
                        : 'border-ink-200 hover:border-ink-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="delay"
                      value={option.value}
                      checked={delay === option.value}
                      onChange={() => setDelay(option.value)}
                      className="mt-0.5 h-4 w-4 accent-brand-600"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-ink-900">{option.label}</span>
                      <span className="block text-xs text-ink-500">{option.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="label mb-0">Message template</span>
              <button
                type="button"
                onClick={() => {
                  setUsingDefault(true);
                  setTemplate(settings?.default_template ?? template);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink-500 hover:text-ink-800"
              >
                <Undo2 className="h-3.5 w-3.5" /> Reset to default
              </button>
            </div>
            <textarea
              value={template}
              onChange={(event) => {
                setTemplate(event.target.value);
                setUsingDefault(false);
              }}
              rows={10}
              maxLength={2000}
              className="input mt-1 resize-y font-mono text-xs leading-relaxed"
              aria-label="Reminder message template"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.text}
                  onClick={() => {
                    setTemplate((value) => `${value}${item.key}`);
                    setUsingDefault(false);
                  }}
                  className="rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 font-mono text-[11px] text-ink-600 hover:border-ink-300"
                >
                  {item.key}
                </button>
              ))}
            </div>
            <p className="mt-1 text-right text-[11px] text-ink-400">
              {usingDefault ? 'Using the default message · ' : ''}
              {template.length}/2000
            </p>

            <div className="mt-2 rounded-xl bg-[#e6ddd4] p-3">
              <p className="mb-1.5 text-[11px] font-semibold text-ink-600">Preview on WhatsApp</p>
              <div className="rounded-lg rounded-tl-none bg-white px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap text-ink-900 shadow-sm">
                {preview || 'Your message will appear here.'}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button onClick={saveReminders} disabled={savingReminders} className="btn btn-primary">
            {savingReminders ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {savingReminders ? 'Saving...' : 'Save reminder settings'}
          </button>
        </div>
      </section>

      {/* ---------------- Notifications ---------------- */}
      <section id="notifications" className="card scroll-mt-20 p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-700">
            <Bell className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-ink-900">Mobile notifications</h3>
            <p className="text-xs text-ink-500">
              Get one alert when new fee reminders are ready — not one per student.
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {!pushSupported() ? (
            <p className="rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">
              This browser does not support notifications. The in-app bell still shows pending reminders.
            </p>
          ) : isIOS() && !isStandalone() ? (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
              On iPhone, add Tuition Bit to your Home Screen first (Share → Add to Home Screen), then open
              it from there to turn on notifications.
            </p>
          ) : null}

          {!push?.configured && (
            <p className="rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-600">
              Notifications are not switched on for the app yet. Your reminders will still appear inside
              the app.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={togglePush}
              disabled={pushBusy || !push?.configured || (isIOS() && !isStandalone())}
              className={`btn ${push?.subscribed ? 'btn-secondary' : 'btn-primary'}`}
            >
              {pushBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : push?.subscribed ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              {push?.subscribed ? 'Turn off on this device' : 'Enable on this device'}
            </button>

            {push?.subscribed && (
              <button onClick={sendTest} disabled={pushBusy} className="btn btn-secondary">
                <Send className="h-4 w-4" /> Send a test
              </button>
            )}

            {push?.subscribed && (
              <span className="text-xs text-ink-500">
                {push.devices} device{push.devices === 1 ? '' : 's'} subscribed
              </span>
            )}
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-ink-200 px-4 py-3">
            <input
              type="checkbox"
              checked={settings?.notify_push ?? true}
              onChange={async (event) => {
                const enabled = event.target.checked;
                setSettings((prev) => (prev ? { ...prev, notify_push: enabled } : prev));
                try {
                  const headers = await authHeaders();
                  await fetch(`${API_URL}/api/account/settings`, {
                    method: 'PATCH',
                    headers,
                    body: JSON.stringify({ notify_push: enabled }),
                  });
                } catch (error) {
                  console.error(error);
                }
              }}
              className="mt-0.5 h-4 w-4 accent-brand-600"
            />
            <span>
              <span className="block text-sm font-semibold text-ink-900">Allow reminder alerts</span>
              <span className="block text-xs text-ink-500">
                Turn this off to keep reminders only inside the app.
              </span>
            </span>
          </label>
        </div>
      </section>

      {/* ---------------- Data ---------------- */}
      <section id="data" className="card scroll-mt-20 p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-ink-900">Your data</h3>
            <p className="text-xs text-ink-500">Download or remove everything at any time.</p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-ink-200 p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-ink-900">
              <Download className="h-4 w-4" /> Download all data
            </p>
            <p className="mt-1 text-xs text-ink-500">
              A JSON file with students, children, fees, payments, attendance, reminders and settings.
            </p>
            <button onClick={exportData} disabled={exporting} className="btn btn-secondary mt-3 w-full">
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {exporting ? 'Preparing...' : 'Download JSON'}
            </button>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-rose-900">
              <Trash2 className="h-4 w-4" /> Delete account
            </p>
            <p className="mt-1 text-xs text-rose-800/80">
              Permanently removes your students, payments, reminders and login. This cannot be undone.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <button onClick={deleteAccount} disabled={deleting} className="btn btn-primary w-full !bg-rose-600 hover:!bg-rose-700">
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? 'Deleting...' : 'Delete my account'}
              </button>
              <button onClick={resetData} disabled={resetting} className="btn btn-secondary w-full !text-xs">
                {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                {resetting ? 'Clearing...' : 'Only clear students & fees (keep my login)'}
              </button>
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-[11px] text-ink-400">
          Questions about your data? WhatsApp {WHATSAPP_DISPLAY}.{' '}
          <Link to="/dashboard" className="font-semibold text-ink-600 underline">Back to dashboard</Link>
        </p>
      </section>
    </div>
  );
}
