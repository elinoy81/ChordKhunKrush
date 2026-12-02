const CACHE = 'chordkhun-v26';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './config.js',
  './transpose.js',
  './canvas-engine.js',
  './doc-import.js',
  './midi.js',
  './metronome.js',
  './app.js',
  './freehand.js',
  './overlay.js',
  './setlist.js',
  './songedit.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './libs/pdf/pdf.min.js',
  './libs/pdf/pdf.worker.min.js',
  './libs/zip.min.js',
  './i18n.js'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Network-first so code updates show up immediately; falls back to cache when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
  }).catch(() => caches.match(e.request).then(hit => hit || caches.match('./index.html'))));
});