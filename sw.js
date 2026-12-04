const VERSION = 6;
const CACHE_NAME = `orb-playbook-v${VERSION}`;
const APP_FILES = [
  './',
  './index.html',
  './index.js',
  './style.css',
  './manifest.json',
  './logo.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './core/db.js',
  './core/dialog.js',
  './core/reorder.js',
  './core/state.js',
  './core/sync.js',
  './core/utils.js',
  './modules/board/board.html',
  './modules/board/board.css',
  './modules/board/board.js',
  './modules/board/animation.js',
  './modules/board/interaction.js',
  './modules/board/renderer.js',
  './modules/board/ui.js',
  './modules/calendar/calendar.html',
  './modules/calendar/calendar.css',
  './modules/calendar/calendar.js',
  './modules/library/library.html',
  './modules/planner/planner.html',
  './modules/planner/planner.css',
  './modules/planner/planner.js',
  './modules/roster/roster.html',
  './modules/roster/roster.css',
  './modules/roster/roster.js',
  './modules/settings/settings.html',
  './modules/sheet/sheet.html',
  './modules/sheet/sheet.css',
  './modules/sheet/sheet.js',
  './modules/archive/archive.html',
  './modules/archive/archive.css',
  './modules/archive/archive.js',
  './modules/viewer/viewer.html',
  './modules/viewer/viewer.js',
  './modules/help/help.html'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        APP_FILES.map((url) => cache.add(url).catch((err) => {
          console.warn('[SW] Echec mise en cache:', url, err);
        }))
      );
    })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Ne JAMAIS intercepter les requêtes non-GET (ex: PATCH/POST Drive)
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Ne JAMAIS intercepter les API Google / OAuth ni les extensions chrome
  if (
    url.protocol !== 'http:' && url.protocol !== 'https:' ||
    url.hostname.endsWith('googleapis.com') ||
    url.hostname.endsWith('google.com') ||
    url.hostname.endsWith('gstatic.com')
  ) {
    return;
  }

  // Ignorer les requêtes cross-origin pour le cache applicatif (hors même origine)
  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, clone);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 503, statusText: 'Offline' });
        });
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});
