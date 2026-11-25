// The map page's own script: hands the browser to journey/page.mjs. Nothing else lives here.
import { createPage } from './page.mjs';

const win = window, doc = document;
const base = typeof win.ELUVO_API === 'string' && win.location.protocol !== 'file:' ? win.ELUVO_API.replace(/\/+$/, '') : null;
let storage = null;
try { storage = win.localStorage; } catch (e) { storage = null; }

const mainEl = doc.getElementById('main');
const page = createPage({
  doc,
  main: mainEl,
  storage,
  getHash: () => win.location.hash,
  go: (hash) => { if (win.location.hash === hash) page.render(); else win.location.hash = hash; },
  replace: (hash) => win.history.replaceState(null, '', hash),
  setTitle: (text) => { if (win.EluvoApp) win.EluvoApp.setTitle(text); doc.title = text + ' · Eluvo'; },
  // the shell's <main> is what scrolls (app.css); the window too, for a browser where it is the page
  scrollTop: () => { mainEl.scrollTop = 0; win.scrollTo(0, 0); },
  copy: (text) => win.navigator.clipboard.writeText(text),
  print: () => win.print(),
  // a file handed to the browser's own downloads, through a link that is pressed for the person and then taken away
  saveFile: (name, data, type) => new Promise((resolve) => {
    try {
      const url = win.URL.createObjectURL(new win.Blob([data], { type }));
      const link = doc.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', name);
      link.hidden = true;
      doc.body.appendChild(link);
      link.click();
      doc.body.removeChild(link);
      win.setTimeout(() => win.URL.revokeObjectURL(url), 60000);
      resolve(true);
    } catch (e) { resolve(false); }
  }),
  fetchJson: (path) => (base === null ? Promise.resolve(null)
    : win.fetch(base + path, { cache: 'no-store', credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)),
  now: () => Date.now(),
});
win.addEventListener('hashchange', () => page.render());
// Answers cleared on the More page, or changed in another tab: a page brought back by Back must not show or re-save the old ones.
win.addEventListener('pageshow', (e) => { if (e.persisted) page.reload(); });
win.addEventListener('storage', () => page.reload());
// The phone woke up, or the tab was brought back: what is on screen may be yesterday's (this week's counts, this month's plan).
doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') page.render(); });
