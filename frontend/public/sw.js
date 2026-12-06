const CACHE_NAME = 'tuition-bit-cache-v2';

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
