import { buildPushPayload } from '@block65/webcrypto-web-push'
import type { PushMessage, PushSubscription, VapidKeys } from '@block65/webcrypto-web-push'

type PushEnv = {
  DB: any
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

export interface PushPayload {
  title: string
  body: string
  url?: string
  tag?: string
}

export function pushConfigured(env: PushEnv): boolean {
  return Boolean(
    String(env.VAPID_PUBLIC_KEY || '').trim()
    && String(env.VAPID_PRIVATE_KEY || '').trim(),
  )
}

function vapidFor(env: PushEnv): VapidKeys {
  return {
    subject: String(env.VAPID_SUBJECT || 'mailto:abdulsayed56@gmail.com').trim(),
    publicKey: String(env.VAPID_PUBLIC_KEY || '').trim(),
    privateKey: String(env.VAPID_PRIVATE_KEY || '').trim(),
  }
}

/**
 * Send one notification to every subscribed device for a tutor.
 * Stale endpoints (404/410) are removed so they do not slow future sends.
 */
export async function sendPushToTutor(
  env: PushEnv,
  tutorId: string,
  payload: PushPayload,
  options: { force?: boolean } = {},
): Promise<{ sent: number; failed: number; configured: boolean }> {
  if (!pushConfigured(env)) {
    return { sent: 0, failed: 0, configured: false }
  }

  if (!options.force) {
    const settings = await env.DB.prepare(
      'SELECT notify_push FROM tutor_settings WHERE tutor_id = ?',
    ).bind(tutorId).first().catch(() => null)
    if (settings && Number(settings.notify_push ?? 1) === 0) {
      return { sent: 0, failed: 0, configured: true }
    }
  }

  const rows = await env.DB.prepare(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE tutor_id = ?',
  ).bind(tutorId).all().catch(() => ({ results: [] }))

  let sent = 0
  let failed = 0

  for (const row of (rows.results || []) as any[]) {
    const subscription: PushSubscription = {
      endpoint: String(row.endpoint),
      expirationTime: null,
      keys: {
        p256dh: String(row.p256dh),
        auth: String(row.auth),
      },
    }

    try {
      const message: PushMessage = {
        data: JSON.stringify({
          title: payload.title,
          body: payload.body,
          url: payload.url || '/reminders',
          tag: payload.tag || 'tuition-bit',
        }),
        options: { ttl: 86_400 },
      }
      const request = await buildPushPayload(message, subscription, vapidFor(env))
      const response = await fetch(subscription.endpoint, request as RequestInit)

      if (response.status === 404 || response.status === 410) {
        await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(row.id).run()
        continue
      }
      if (response.ok) {
        sent++
        await env.DB.prepare(
          'UPDATE push_subscriptions SET last_seen_at = CURRENT_TIMESTAMP WHERE id = ?',
        ).bind(row.id).run().catch(() => {})
      } else {
        failed++
        console.error('Push send failed', response.status, await response.text().catch(() => ''))
      }
    } catch (error) {
      failed++
      console.error('Push send error', error)
    }
  }

  return { sent, failed, configured: true }
}
