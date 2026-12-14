const CACHE_NAME = 'tuition-bit-cache-v3';

// Old builds cached the shell and app bundles without revalidation. Serve the
// network first and keep only a small, fresh fallback so a deploy is visible
// on the next load (stale caches were showing an outdated sign-in page).
const CACHEABLE = ['style', 'script', 'image', 'font'];

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Never intercept auth or API traffic.
  if (request.url.includes('/api/')) return;

  // Navigations always go to the network so a new deploy is picked up.
  if (request.mode === 'navigate') return;

  if (CACHEABLE.includes(request.destination)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});

/* ------------------------------------------------------------------ */
/* Web Push: fee reminders are ready                                   */
/* ------------------------------------------------------------------ */

function readPayload(event) {
  const fallback = {
    title: 'Tuition Bit',
    body: 'Open the app to see your fee reminders.',
    url: '/reminders',
    tag: 'tuition-bit',
  };
  if (!event.data) return fallback;
  try {
    return { ...fallback, ...event.data.json() };
  } catch (error) {
    const text = event.data.text();
    return text ? { ...fallback, body: text } : fallback;
  }
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.tag || 'tuition-bit',
      renotify: true,
      data: { url: payload.url || '/reminders' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/reminders';

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          try {
            await client.navigate(target);
          } catch (error) {
            // Navigation is not always allowed; focusing is enough.
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })()
  );
});
