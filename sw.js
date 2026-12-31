// Keeps the app working without internet. Raise the number when any file changes.
const V = 'coffee-5';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'art.js', 'backup.js', 'fit.js', 'learn.js', 'predict.js', 'store.js', 'sync.js', 'data/defaults.js',
  'manifest.webmanifest', 'icon-180.png', 'icon-512.png', 'fonts/familjen.woff2', 'fonts/familjen-ext.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
// Only this app's own old caches: other apps can share the same web address.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('coffee-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// The new version waits until I tap Update, so files of two versions never mix.
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
