// The Eluvo service worker: the app's shell (pages, styles, scripts, icons) opens fast and, with no connection, an
// offline page says so. It is deliberately small.
// It NEVER answers, and never caches: /api/* and /avatar/* (the server and the video service), the avatar's pictures
// (live/), the voice models (vendor/), config.js, anything that is not a GET, any media, range or event-stream request,
// and anything on another origin. Those requests are left alone, so they always go to the network. WebSockets and
// WebRTC never pass through a service worker at all.
// VERSION is a hash of the shell's files, stamped by tools/build-site.mjs: a release replaces the old cache.
const VERSION = '76158b65c968';
const SHELL = ['index.html', 'quest.html', 'coaches.html', 'providers.html', 'more.html', 'offline.html', 'app.css', 'app.js', 'manifest.webmanifest', 'favicon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'kim-avatar.jpg'];
const PREFIX = 'eluvo-shell-', CACHE = PREFIX + VERSION;
const NEVER = /(^|\/)(api|avatar|live|vendor|server|tools)(\/|$)/;   // whole folders the worker stays out of
const KEPT = /\.(html|css|js|png|jpg|jpeg|svg|webp|ico|webmanifest)$/;   // the only kinds of file it keeps
const MEDIA = { audio: 1, video: 1, track: 1 };

// 'page', 'file', or null: null means "not mine", and the browser handles the request as if there were no worker.
function kind(request) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url), scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  if (NEVER.test(url.pathname)) return null;
  if (MEDIA[request.destination] || request.headers.get('range')) return null;
  if ((request.headers.get('accept') || '').includes('text/event-stream')) return null;
  const rel = url.pathname.slice(scope.pathname.length);
  if (rel === 'config.js') return null;   // where the server lives: always the current one
  if (rel === '' || rel.endsWith('/')) return request.mode === 'navigate' ? 'page' : null;
  if (!KEPT.test(rel)) return null;
  return request.mode === 'navigate' || rel.endsWith('.html') ? 'page' : 'file';
}

const keep = (cache, request, response) => (response && response.ok && response.type === 'basic' ? cache.put(request, response.clone()) : Promise.resolve());

// A page: the network first, so it is never stale while there is a connection; then the kept copy; then the offline page.
async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    await keep(cache, request, response);
    return response;
  } catch {
    const scope = new URL(self.registration.scope), url = new URL(request.url);
    const home = url.pathname.endsWith('/') ? await cache.match(new URL('index.html', scope).href) : undefined;
    return (await cache.match(request, { ignoreSearch: true })) || home || (await cache.match(new URL('offline.html', scope).href));
  }
}

// A shell file: the kept copy, or the network once (the Live scripts carry a hash of their contents in their address).
async function file(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  await keep(cache, request, response);
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((f) => new URL(f, self.registration.scope).href))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const k = kind(event.request);
  if (!k) return;   // not ours: no respondWith, so it goes to the network untouched
  event.respondWith(k === 'page' ? page(event.request) : file(event.request));
});
