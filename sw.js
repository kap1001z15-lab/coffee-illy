/* Coffee Illy ERP & Checklist — Service Worker v101.2.0 */
const VERSION = '101.2.0';
const CACHE_NAME = 'coffee-illy-v' + VERSION.replace(/\./g, '-');

const CRITICAL_ASSETS = [
  './',
  './index.html',
  './dashboard.html',
  './owner.html',
  './config.js?v=' + VERSION,
  './version.js?v=' + VERSION,
  './css/m3-soft.css?v=' + VERSION,
  './js/shared-ui.js?v=' + VERSION,
  './js/fluid-motion.js?v=' + VERSION,
  './js/camera.js?v=' + VERSION,
  './js/cloud-sync.js?v=' + VERSION,
  './js/pos-csv-parser.js?v=' + VERSION,
  './js/time-picker.js?v=' + VERSION,
  './js/custom-select.js?v=' + VERSION,
  './js/sw-register.js?v=' + VERSION,
  './js/ai-advisor.js?v=' + VERSION,
  './js/standards-002.js?v=' + VERSION,
  './js/app-dashboard.js?v=' + VERSION,
  './js/app-index.js?v=' + VERSION,
  './js/owner-redirect.js?v=' + VERSION
];

const OPTIONAL_ASSETS = [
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
        Promise.allSettled(OPTIONAL_ASSETS.map((u) => cache.add(u)))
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

  // Никогда не перехватываем кросс-доменные запросы (Google Apps Script, Drive, Telegram SDK, шрифты)
  if (url.origin !== self.location.origin) {
    return;
  }

  const isNav = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  const isCode = url.pathname.endsWith('.js') || url.pathname.endsWith('.css');

  if (isNav) {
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
    // JS/CSS: строгий матч по ?v=VERSION (без ignoreSearch), чтобы обновление не отдавало старый скрипт
    event.respondWith(
      caches.match(req).then((cached) => {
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
        return netPromise.then((res) => res || caches.match(req, { ignoreSearch: true })).then((res) => res || new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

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
