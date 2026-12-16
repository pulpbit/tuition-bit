import { API_URL } from './api';

export type ReminderAction = 'sent' | 'dismiss';

export interface ReminderActionResult {
  ok: boolean;
  error?: string;
}

/**
 * Marks a reminder sent or dismissed using a fresh Clerk token.
 *
 * The tutor often spends more than a minute inside WhatsApp before coming back,
 * so the token must be requested right before the request instead of being
 * cached on the page. A 404 means the reminder is no longer available for this
 * workspace (already handled or removed), which is not an error for the caller.
 */
export async function resolveReminder(
  getToken: () => Promise<string | null>,
  reminderId: string,
  action: ReminderAction,
): Promise<ReminderActionResult> {
  let token: string | null = null;
  try {
    token = await getToken();
  } catch {
    token = null;
  }
  if (!token) {
    return { ok: false, error: 'Your sign-in expired. Please refresh the page and try again.' };
  }

  try {
    const res = await fetch(`${API_URL}/api/reminders/${reminderId}/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok || res.status === 404) return { ok: true };
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      return { ok: false, error: 'Your sign-in expired. Please refresh the page and try again.' };
    }
    return {
      ok: false,
      error: data.error || 'Could not update this reminder. Please try again.',
    };
  } catch {
    return { ok: false, error: 'No internet connection. The reminder was not updated.' };
  }
}

/**
 * Remembers which reminder was opened in WhatsApp so the "Did you send it?"
 * prompt survives the browser reloading or discarding the tab during the
 * WhatsApp handoff. Stored in sessionStorage, so it is gone when the tab closes.
 */
const PENDING_SEND_KEY = 'tuition-bit:pending-reminder-send';
const PENDING_SEND_TTL_MS = 10 * 60 * 1000;

interface PendingSend {
  id: string;
  studentName: string;
  at: number;
}

export function rememberPendingSend(id: string, studentName: string): void {
  try {
    sessionStorage.setItem(PENDING_SEND_KEY, JSON.stringify({ id, studentName, at: Date.now() }));
  } catch {
    // Storage can be unavailable (private mode / full quota); the prompt just
    // relies on in-memory state in that case.
  }
}

export function readPendingSend(): PendingSend | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SEND_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSend>;
    if (!parsed || typeof parsed.id !== 'string') return null;
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > PENDING_SEND_TTL_MS) {
      sessionStorage.removeItem(PENDING_SEND_KEY);
      return null;
    }
    return {
      id: parsed.id,
      studentName: typeof parsed.studentName === 'string' ? parsed.studentName : '',
      at: parsed.at,
    };
  } catch {
    return null;
  }
}

export function clearPendingSend(id?: string): void {
  try {
    if (id) {
      const current = readPendingSend();
      if (current && current.id !== id) return;
    }
    sessionStorage.removeItem(PENDING_SEND_KEY);
  } catch {
    // Ignore storage failures.
  }
}

/** Lets the sidebar badge refresh as soon as a reminder is handled. */
export const REMINDERS_CHANGED_EVENT = 'tuition-bit:reminders-changed';

export function notifyRemindersChanged(): void {
  window.dispatchEvent(new Event(REMINDERS_CHANGED_EVENT));
}
