import { Hono } from 'hono'
import { getAuth } from '@hono/clerk-auth'
import { pushConfigured, sendPushToTutor } from '../lib/push'

type Bindings = {
  DB: any
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

const push = new Hono<{ Bindings: Bindings }>()

const tutorOf = (c: any): string => {
  const auth = getAuth(c)
  return auth!.orgId || auth!.userId!
}

push.get('/key', (c) => {
  return c.json({
    configured: pushConfigured(c.env),
    publicKey: String(c.env.VAPID_PUBLIC_KEY || '').trim() || null,
  })
})

push.get('/status', async (c) => {
  const tutorId = tutorOf(c)
  const row = await c.env.DB.prepare(
    'SELECT COUNT(*) AS c FROM push_subscriptions WHERE tutor_id = ?',
  ).bind(tutorId).first()
  const settings = await c.env.DB.prepare(
    'SELECT notify_push FROM tutor_settings WHERE tutor_id = ?',
  ).bind(tutorId).first().catch(() => null)

  return c.json({
    configured: pushConfigured(c.env),
    subscribed: Number((row as any)?.c || 0) > 0,
    devices: Number((row as any)?.c || 0),
    enabled: Number((settings as any)?.notify_push ?? 1) !== 0,
  })
})

push.post('/subscribe', async (c) => {
  const tutorId = tutorOf(c)
  const body = await c.req.json().catch(() => ({}))
  const subscription = body.subscription || body
  const endpoint = String(subscription?.endpoint || '').trim()
  const p256dh = String(subscription?.keys?.p256dh || '').trim()
  const auth = String(subscription?.keys?.auth || '').trim()

  if (!endpoint.startsWith('https://') || !p256dh || !auth) {
    return c.json({ error: 'A valid push subscription is required.' }, 400)
  }

  const userAgent = String(body.user_agent || c.req.header('User-Agent') || '').slice(0, 300)
  const id = (globalThis as any).crypto.randomUUID()

  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, tutor_id, endpoint, p256dh, auth, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       tutor_id = excluded.tutor_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent,
       last_seen_at = CURRENT_TIMESTAMP`,
  ).bind(id, tutorId, endpoint, p256dh, auth, userAgent || null).run()

  return c.json({ message: 'Notifications enabled on this device.' })
})

push.post('/unsubscribe', async (c) => {
  const tutorId = tutorOf(c)
  const body = await c.req.json().catch(() => ({}))
  const endpoint = String(body.endpoint || '').trim()

  if (endpoint) {
    await c.env.DB.prepare(
      'DELETE FROM push_subscriptions WHERE tutor_id = ? AND endpoint = ?',
    ).bind(tutorId, endpoint).run()
  } else {
    await c.env.DB.prepare(
      'DELETE FROM push_subscriptions WHERE tutor_id = ?',
    ).bind(tutorId).run()
  }

  return c.json({ message: 'Notifications disabled on this device.' })
})

push.post('/test', async (c) => {
  const tutorId = tutorOf(c)
  if (!pushConfigured(c.env)) {
    return c.json({ error: 'Notifications are not configured on the server yet.' }, 503)
  }

  const result = await sendPushToTutor(
    c.env,
    tutorId,
    {
      title: 'Tuition Bit notifications are on',
      body: 'You will get a notification here when fee reminders are ready.',
      url: '/settings',
      tag: 'tuition-bit-test',
    },
    { force: true },
  )

  if (result.sent === 0) {
    return c.json({ error: 'No subscribed device could be reached. Enable notifications on this device first.' }, 400)
  }

  return c.json({ message: 'Test notification sent.', sent: result.sent })
})

export default push
