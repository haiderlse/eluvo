// The Eluvo service worker: the app's shell (pages, styles, scripts, icons) opens with no connection, and an offline
// page says so. It is deliberately small. Pages, styles and scripts always come from the network when there is one.
// It keeps the shell's own pages only (SHELL): no other page, and no answer marked no-store or private.
// It NEVER answers, and never caches: /api/* and /avatar/* (the server and the video service), /account/* (sign-in,
// your profile and the owner's page: always straight from the server, never kept, never the offline page), the avatar's pictures
// (live/), the voice models (vendor/), config.js, anything that is not a GET, any media, range or event-stream request,
// and anything on another origin. Those requests are left alone, so they always go to the network. WebSockets and
// WebRTC never pass through a service worker at all.
// VERSION is a hash of the shell's files, stamped by tools/build-site.mjs: a release replaces the old cache.
const VERSION = '0282e8355bb4';
const SHELL = ['index.html', 'quest.html', 'coaches.html', 'providers.html', 'more.html', 'offline.html', 'app.css', 'app.js', 'manifest.webmanifest', 'favicon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'kim-avatar.jpg', 'person.html', 'about.html', 'journey.css', 'fonts/fonts.css', 'fonts/bricolage-grotesque-vietnamese.woff2', 'fonts/bricolage-grotesque-latin-ext.woff2', 'fonts/bricolage-grotesque-latin.woff2', 'fonts/figtree-latin-ext.woff2', 'fonts/figtree-latin.woff2', 'fonts/outfit-latin-ext.woff2', 'fonts/outfit-latin.woff2', 'journey/activities/art.mjs', 'journey/activities/characters.mjs', 'journey/activities/build.mjs', 'journey/activities/commit.mjs', 'journey/activities/deck.mjs', 'journey/activities/dial.mjs', 'journey/activities/rounds.mjs', 'journey/activities/few.mjs', 'journey/activities/index.mjs', 'journey/activities/one.mjs', 'journey/activities/pair.mjs', 'journey/activities/podium.mjs', 'journey/activities/reveal.mjs', 'journey/activities/seats.mjs', 'journey/activities/sentence-card.mjs', 'journey/activities/watch.mjs', 'journey/areas.mjs', 'journey/card.mjs', 'journey/clear-main.mjs', 'journey/clear.mjs', 'journey/clip.mjs', 'journey/clips/data.mjs', 'journey/content/confidence.mjs', 'journey/content/goals.mjs', 'journey/content/interview.mjs', 'journey/content/pictures.mjs', 'journey/icons.mjs', 'journey/content/purpose.mjs', 'journey/content/resume.mjs', 'journey/content/roadmap-data.mjs', 'journey/content/roadmap.mjs', 'journey/content/strengths.mjs', 'journey/content/stretches.mjs', 'journey/content/values-data.mjs', 'journey/content/values.mjs', 'journey/content/voices.mjs', 'journey/dates.mjs', 'journey/docx.mjs', 'journey/dom.mjs', 'journey/engine.mjs', 'journey/kinds-base.mjs', 'journey/kinds-learn.mjs', 'journey/kinds-more.mjs', 'journey/offer.mjs', 'journey/kinds.mjs', 'journey/main.mjs', 'journey/page.mjs', 'journey/proof.mjs', 'journey/records.mjs', 'journey/roadmap/all.mjs', 'journey/roadmap/checkin.mjs', 'journey/roadmap/climb.mjs', 'journey/roadmap/countdown.mjs', 'journey/roadmap/home.mjs', 'journey/roadmap/hub.mjs', 'journey/roadmap/job.mjs', 'journey/roadmap/kit.mjs', 'journey/roadmap/letters.mjs', 'journey/roadmap/month.mjs', 'journey/roadmap/pages.mjs', 'journey/roadmap/paper.mjs', 'journey/roadmap/parts.mjs', 'journey/roadmap/resume.mjs', 'journey/roadmap/review.mjs', 'journey/roadmap/tracker.mjs', 'journey/route.mjs', 'journey/schema.mjs', 'journey/screens/certificate.mjs', 'journey/screens/done.mjs', 'journey/screens/drawer.mjs', 'journey/screens/kim.mjs', 'journey/screens/earned.mjs', 'journey/screens/map.mjs', 'journey/screens/session.mjs', 'journey/screens/step.mjs', 'journey/screens/support.mjs', 'journey/screens/sync.mjs', 'journey/screens/welcome.mjs', 'journey/session.mjs', 'journey/sheet.mjs', 'journey/shuffle.mjs', 'journey/store.mjs', 'journey/sync.mjs', 'journey/text.mjs', 'journey/today-data.mjs', 'journey/today.mjs', 'journey/compass.mjs', 'journey/guide.mjs', 'journey/img/guide.webp', 'journey/img/guide-face.webp', 'journey/img/roo/rest.webp', 'journey/img/roo/blink.webp', 'journey/img/roo/wave-a.webp', 'journey/img/roo/wave-b.webp', 'journey/img/roo/crouch.webp', 'journey/img/roo/air.webp', 'journey/img/roo/land.webp', 'journey/compass-chart.mjs', 'journey/content/compass.mjs', 'journey/screens/compass.mjs', 'journey/interview-card.mjs', 'journey/content/traits.mjs', 'journey/screens/profile.mjs', 'journey/screens/today.mjs', 'journey/voice.mjs', 'journey/zip.mjs'];
const PREFIX = 'eluvo-shell-', CACHE = PREFIX + VERSION;
const NEVER = /(^|\/)(api|account|avatar|live|vendor|server|tools)(\/|$)/;   // whole folders the worker stays out of
const KEPT = /\.(html|css|js|mjs|png|jpg|jpeg|svg|webp|ico|webmanifest|woff2)$/;   // the only kinds of file it keeps
const MEDIA = { audio: 1, video: 1, track: 1 };

const PAGES = SHELL.filter((f) => f.endsWith('.html'));   // the only pages it keeps
const IMAGE = /\.(png|jpg|jpeg|svg|webp|ico|woff2)$/;   // and fonts: a file that never changes under its name

// What the worker does with a request, or null: "not mine", and the browser handles it as if there were no worker.
//   'page'   one of the shell's own pages: the network first, kept for offline
//   'other'  any other page of the site: the network only, never kept (so a page about one person is never stored);
//            with no connection, the offline page
//   'fresh'  styles, scripts and the manifest: the network first, so a new page is never paired with an old app.css or
//            app.js; the kept copy only when the network fails
//   'kept'   images, fonts, and the Live scripts (their address carries a hash of their contents, ?v=): the kept copy first
function kind(request) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url), scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  if (NEVER.test(url.pathname)) return null;
  if (MEDIA[request.destination] || request.headers.get('range')) return null;
  if ((request.headers.get('accept') || '').includes('text/event-stream')) return null;
  const rel = url.pathname.slice(scope.pathname.length);
  if (rel === 'config.js') return null;   // where the server lives: always the current one
  if (rel === '' || PAGES.includes(rel)) return rel === '' && request.mode !== 'navigate' ? null : 'page';
  if (rel.endsWith('/') || rel.endsWith('.html')) return request.mode === 'navigate' ? 'other' : null;
  if (!KEPT.test(rel)) return null;
  return IMAGE.test(rel) || url.searchParams.has('v') ? 'kept' : 'fresh';
}

// Only a plain, good answer from this site is kept, and never one the server marks no-store or private.
function keep(cache, request, response) {
  if (!response || !response.ok || response.type !== 'basic') return Promise.resolve();
  if (/no-store|private/i.test((response.headers && response.headers.get('cache-control')) || '')) return Promise.resolve();
  return cache.put(request, response.clone());
}
const offlinePage = (cache) => cache.match(new URL('offline.html', self.registration.scope).href);

// A shell page: the network first, so it is never stale while there is a connection; then the kept copy; then the offline page.
async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    await keep(cache, request, response);
    return response;
  } catch {
    const scope = new URL(self.registration.scope), url = new URL(request.url);
    const home = url.pathname.endsWith('/') ? await cache.match(new URL('index.html', scope).href) : undefined;
    return (await cache.match(request, { ignoreSearch: true })) || home || (await offlinePage(cache));
  }
}

// Any other page: the network, and nothing is kept; with no connection, the offline page.
async function other(request) {
  try {
    return await fetch(request);
  } catch {
    return offlinePage(await caches.open(CACHE));
  }
}

// Styles and scripts: the network first; the kept copy only when the network fails (and then the failure, if there is none).
async function fresh(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    await keep(cache, request, response);
    return response;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw err;
  }
}

// Images and the hashed Live scripts: the kept copy, or the network once.
async function kept(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  await keep(cache, request, response);
  return response;
}
const HOW = { page, other, fresh, kept };

// The shell is fetched past the browser's own HTTP cache ('reload'), so a new worker never precaches an old copy.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((f) => new Request(new URL(f, self.registration.scope).href, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const k = kind(event.request);
  if (!k) return;   // not ours: no respondWith, so it goes to the network untouched
  event.respondWith(HOW[k](event.request));
});
