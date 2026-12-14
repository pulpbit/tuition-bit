import { useUser } from '@clerk/clerk-react';
import { X, Check, MessageCircle, Sparkles, ShieldCheck } from 'lucide-react';
import { usePlan } from '../lib/plan';
import { inr } from '../lib/format';
import type { PlanInfo } from '../types';

export const WHATSAPP_NUMBER = '919867003769';
export const WHATSAPP_DISPLAY = '+91 98670 03769';

export const PLAN_FEATURES = [
  'Student records with siblings in one family account',
  'Monthly fee tracking, part payments and receipts',
  'Daily attendance register',
  'Hindi + English WhatsApp fee reminders',
  'Promotion, leave and left tracking each academic year',
];

interface Props {
  open: boolean;
  onClose: () => void;
  /** Plan snapshot returned by the API when the add was rejected. */
  plan?: PlanInfo | null;
  /** How many children the tutor was trying to add. */
  adding?: number;
}

export function upgradeLink(plan: PlanInfo | null, email?: string | null, adding = 1) {
  const needed = Math.max(
    (plan?.used ?? 0) + Math.max(adding, 1),
    (plan?.limit ?? 10) + 1,
  );
  const message = [
    'Hi, I want to upgrade my Tuition Bit plan.',
    `Account: ${email || 'my tutor account'}`,
    `Current plan: ${plan?.label ?? 'Free'} (${plan?.limit ?? 10} students)`,
    `I have ${plan?.used ?? 0} students and need at least ${needed}.`,
  ].join('\n');
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export default function PlanLimitDialog({ open, onClose, plan: rejected, adding = 1 }: Props) {
  const { user } = useUser();
  const { plan: current, catalog } = usePlan();
  const plan = rejected ?? current;
  const email = user?.primaryEmailAddress?.emailAddress ?? null;

  if (!open) return null;

  const limit = plan?.limit ?? 10;
  const used = plan?.used ?? 0;
  const options = catalog.length > 0
    ? catalog.filter((entry) => entry.limit > limit)
    : [
        { key: 'starter' as const, label: 'Starter', price: 199, limit: 30, blurb: 'Up to 30 students' },
        { key: 'growth' as const, label: 'Growth', price: 299, limit: 50, blurb: 'Up to 50 students' },
        { key: 'pro' as const, label: 'Pro', price: 399, limit: 100, blurb: 'Up to 100 students' },
      ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/60 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="plan-limit-title"
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="animate-rise max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white shadow-pop sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h2 id="plan-limit-title" className="font-display text-lg font-bold text-ink-900">
                You have filled your {plan?.label ?? 'Free'} plan
              </h2>
              <p className="text-xs text-ink-500">
                {used} of {limit} students used
                {adding > 1 ? ` · adding ${adding} more` : ''}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="btn-icon -mr-1" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <p className="text-sm text-ink-600">
            Your existing students, payments and reminders are safe — nothing is hidden or deleted.
            To add more children, move to a bigger plan.
          </p>

          <div className="space-y-2">
            {options.map((entry) => (
              <div
                key={entry.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-ink-200 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink-900">{entry.label}</p>
                  <p className="text-xs text-ink-500">{entry.blurb}</p>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-extrabold text-ink-900 tabular">{inr(entry.price)}</p>
                  <p className="text-[11px] text-ink-400">per month</p>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-ink-300 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-ink-900">More than 100 students?</p>
                <p className="text-xs text-ink-500">We will set a custom limit for your academy.</p>
              </div>
              <span className="badge border-brand-200 bg-brand-50 text-brand-700">Custom</span>
            </div>
          </div>

          <ul className="space-y-1.5 rounded-xl bg-ink-50 px-4 py-3">
            {PLAN_FEATURES.slice(0, 3).map((feature) => (
              <li key={feature} className="flex items-start gap-2 text-xs text-ink-600">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                {feature}
              </li>
            ))}
          </ul>

          <a
            href={upgradeLink(plan, email, adding)}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary w-full"
          >
            <MessageCircle className="h-4 w-4" />
            Upgrade on WhatsApp
          </a>

          <p className="flex items-start gap-1.5 text-center text-[11px] leading-relaxed text-ink-400">
            <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" />
            Message {WHATSAPP_DISPLAY}. Plans are switched on manually after payment — usually within a few
            minutes. No card or auto-debit is ever needed.
          </p>
        </div>
      </div>
    </div>
  );
}
