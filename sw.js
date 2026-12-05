/* Economic 3 · Service Worker
   - Precaches the app shell for full offline startup.
   - Stale-while-revalidate for same-origin static assets.
   - Network-first with cache fallback for live finance APIs. */

const CACHE_VERSION = 'economic-3-v2';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const API_CACHE = `${CACHE_VERSION}-api`;

const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './logic.js',
  './app.js',
  './manifest.json',
  './icons/icon.svg'
];

const API_HOSTS = new Set([
  'open.er-api.com',
  'api.coingecko.com',
  'api.frankfurter.app'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('economic-3-') && key !== STATIC_CACHE && key !== API_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (API_HOSTS.has(url.hostname)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigationHandler(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event, request));
});

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });

  const refresh = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        return cache.put(request, response.clone()).then(() => response);
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }

  const fresh = await refresh;
  return fresh || offlineResponse('Asset not available offline.', 404);
}

async function navigationHandler(request) {
  const cache = await caches.open(STATIC_CACHE);

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put('./index.html', response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match('./index.html', { ignoreSearch: true });
    return cached || offlineResponse('Economic 3 is offline and the app shell is not cached.', 503);
  }
}

async function networkFirst(request) {
  const cache = await caches.open(API_CACHE);

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    return offlineResponse({ error: 'offline', message: 'No cached data available.' }, 503);
  }
}

function offlineResponse(body, status) {
  const isObject = typeof body === 'object';
  return new Response(isObject ? JSON.stringify(body) : body, {
    status,
    headers: {
      'Content-Type': isObject ? 'application/json' : 'text/plain; charset=utf-8'
    }
  });
}
