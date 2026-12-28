// Keeps the whole game available offline. 'reload' skips the browser's own cache, so an update never stores old files. Raise the number when files change.
const CACHE = 'openings-5';
const FILES = ['./', 'index.html', 'style.css', 'pieces.css', 'app.js', 'engine.js', 'openings.js', 'i18n.js', 'ru.js', 'chess.js', 'stockfish.js', 'gabarito.woff2', 'figtree.woff2', 'onest-cyrillic.woff2', 'manifest.webmanifest', 'icon-192.png'];
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('openings-') && x !== CACHE).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
