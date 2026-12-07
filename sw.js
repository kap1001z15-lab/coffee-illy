/* Coffee Illy ERP & Checklist — Service Worker v99.13.0 */
const VERSION = '99.13.0';
const CACHE_NAME = 'coffee-illy-v' + VERSION.replace(/\./g, '-');

const CRITICAL_ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './owner.html',
  './config.js',
  './version.js',
  './css/m3-soft.css',
  './js/camera.js',
  './js/cloud-sync.js',
  './js/pos-csv-parser.js',
  './js/time-picker.js',
  './js/custom-select.js',
  './js/dashboard-boot.js',
  './js/owner-redirect.js',
  './js/sw-register.js',
  './js/theme-boot.js',
  './js/app-dashboard.js',
  './js/app-index.js'
];

const OPTIONAL_ASSETS = [
  './env.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

const CORE_ASSETS = CRITICAL_ASSETS.concat(OPTIONAL_ASSETS);

function fetchWithSwTimeout(req, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SW_NET_TIMEOUT')), ms || 1500);
    fetch(req).then((res) => {
      clearTimeout(timer);
      resolve(res);
    }, (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(CRITICAL_ASSETS.map((u) => cache.add(u))).then(() =>
        Promise.allSettled(OPTIONAL_ASSETS.map((u) => cache.add(u).catch(() => {})))
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.indexOf('coffee-illy-') === 0 && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Никогда не кэшируем API-запросы Google Apps Script / Google APIs / Telegram SDK
  if (
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com') ||
    url.hostname.includes('telegram.org') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')
  ) {
    return;
  }

  const isNav = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  const isCode = url.pathname.endsWith('.js') || url.pathname.endsWith('.css');

  if (isNav) {
    // HTML: network-first с таймаутом 1500 мс и фолбэком в кэш
    const isDash = url.pathname.endsWith('dashboard.html') || url.pathname.endsWith('owner.html');
    event.respondWith(
      fetchWithSwTimeout(req, 1500)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => cached || caches.match(isDash ? './dashboard.html' : './index.html')))
    );
    return;
  }

  if (isCode) {
    // JS/CSS: stale-while-revalidate (мгновенный ответ из кэша + фоновое обновление; никогда не возвращаем index.html)
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        const netPromise = fetchWithSwTimeout(req, 4000)
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          if (typeof event.waitUntil === 'function') event.waitUntil(netPromise);
          return cached;
        }
        return netPromise.then((res) => res || new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

  // Stale-while-revalidate для иконок и манифеста
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const fetchPromise = fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
