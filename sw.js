// Keeps the whole sky on the phone, so Astra also works where the stars are best: far from any signal.
const VERSION = 'dev' // replaced with the commit id when the site is published
const FILES = [
  './', 'css/app.css', 'fonts/jost-latin-wght-normal.woff2', 'fonts/figtree-latin.woff2', 'fonts/figtree-latin-ext.woff2', 'manifest.webmanifest', 'icons/icon-192.png',
  ...['app', 'ui', 'state', 'catalog', 'objects', 'depth', 'rail', 'clock', 'feel', 'sheet', 'sensors', 'sound', 'icons', 'seeing', 'sights', 'tonight', 'astro/math', 'astro/ephem', 'astro/series', 'gl/core', 'gl/models', 'gl/maps', 'gl/model-draw', 'gl/sky'].map(f => `js/${f}.js`),
  ...['stars.bin', 'stars-meta.bin', 'star-names.json', 'dso.json', 'minor.json', 'constellations.json', 'cities.json', 'milkyway.webp'].map(f => `data/${f}`)
]
addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => clients.claim())))
addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  e.respondWith(caches.open(VERSION).then(async c => (await c.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true })) ?? fetch(r)))
})
