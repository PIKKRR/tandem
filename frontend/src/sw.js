/* Tandem · Service Worker (Workbox injectManifest) */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

self.skipWaiting();
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// La app shell se sirve desde caché cuando no hay red.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/api/, /^\/admin/, /^\/ws/, /^\/static/],
  }),
);

// Nunca cachear respuestas privadas de la API.
registerRoute(({ url }) => url.pathname.startsWith('/api/'), new NetworkOnly());

// Contenido estático versionado.
registerRoute(
  ({ request }) => ['style', 'script', 'font'].includes(request.destination),
  new StaleWhileRevalidate({ cacheName: 'tandem-static' }),
);
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: 'tandem-images',
    plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 })],
  }),
);
registerRoute(
  ({ url }) => url.pathname.startsWith('/icons/'),
  new CacheFirst({
    cacheName: 'tandem-icons',
    plugins: [new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 })],
  }),
);

// ── Web Push nativo ──────────────────────────────────────────
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Tandem', body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'Tandem';
  const data = payload.data || {};
  const url = data.url || '/agenda';
  const occurrenceId = data.occurrenceId || data.occurrence_id || null;
  const actions = Array.isArray(data.actions) ? data.actions : [];

  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/badge-96.png',
    tag: payload.tag || (occurrenceId ? `occurrence-${occurrenceId}` : 'tandem'),
    renotify: Boolean(payload.renotify),
    data: { ...data, url },
    actions,
    requireInteraction: false,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const occurrenceId = data.occurrenceId || data.occurrence_id;
  let target = data.url || '/agenda';
  if (occurrenceId) {
    if (event.action === 'snooze') target = `/agenda?occurrence=${occurrenceId}&action=snooze`;
    else if (event.action === 'complete') target = `/agenda?occurrence=${occurrenceId}&action=complete`;
    else target = `/agenda?occurrence=${occurrenceId}`;
  }
  const url = new URL(target, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'tandem:notification-click', occurrenceId, action: event.action || 'open' });
          if ('navigate' in client) client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
