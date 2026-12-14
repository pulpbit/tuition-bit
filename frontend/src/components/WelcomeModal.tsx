import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import {
  ArrowRight, BellRing, CheckCircle2, Download, Smartphone, Users, Wallet, X,
} from 'lucide-react';
import { API_URL } from '../lib/api';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const STORAGE_KEY = 'tuitionbit:welcome-seen';

const steps = [
  {
    icon: Users,
    title: 'Add each family once',
    text: 'Create a family account, then add every child with their own class and school. Siblings stay together; each child uses one plan slot.',
  },
  {
    icon: Wallet,
    title: 'Track fees monthly',
    text: 'Every child gets a monthly cycle from the joining date. Record part payments any time and the pending amount updates itself.',
  },
  {
    icon: BellRing,
    title: 'Send the reminder in one tap',
    text: 'Reminders are already written in Hindi and English with the right months and total. Forward them on WhatsApp.',
  },
];

export default function WelcomeModal() {
  const { getToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === '1') {
      return;
    }

    (async () => {
      try {
        const token = await getToken();
        const response = await fetch(`${API_URL}/api/account/settings`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && !data.onboarding_completed_at) setOpen(true);
      } catch (error) {
        console.error('Could not load onboarding state', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getToken]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const installHint = useMemo(() => {
    if (typeof navigator === 'undefined') return 'Open your browser menu and tap “Add to Home Screen”.';
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua)) {
      return 'On iPhone: open this page in Safari, tap Share, then “Add to Home Screen”.';
    }
    if (/Android/i.test(ua)) {
      return 'On Android: open the Chrome menu (⋮) and tap “Add to Home screen”.';
    }
    return 'On a computer: click the install icon in the address bar, or open the browser menu → “Install Tuition Bit”.';
  }, []);

  const finish = async () => {
    setSaving(true);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Private mode can block storage; the server flag still applies.
    }
    try {
      const token = await getToken();
      await fetch(`${API_URL}/api/account/onboarding/complete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      console.error('Could not save onboarding state', error);
    } finally {
      setSaving(false);
      setOpen(false);
    }
  };

  if (!open) return null;

  const last = step === steps.length;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-ink-950/70 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="animate-rise max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white shadow-pop sm:rounded-3xl">
        <div className="relative bg-gradient-to-br from-brand-500 to-brand-700 px-6 pt-7 pb-6 text-white">
          <button
            onClick={finish}
            className="absolute top-3 right-3 rounded-lg p-1.5 text-white/70 hover:bg-white/15 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
          <p className="text-[11px] font-bold tracking-wider text-brand-100 uppercase">
            {last ? 'You are ready' : `Step ${step + 1} of ${steps.length + 1}`}
          </p>
          <h2 id="welcome-title" className="mt-1 font-display text-2xl font-extrabold">
            {last ? 'Keep Tuition Bit on your phone' : 'Welcome to Tuition Bit'}
          </h2>
          <p className="mt-1 text-sm text-brand-50/90">
            {last
              ? 'It works like an app, even without downloading anything from a store.'
              : 'Three things to know before you start. It takes a minute.'}
          </p>
        </div>

        <div className="px-6 py-6">
          {!last ? (
            <div className="space-y-4">
              {steps.map((item, index) => {
                const Icon = item.icon;
                const active = index === step;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => setStep(index)}
                    className={`flex w-full items-start gap-3 rounded-2xl border-2 p-3 text-left transition-all ${
                      active ? 'border-brand-500 bg-brand-50/60' : 'border-ink-100 hover:border-ink-200'
                    }`}
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                      active ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-500'
                    }`}>
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-ink-900">{item.title}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-ink-500">{item.text}</span>
                    </span>
                  </button>
                );
              })}

              <div className="flex gap-3 pt-1">
                <button type="button" onClick={finish} className="btn btn-secondary flex-1" disabled={saving}>
                  Skip
                </button>
                <button
                  type="button"
                  onClick={() => setStep((value) => Math.min(value + 1, steps.length))}
                  className="btn btn-primary flex-1"
                >
                  Next <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-ink-50 p-4">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-brand-700 shadow-sm">
                    <Smartphone className="h-4.5 w-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink-900">Add to Home Screen</p>
                    <p className="mt-1 text-xs leading-relaxed text-ink-600">{installHint}</p>
                  </div>
                </div>
              </div>

              {installPrompt && (
                <button
                  type="button"
                  onClick={async () => {
                    await installPrompt.prompt();
                    setInstallPrompt(null);
                  }}
                  className="btn btn-secondary w-full"
                >
                  <Download className="h-4 w-4" /> Install now
                </button>
              )}

              <ul className="space-y-2">
                {[
                  'Free plan includes 10 students — no card needed.',
                  'Plans are upgraded on WhatsApp, never auto-charged.',
                  'You can download or delete all your data from Settings.',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2 text-xs text-ink-600">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    {line}
                  </li>
                ))}
              </ul>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="btn btn-secondary flex-1"
                  disabled={saving}
                >
                  Back
                </button>
                <button type="button" onClick={finish} className="btn btn-primary flex-1" disabled={saving}>
                  {saving ? 'Saving...' : 'Start using Tuition Bit'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
