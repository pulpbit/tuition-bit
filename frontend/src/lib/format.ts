/** ₹1,23,456 — Indian digit grouping, which is what the app's users expect. */
export function inr(value: number | string | null | undefined): string {
  const n = Number(value || 0);
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

/** Compact form for tight spots: ₹1.2L, ₹45K, ₹980 */
export function inrCompact(value: number | string | null | undefined): string {
  const n = Math.abs(Number(value || 0));
  const sign = n < 0 ? '-' : '';
  if (n >= 1e7) return `${sign}₹${(n / 1e7).toFixed(n >= 1e8 ? 0 : 1)}Cr`;
  if (n >= 1e5) return `${sign}₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)}L`;
  if (n >= 1e3) return `${sign}₹${(n / 1e3).toFixed(0)}K`;
  return `${sign}₹${Math.round(n)}`;
}

export function monthLabel(monthKey: string, opts: { long?: boolean } = {}): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-IN', {
    month: opts.long ? 'long' : 'short',
    ...(opts.long ? { year: 'numeric' } : {}),
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** `2026-10` -> `2026-10` passthrough; `October 2026` -> `2026-10`; empty -> current month. */
export function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function formatWhatsApp(value: string): string {
  const digits = indianMobileDigits(value);
  return digits ? `+91 ${digits}` : '';
}

export function indianMobileDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  const mobile = digits.startsWith('91') && digits.length === 12
    ? digits.slice(2)
    : digits;
  return mobile.slice(0, 10);
}

export function whatsAppLinkNumber(value: string): string {
  const digits = indianMobileDigits(value);
  return digits ? `91${digits}` : '';
}

export function parseISODate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** `30 Nov – 29 Dec` for a billing cycle; falls back to the raw dates. */
export function cycleLabel(startISO: string | null | undefined, endISO: string | null | undefined): string {
  const start = parseISODate(startISO);
  const end = parseISODate(endISO);
  if (!start || !end) return '—';
  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endLabel = end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${startLabel} – ${endLabel}`;
}