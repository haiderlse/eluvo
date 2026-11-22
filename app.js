// The Eluvo app shell, shared by every page (with app.css): it draws the top bar and the bottom tab bar, so the pages
// cannot drift apart, registers the service worker (sw.js) and runs the Install button.
// A page says which it is on its <body>:  <body class="app" data-page="ai|home|pros|more" data-title="Page title">
// and loads this script first thing inside the body, so the bars are there before the page is painted.
(function () {
  'use strict';
  var d = document, root = d.documentElement, body = d.body;
  if (!body || body.getAttribute('data-app-ready')) return;
  body.setAttribute('data-app-ready', '1');
  var page = body.getAttribute('data-page') || '', title = body.getAttribute('data-title') || '';

  // The reversed logo, for the plum bar (brand guide: yellow bar stays, the other two go lilac and white).
  var LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><rect x="2" y="20" width="8" height="10" rx="2.2" fill="#F4B205"/><rect x="12" y="12" width="8" height="18" rx="2.2" fill="#B9AEE6"/><rect x="22" y="3" width="8" height="27" rx="2.2" fill="#FFFFFF"/></svg>';
  var ICON = {
    ai: '<path d="M3.5 8.5a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3z"/><path d="m16.5 10.5 4-2.5v8l-4-2.5"/>',
    home: '<path d="M4 11.2 12 4l8 7.2"/><path d="M6.2 9.8V19a1 1 0 0 0 1 1h9.6a1 1 0 0 0 1-1V9.8"/><path d="M10 20v-5h4v5"/>',
    pros: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.4-3.3 2.8-5.2 6-5.2s5.6 1.9 6 5.2"/><circle cx="17" cy="9.5" r="2.5"/><path d="M17.2 14.3c2.2.2 3.6 1.7 3.9 4.2"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
  };
  // "The app is Kim": the AI professional is the first tab.
  var TABS = [['ai', 'quest.html', 'AI professional'], ['home', 'index.html', 'Home'], ['pros', 'coaches.html', 'Professionals'], ['more', 'more.html', 'More']];

  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function svg(paths) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + paths + '</svg>'; }

  // ---------- how the site is running ----------
  var standalone = false;
  try { standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; } catch (e) {}
  var ua = window.navigator.userAgent || '';
  var ios = /iPad|iPhone|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (standalone) root.classList.add('app-standalone');
  if (ios) root.classList.add('app-ios');

  // ---------- the bars ----------
  var skip = el('a', 'app-skip', 'Skip to content');
  skip.href = '#main';
  var top = el('header', 'app-top');
  var logo = el('a', 'app-logo');
  logo.href = 'index.html'; logo.setAttribute('aria-label', 'Eluvo home');
  logo.innerHTML = LOGO + '<span>eluvo</span>';
  top.appendChild(logo);
  if (title) top.appendChild(el('p', 'app-title', title));

  var nav = el('nav', 'app-tabs');
  nav.setAttribute('aria-label', 'Sections');
  TABS.forEach(function (t) {
    var a = el('a', 'app-tab');
    a.href = t[1];
    a.innerHTML = svg(ICON[t[0]]);
    a.appendChild(el('span', '', t[2]));
    // the page itself, or (for a page that lives under a tab, like providers under More) its section
    if (t[0] === page) a.setAttribute('aria-current', body.hasAttribute('data-subpage') ? 'true' : 'page');
    nav.appendChild(a);
  });
  var first = body.firstChild;
  body.insertBefore(skip, first); body.insertBefore(top, first); body.insertBefore(nav, first);

  // ---------- install ----------
  var deferred = null;
  function hint(show) { Array.prototype.forEach.call(d.querySelectorAll('[data-install-hint]'), function (h) { h.hidden = !show; }); }
  window.addEventListener('beforeinstallprompt', function (e) {   // Android and desktop Chrome: keep it for the button
    e.preventDefault(); deferred = e; root.classList.add('app-can-install'); hint(false);
  });
  window.addEventListener('appinstalled', function () { deferred = null; root.classList.remove('app-can-install'); root.classList.add('app-standalone'); });
  d.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-install]') : null;
    if (!b) return;
    if (!deferred) { hint(true); return; }   // no prompt in this browser: say where its own Install is
    var p = deferred; deferred = null; root.classList.remove('app-can-install');
    try { p.prompt(); } catch (x) { hint(true); }
  });

  // ---------- the service worker: the shell opens fast, and offline says so (never /api, /avatar or media: see sw.js) ----------
  if ('serviceWorker' in window.navigator && /^https?:$/.test(window.location.protocol)) {
    window.addEventListener('load', function () { window.navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }

  window.EluvoApp = {
    standalone: standalone, ios: ios,
    canInstall: function () { return !!deferred; },
    // a button for the right of the top bar (the call page's Help): label for screen readers, an icon name or svg paths
    action: function (label, paths, onClick) {
      var b = el('button', 'app-act');
      b.type = 'button'; b.setAttribute('aria-label', label); b.innerHTML = svg(paths);
      b.addEventListener('click', onClick);
      top.appendChild(b);
      return b;
    },
    // Drops the kept copy of the shell (sw.js), for a sign-out: resolves with how many caches went. Only Eluvo's own.
    forgetShell: function () {
      var c = window.caches;
      if (!c || !c.keys) return Promise.resolve(0);
      return c.keys().then(function (names) {
        var mine = names.filter(function (n) { return n.indexOf('eluvo-shell-') === 0; });
        return Promise.all(mine.map(function (n) { return c.delete(n); })).then(function () { return mine.length; });
      }).catch(function () { return 0; });
    },
    setTitle: function (t) { var p = top.querySelector('.app-title'); if (p) p.textContent = t; },
    inCall: function (on) { body.classList.toggle('app-incall', !!on); }
  };
})();
