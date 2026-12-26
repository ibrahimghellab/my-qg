// Service worker : appli disponible hors connexion + réception des notifications push.
const VERSION = 'qg-v2.3.0';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css', './css/table.css', './vendor/supabase.js', './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css', './vendor/zxing/share.js', './vendor/zxing/reader/index.js', './vendor/zxing/zxing_reader.wasm',
  './js/actions.js', './js/add.js', './js/art.js', './js/frame.js', './js/motion.js', './js/objects.js', './js/undo.js', './js/views/bilans.js', './js/views/day.js', './js/views/table.js', './js/alerts.js', './js/app.js', './js/config.js', './js/coran.js', './data/coran.json', './js/courses-sync.js', './js/db.js', './js/examples.js', './js/finance.js',
  './js/ics.js', './js/fsrs.js', './js/kinds.js', './js/lock.js', './js/moodle.js', './js/study-data.js', './js/push.js', './js/quickadd.js', './js/phrase.js', './js/views/siri.js', './js/router.js', './js/schedule.js', './js/store.js',
  './js/ui.js', './js/util.js', './js/views/bank.js', './js/views/budget.js', './js/views/calendar.js', './js/views/calendars.js', './js/views/common.js', './js/views/daily.js', './js/views/evals.js', './js/views/focus.js', './js/views/school.js',
  './js/views/gym.js', './js/views/health.js', './js/views/kit.js', './js/views/lists.js', './js/views/modules.js', './js/views/money.js', './js/views/offers.js', './js/views/omra.js', './js/views/papers.js',
  './js/views/questions.js', './js/views/settings.js', './js/views/study.js', './js/views/subs.js', './js/views/tasks.js', './js/views/plan.js', './js/views/paste-grades.js', './js/views/today.js', './js/views/wird.js',
  './fonts/rubik-latin-wght-normal.woff2', './fonts/rubik-latin-ext-wght-normal.woff2', './fonts/amiri-quran-arabic-400-normal.woff2', './fonts/inter-latin-400-normal.woff2', './fonts/inter-latin-500-normal.woff2', './fonts/inter-latin-600-normal.woff2',
  './fonts/bricolage-grotesque-latin-700-normal.woff2', './fonts/jetbrains-mono-latin-500-normal.woff2',
  './fonts/manrope-latin-400-normal.woff2', './fonts/manrope-latin-500-normal.woff2', './fonts/manrope-latin-600-normal.woff2', './fonts/manrope-latin-700-normal.woff2', './fonts/plus-jakarta-sans-latin-400-normal.woff2', './fonts/plus-jakarta-sans-latin-500-normal.woff2', './fonts/plus-jakarta-sans-latin-600-normal.woff2', './fonts/plus-jakarta-sans-latin-700-normal.woff2', './fonts/plus-jakarta-sans-latin-800-normal.woff2', './fonts/instrument-serif-latin-400-normal.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/badge-72.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Fichiers de l'appli : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fromCache = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined));
  const net = fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  });
  // Réseau d'abord ; s'il ne répond pas en 6 s (ou s'il échoue), la copie hors connexion prend le relais.
  e.respondWith(new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done && r) { done = true; resolve(r); } };
    const t = setTimeout(() => fromCache().then(finish), 6000);
    net.then(r => { clearTimeout(t); finish(r); }).catch(() => { clearTimeout(t); fromCache().then(r => finish(r || Response.error())); });
  }));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Mon QG', body: e.data && e.data.text() }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'Mon QG', {
      body: d.body || '', tag: d.tag, icon: './icons/icon-192.png', badge: './icons/badge-72.png',
      data: { url: d.url || './' }, renotify: !!d.tag,
    }),
    self.navigator && self.navigator.setAppBadge && d.badge != null ? self.navigator.setAppBadge(d.badge).catch(() => {}) : null,
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); w.postMessage({ type: 'navigate', url: target }); return; }
    }
    await self.clients.openWindow(target);
  })());
});
