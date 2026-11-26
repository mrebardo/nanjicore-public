// Nanjicore Service Worker (PWA Offline & Asset Cache)
const CACHE_NAME = 'nanjicore-v2.6.4-clean';

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/favicon-48x48.png',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/apple-touch-icon.png',
  '/fonts/Monocraft.otf',
  '/fonts/Monocraft.ttf',
  '/i18n.js',
  '/game.js',
  '/music.js',
  '/auth.js',
  '/profile.js',
  '/leaderboard.js',
  '/achievements.js',
  '/dialogs.js',
  '/backup_crypto.js',
  '/cloud_sync.js',
  '/admin.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Пропускаем внешние API и Firebase запросы
  let reqUrl;
  try {
    reqUrl = new URL(event.request.url);
  } catch (e) {
    return;
  }
  if (reqUrl.origin !== self.location.origin) {
    return;
  }

  // Network-First стратегия для HTML и JS чтобы обновления всегда были свежими
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        const cacheControl = networkResponse.headers ? (networkResponse.headers.get('Cache-Control') || '') : '';
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic' &&
          event.request.method === 'GET' &&
          !/no-store/i.test(cacheControl)
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(event.request, { ignoreSearch: true });
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          const fallbackHtml = await caches.match('/index.html');
          if (fallbackHtml) return fallbackHtml;
        }
        return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
      })
  );
});
