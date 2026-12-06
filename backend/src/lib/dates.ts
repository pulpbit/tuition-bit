/** Date helpers shared by the billing ledger and reminder engine.
 *
 * Everything is handled in local time and `YYYY-MM-DD` strings so a billing
 * month never shifts because of a UTC conversion.
 */

const MONTH_NUMBERS: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
}

/** Parse `YYYY-MM-DD` (or an ISO timestamp) into a local date at midnight. */
export function parseDate(value: unknown): Date | null {
  const raw = String(value ?? '').trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    return Number.isNaN(date.getTime()) ? null : date
  }
  // `YYYY-MM` (e.g. a billing key) is treated as the first of the month.
  const monthOnly = /^(\d{4})-(\d{2})$/.exec(raw)
  if (monthOnly) {
    return new Date(Number(monthOnly[1]), Number(monthOnly[2]) - 1, 1)
  }
  return null
}

export function formatDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayDate(): Date {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export function todayISO(): string {
  return formatDate(todayDate())
}

/** `2026-10-01` / `October 2026` / `11/2026` -> `2026-10`. */
export function toMonthKey(value: unknown, fallbackDate?: unknown): string | null {
  const raw = String(value ?? '').trim()

  if (/^\d{4}-\d{2}/.test(raw)) return raw.slice(0, 7)

  const named = /^([A-Za-z]+)\s*[-,'/]?\s*(\d{4})$/.exec(raw)
  if (named) {
    const month = MONTH_NUMBERS[named[1].toLowerCase()]
    if (month) return `${named[2]}-${month}`
  }

  // A bare month name ("August", "August ") uses the payment year.
  const bareMonth = MONTH_NUMBERS[raw.toLowerCase()]
  if (bareMonth) {
    const parsedFallback = parseDate(fallbackDate)
    const year = parsedFallback ? parsedFallback.getFullYear() : new Date().getFullYear()
    return `${year}-${bareMonth}`
  }

  const numeric = /^(\d{1,2})\s*[-,'/ ]\s*(\d{4})$/.exec(raw)
  if (numeric) {
    const month = Number(numeric[1])
    if (month >= 1 && month <= 12) return `${numeric[2]}-${String(month).padStart(2, '0')}`
  }

  const parsedFallback = parseDate(fallbackDate)
  if (parsedFallback) return formatDate(parsedFallback).slice(0, 7)

  return null
}

export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function addMonths(date: Date, months: number): Date {
  const day = date.getDate()
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, lastDay))
  return target
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function monthStart(monthKey: string): Date | null {
  return parseDate(`${monthKey}-01`)
}

/**
 * Advance `months` cycles while keeping the original day of the month.
 *
 * A family that starts on the 24th stays on the 24th: 24 Nov -> 24 Dec -> 24 Jan.
 * When the target month is shorter than the anchor day (the 31st in February)
 * the boundary lands on that month's last day, then returns to the 31st in the
 * next month that has one.
 */
export function addAnchoredMonths(start: Date, months: number): Date {
  const anchorDay = start.getDate()
  const shifted = new Date(start.getFullYear(), start.getMonth() + months, 1)
  const lastDay = new Date(shifted.getFullYear(), shifted.getMonth() + 1, 0).getDate()
  shifted.setDate(Math.min(anchorDay, lastDay))
  return shifted
}

/** `2026-11-24` -> `24 Nov 2026`, for cycle labels. */
export function formatDayMonth(date: Date): string {
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** `30 Nov – 29 Dec` (same year omitted on the first side when unambiguous). */
export function formatCycleRange(start: Date, end: Date): string {
  const sameYear = start.getFullYear() === end.getFullYear()
  const startLabel = sameYear
    ? start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    : formatDayMonth(start)
  return `${startLabel} – ${formatDayMonth(end)}`
}

export function daysBetween(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((utcB - utcA) / 86_400_000)
}

/** Human label used in WhatsApp messages, e.g. "August 2026". */
export function formatMonthLabel(monthKey: string): string {
  const date = monthStart(monthKey)
  if (!date) return monthKey
  return date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}
