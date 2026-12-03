// The journey following a signed-in person between devices (the server plan, part 1). The browser's own storage stays
// the place every change is written at once (journey/store.mjs); this sends each changed area to their account shortly
// after, and again when the server can be reached.
//   createSync({ store, storage, defs, api, later, onChange }) -> { start(userId), retry(), status(), conflict(id), choose(id, which), claim(mine) }
//     api.get() -> { areas: { id: { data, rev, updatedAt } } }      api.put(id, { rev, data }) -> { status, json }
//     later(fn, ms)   a timer (the page's setTimeout)                onChange()   what the page shows has changed
// Rules, an area at a time:
//   - the account has none, the device has one: it is sent up
//   - the account has one, the device has none: it is brought down
//   - both, and the same answers: nothing to do
//   - both, different, and this device last saw the account's revision: the device is ahead, and its copy is sent
//   - both, different, otherwise (another device saved since, or these answers were never this account's): the person
//     picks one. Until they do, neither is changed.
// Three things are never done:
//   - an area emptied on this device (Clear my answers from this phone) is not sent: the account keeps its copy
//   - answers left on the device by another account are never sent to this one: they wait until this person clears
//     them from the device (`foreign`, claim(false)). Signing out clears an account's map from the phone (app.js).
//   - nothing is sent once the server says the sign-in has ended (`signedOut`)
// What is remembered between visits (SYNC_KEY): whose account, and the revision last seen for each area.
import { KEY, savable } from './store.mjs';
import { areaOf } from './engine.mjs';

export const SYNC_KEY = KEY + '.sync';
const SOON = 1200, RETRY = 15000;
// the same answers are the same whatever order they were given in
const ordered = (v) => (Array.isArray(v) ? v.map(ordered) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordered(v[k])])) : v);
const flat = (v) => JSON.stringify(ordered(v));
const same = (a, b) => flat(a) === flat(b);
const blank = (area) => !area.started && Object.keys(area.answers || {}).length === 0;

export function createSync({ store, storage, defs, api, later = (fn, ms) => setTimeout(fn, ms), onChange = () => {} }) {
  const ids = Object.keys(defs);
  let user = null, revs = {}, started = false, matched = false, offline = false, signedOut = false, foreign = false, timer = false, starting = null, quiet = false;
  const dirty = new Set(), busy = new Set(), refused = new Set(), conflicts = new Map();
  const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };
  const local = (id) => areaOf(store.get(), id);
  const remember = () => { if (storage) attempt(() => storage.setItem(SYNC_KEY, JSON.stringify({ user, revs }))); };
  const recall = () => { const had = storage ? attempt(() => JSON.parse(storage.getItem(SYNC_KEY))) : null; return had && typeof had === 'object' && typeof had.user === 'string' && had.revs && typeof had.revs === 'object' ? had : null; };
  let seen = {};   // each area as it was when last looked at, to tell which one a change was in
  const look = () => { seen = Object.fromEntries(ids.map((id) => [id, flat(local(id))])); };
  const status = () => ({ on: started, pending: [...dirty].filter((id) => !conflicts.has(id)).length, offline, signedOut, foreign, conflicts: [...conflicts.keys()], refused: [...refused] });
  // the page is told only when what it shows has changed
  let told = '';
  const tell = () => { const now = JSON.stringify([status(), [...conflicts.entries()].map(([id, c]) => [id, c.rev, seen[id]])]); if (now !== told) { told = now; onChange(); } };
  const live = () => started && matched && !signedOut && !foreign;

  function soon(ms = SOON) {
    if (timer) return;
    timer = true;
    later(() => { timer = false; if (started && !matched && !foreign && !signedOut) match(); else flush(); }, ms);
  }

  async function send(id) {
    const data = local(id), sent = flat(data);
    if (!savable(data, defs[id])) { dirty.delete(id); refused.add(id); return; }   // the server would refuse it
    busy.add(id);
    let out = null;
    try { out = await api.put(id, { rev: revs[id] || 0, data }); } catch (e) { out = null; }
    busy.delete(id);
    const fine = out && out.status === 200 && out.json && Number.isInteger(out.json.rev);
    if (!out || out.status >= 500 || out.status === 429 || (out.status === 200 && !fine)) { offline = true; return; }
    offline = false;
    if (fine) {
      revs[id] = out.json.rev;
      if (flat(local(id)) === sent) dirty.delete(id);   // changed again while it was on its way: it goes again
      remember();
    } else if (out.status === 409) {
      const theirs = out.json && out.json.current;
      if (!theirs) revs[id] = 0;                                     // the account has none after all: send it as new
      else if (same(theirs.data, local(id))) { revs[id] = theirs.rev; dirty.delete(id); remember(); }
      else { dirty.delete(id); conflicts.set(id, theirs); }
    } else if (out.status === 401) { signedOut = true; dirty.clear(); }   // the sign-in has ended: nothing more is sent
    else { dirty.delete(id); refused.add(id); }                      // the server will not take it: not sent again and again
  }

  async function flush() {
    if (!live()) { tell(); return; }
    for (const id of [...dirty]) if (live() && !busy.has(id) && !conflicts.has(id)) await send(id);
    if (live() && [...dirty].some((id) => !conflicts.has(id))) soon(offline ? RETRY : SOON);
    tell();
  }

  store.subscribe(() => {
    if (!started || quiet) return;
    for (const id of ids) {
      const area = local(id), now = flat(area);
      if (now === seen[id]) continue;
      const emptied = blank(area);   // cleared on this device: the account keeps its copy, and nothing is sent
      seen[id] = now;
      if (emptied) { dirty.delete(id); conflicts.delete(id); refused.delete(id); delete revs[id]; continue; }
      if (!conflicts.has(id)) { dirty.add(id); refused.delete(id); }
    }
    if (live() && dirty.size) soon();
    tell();
  });

  // This device set against the account, an area at a time (the rules above).
  async function match() {
    let server = null;
    try { server = (await api.get()).areas; } catch (e) { server = null; }
    if (!server) { offline = true; soon(RETRY); tell(); return; }   // asked again in a while, and when the connection returns
    offline = false;
    for (const id of ids) {
      if (busy.has(id)) continue;   // on its way already: its answer settles it
      const mine = local(id), theirs = Object.hasOwn(server, id) ? server[id] : null;
      if (!theirs) { revs[id] = 0; if (!blank(mine)) dirty.add(id); continue; }
      if (blank(mine)) { if (savable(theirs.data, defs[id])) { quiet = true; const took = store.setArea(id, theirs.data); quiet = false; if (took) revs[id] = theirs.rev; } continue; }
      if (same(mine, theirs.data)) { revs[id] = theirs.rev; dirty.delete(id); conflicts.delete(id); continue; }
      if (revs[id] === theirs.rev) dirty.add(id); else if (!(revs[id] > theirs.rev)) conflicts.set(id, theirs);
    }
    matched = true;
    look();
    remember();
    if (dirty.size) soon(0);
    tell();
  }

  function start(userId) {
    if (starting) return starting;
    const had = recall();
    user = userId;
    revs = had && had.user === userId ? { ...had.revs } : {};   // another person's revisions are not this person's
    // answers left here by another account are not this person's until they say so
    foreign = Boolean(had && had.user !== userId && ids.some((id) => !blank(local(id))));
    look();
    started = true;
    matched = false;
    if (foreign) { tell(); return Promise.resolve(); }
    starting = match().finally(() => { starting = null; });
    return starting;
  }

  return {
    start,
    // the connection is back: the first look at the account is made if it never was; otherwise what is waiting is sent
    retry() {
      if (!started || signedOut || foreign) return Promise.resolve();
      if (!matched) { starting = starting || match().finally(() => { starting = null; }); return starting; }
      return flush();
    },
    status,
    conflict: (id) => (conflicts.has(id) ? { mine: local(id), theirs: conflicts.get(id) } : null),
    // mine: this device's copy goes over the account's; theirs: the account's comes down over this device's
    choose(id, which) {
      const theirs = conflicts.get(id);
      if (!theirs) return;
      conflicts.delete(id);
      revs[id] = theirs.rev;
      if (which === 'theirs') { quiet = true; store.setArea(id, theirs.data); quiet = false; seen[id] = flat(local(id)); dirty.delete(id); }
      else dirty.add(id);
      remember();
      if (dirty.size) soon(0);
      tell();
    },
    // The answers found on this device were saved by another account. They are never sent to, or mixed with, this
    // person's: the only way on is to clear them from this device (mine === false). Saying they are theirs changes
    // nothing; the account they belong to still has them.
    claim(mine) {
      if (!foreign || mine !== false) return Promise.resolve();
      foreign = false;
      revs = {};
      quiet = true; store.clear(); quiet = false;
      look();
      remember();
      starting = match().finally(() => { starting = null; });
      return starting;
    },
  };
}
