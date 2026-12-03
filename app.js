// The Eluvo app shell, shared by every page (with app.css). The top bar and the bottom tab bar are plain HTML in each
// page, copied in by tools/build-site.mjs from tools/shell.html, so they work with no script. This file fills the top
// bar's title, marks the page's own tab (aria-current), adds the call page's Help button, registers the service worker
// (sw.js) and runs the Install button.
// A page says which it is on its <body>:  <body class="app" data-page="ai|home|pros|more" data-title="Page title">
// and loads this script straight after the top bar, before the page itself.
(function () {
  'use strict';
  var d = document, root = d.documentElement, body = d.body;
  if (!body || body.getAttribute('data-app-ready')) return;
  body.setAttribute('data-app-ready', '1');
  var page = body.getAttribute('data-page') || '', title = body.getAttribute('data-title') || '';

  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  // An icon, built with DOM methods only (no markup is parsed): shapes is a list of [tag, attributes], and only these
  // tags and attributes are taken.
  var SVG = 'http://www.w3.org/2000/svg', SHAPES = { circle: ['cx', 'cy', 'r'], path: ['d'], rect: ['x', 'y', 'width', 'height', 'rx'] };
  var STROKE = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' };
  function icon(shapes) {
    var s = d.createElementNS(SVG, 'svg'), k;
    for (k in STROKE) s.setAttribute(k, STROKE[k]);
    (Array.isArray(shapes) ? shapes : []).forEach(function (sh) {
      var ok = Array.isArray(sh) && SHAPES.hasOwnProperty(sh[0]) ? SHAPES[sh[0]] : null, at = (sh && sh[1]) || {};
      if (!ok) return;
      var n = d.createElementNS(SVG, sh[0]);
      ok.forEach(function (a) { if (at[a] != null) n.setAttribute(a, String(at[a])); });
      s.appendChild(n);
    });
    return s;
  }

  // ---------- how the site is running ----------
  var standalone = false;
  try { standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; } catch (e) {}
  var ua = window.navigator.userAgent || '';
  var ios = /iPad|iPhone|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (standalone) root.classList.add('app-standalone');
  if (ios) root.classList.add('app-ios');

  // ---------- the bars: plain HTML in the page (tools/shell.html), so they work with no script ----------
  // The top bar comes before this script: the page's title goes in now. The tab bar comes after <main>, so the page's
  // own tab (or, for a page that lives under a tab, like providers under More, its section) is marked once it is read.
  var top = d.querySelector('.app-top');
  function setTitle(t) { var p = top && top.querySelector('.app-title'); if (p) p.textContent = t; }
  if (title) setTitle(title);
  function markTab() {
    Array.prototype.forEach.call(d.querySelectorAll('.app-tab'), function (a) {
      if (page && a.getAttribute('data-tab') === page) a.setAttribute('aria-current', body.hasAttribute('data-subpage') ? 'true' : 'page');
    });
  }
  // On an iPhone there is no Install button (it is hidden): the steps for Safari are opened in its place.
  function openSteps() { if (ios) Array.prototype.forEach.call(d.querySelectorAll('[data-install-steps]'), function (x) { x.open = true; }); }
  function parsed() { markTab(); openSteps(); }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', parsed); else parsed();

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
    // sw.js sits beside this file, wherever the page is (the account pages are one folder down), so its scope is the whole site
    var swUrl = 'sw.js';
    try { if (d.currentScript && d.currentScript.src) swUrl = new URL('sw.js', d.currentScript.src).href; } catch (e) {}
    window.addEventListener('load', function () { window.navigator.serviceWorker.register(swUrl).catch(function () {}); });
  }

  window.EluvoApp = {
    standalone: standalone, ios: ios,
    canInstall: function () { return !!deferred; },
    // a button for the right of the top bar (the call page's Help): a label for screen readers, and the icon's shapes
    // as [tag, attributes] pairs, e.g. [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: '…' }]]
    action: function (label, shapes, onClick) {
      var b = el('button', 'app-act');
      b.type = 'button'; b.setAttribute('aria-label', label); b.appendChild(icon(shapes));
      b.addEventListener('click', onClick);
      if (top) top.appendChild(b);
      return b;
    },
    // For a sign-out. Drops the kept copy of the shell (sw.js): resolves with how many caches went. Only Eluvo's own.
    forgetShell: function () {
      // A map that was saved to an account goes from this phone with the sign-out (it is in the account): the next
      // person to open Eluvo here must not find it. A map made signed out was never an account's, and stays.
      try {
        var kept = window.localStorage, key = 'eluvo-journey-v1';
        if (kept && kept.getItem(key + '.sync') !== null) { kept.removeItem(key); kept.removeItem(key + '.sync'); kept.removeItem(key + '.bad'); }
      } catch (e) { /* storage blocked: nothing of it can be read by the next person either */ }
      var c = window.caches;
      if (!c || !c.keys) return Promise.resolve(0);
      return c.keys().then(function (names) {
        var mine = names.filter(function (n) { return n.indexOf('eluvo-shell-') === 0; });
        return Promise.all(mine.map(function (n) { return c.delete(n); })).then(function () { return mine.length; });
      }).catch(function () { return 0; });
    },
    setTitle: setTitle,
    inCall: function (on) { body.classList.toggle('app-incall', !!on); }
  };
})();
