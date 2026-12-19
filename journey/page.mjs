// The map page: the screens, wired to the store, the address and what the server says about Kim. Everything the page
// needs from the browser is handed in (env), so this file runs in the tests as it does in the page.
//   env.doc, env.main            the document, and the <main> the screens are drawn into
//   env.storage                  localStorage (or null)
//   env.getHash() / env.go(hash) / env.replace(hash)   the address after #: read it, move to one, put it right in place
//   env.setTitle(text)           the top bar's title
//   env.scrollTop()              back to the top of the page, on a new screen
//   env.copy(text) -> Promise    the clipboard
//   env.print()                  the browser's print sheet (the certificate)
//   env.saveFile(name, data, type) -> Promise<boolean>   save a file to the person's downloads; false when it cannot
//   env.fetchJson(path) -> Promise<object|null>   the server's answer, or null when there is none
//   env.now()
//   env.speak(text, done) / env.hush()   read words aloud with the phone's own voice, and stop (optional)
//   env.saveImage(sentence) -> Promise<boolean>   the purpose card as a picture in their downloads (optional)
//   env.sayReady()   ask the server to get its voice ready; no words are sent (optional)
//   env.sayUrl(text) -> Promise<string|null>   the address of a sound of these words in the clips' voice, made by the server (optional)
//   env.video(sources, poster)   Kim's film in a clip, not yet fetched; nothing when the phone can show none (optional)
//   env.audio(src) / env.frame(fn) -> stop()   a sound not yet fetched, and fn on every animation frame: a clip (optional)
// An area with sessions (Purpose) is drawn screen by screen by the session player; the others by the step screen.
import { drawProfile } from './screens/profile.mjs';
import { addInterview } from './interview-card.mjs';
import { el, fill, firstTag, holds } from './dom.mjs';
import { areaOf, viewStep, tooYoung, contextOf, statusOf, screenAt } from './engine.mjs';
import { drawKimMoment, momentFor } from './screens/kim.mjs';
import { AREAS, DEFS, allLit } from './areas.mjs';
import { createStore } from './store.mjs';
import { parseRoute, formatRoute, settle } from './route.mjs';
import { viewScreen } from './session.mjs';
import { drawWelcome } from './screens/welcome.mjs';
import { drawToday } from './screens/today.mjs';
import { compassNote } from './screens/compass.mjs';
import { recommend } from './today.mjs';
import { drawStep } from './screens/step.mjs';
import { drawSession } from './screens/session.mjs';
import { drawEarned } from './screens/earned.mjs';
import { drawMap, syncNote, UNSAVED } from './screens/map.mjs';
import { drawDone } from './screens/done.mjs';
import { drawSupport, kimState, soundsStuck, soundsHeavy } from './screens/support.mjs';
import { drawCertificate } from './screens/certificate.mjs';
import { drawHub } from './roadmap/all.mjs';
import { SETTLE_MS } from './screens/sync.mjs';
import { daysOn, dayKey, longDate } from './dates.mjs';
import { createSync } from './sync.mjs';
import { AGES } from './engine.mjs';
import { momentsOf, proofOf } from './proof.mjs';

const TITLES = { welcome: 'Welcome', home: 'My map', support: 'Support', certificate: 'Certificate', kim: 'Kim', today: 'Today', me: 'My profile' };

export function createPage(env) {
  const { doc, main } = env;
  const store = createStore({ storage: env.storage, defs: DEFS, now: env.now });
  // env.kimCalls false: calls with Kim are paused (KIM_CALLS in tools/build-site.mjs). She is 'paused' then, whatever the
  // server says: no step, sheet or screen offers a call.
  const kimCalls = env.kimCalls !== false;
  let kim = kimCalls ? 'off' : 'paused';
  let busy = false;      // a change is being made or drawn: the store's own notice must not draw again
  let visited = false;   // has a screen been drawn yet in this visit
  let shown = null;      // { key, step? }: what is on screen, so the same step is updated and not redrawn
  let gentle = null;     // the words the support sheet is being opened for by the page itself (typed in Stretches), or null
  let droppedAt = -Infinity;   // the last Remove in the plan: the list closes up, so a Remove just after it is a double tap's second half
  const offered = new Set();   // the words it has been shown for, so it opens once for them and not each time the box is left
  const said = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'status' } });

  let warmed = false;    // the server's voice has been asked to get ready, once in this visit
  let voice = false;     // the server has a voice for this person: the Goals clip says their own sentence (the server plan, part 4)
  let guide = false;     // the server's guide can answer this person: her ✦ buttons are shown (the server plan, part 3)
  const ctx = () => ({ ...contextOf(store.get(), env.now()), guide, kim });
  // Their own words as sound, from the server: asked only for a signed-in person when the server has a voice, and once
  // for the same words in a visit (a sound that did not come may be asked for again).
  const sounds = new Map();
  function spoken(text) {
    if (!voice || !env.sayUrl) return Promise.resolve(null);
    if (sounds.has(text)) return sounds.get(text);
    const asking = Promise.resolve().then(() => env.sayUrl(text)).then((url) => (typeof url === 'string' && url ? url : null), () => null);
    sounds.set(text, asking);
    asking.then((url) => { if (url === null && sounds.get(text) === asking) sounds.delete(text); });
    return asking;
  }
  // One of her eight tasks, asked of the server: the text it gave, or null (the button says it could not help).
  const ask = (task, data) => (typeof env.sendJson !== 'function' ? Promise.resolve(null)
    : Promise.resolve().then(() => env.sendJson('POST', '/api/guide', { task, data })).then((out) => (out && out.status === 200 && out.json && typeof out.json.text === 'string' ? out.json.text : null), () => null));
  const copied = (text) => env.copy(text).then(() => { said.textContent = 'Copied'; }, () => { said.textContent = 'Select the text and copy it yourself.'; });
  // Save a file, and say what happened. Gives true when it was saved.
  const CANNOT_SAVE = 'That file couldn’t be saved here. Use Copy instead.';
  function saveFile(name, data, type, cannot = CANNOT_SAVE) {
    const saving = env.saveFile ? Promise.resolve().then(() => env.saveFile(name, data, type)) : Promise.resolve(false);
    return saving.then((ok) => Boolean(ok), () => false).then((ok) => { said.textContent = ok ? 'Saved to your downloads.' : cannot; return ok; });
  }
  const go = (route) => env.go(typeof route === 'string' ? route : formatRoute(route));
  const supportHref = (area) => formatRoute({ name: 'support', area: area || null });

  function frame(key, area, screen, withSupport = true) {
    if (env.hush) env.hush();   // a new screen: nothing read aloud carries on over it
    if (shown && shown.session) shown.session.hush();   // nor a clip that was playing
    shown = { key };
    fill(doc, main, el(doc, 'div', { class: 'app-pad jr-page' },
      withSupport ? el(doc, 'div', { class: 'jr-top' }, el(doc, 'a', { class: 'jr-support', attrs: { href: supportHref(area) } }, 'Ask for support')) : null,
      screen, said));
    said.textContent = '';
    env.scrollTop();
    // A new screen takes focus on its heading, so a keyboard or screen-reader user is where the page is. Not on the
    // first screen of a visit: opening a page must not move focus.
    const heading = visited ? firstTag(main, 'h1') : null;
    visited = true;
    if (heading) heading.focus({ preventScroll: true });   // the page is already at its top
  }

  // A change that also moves the address: the screen is drawn once, by the move, not by the change before it (the
  // address still names the old step then, and following it would undo the change).
  function moving(change) {
    busy = true;
    try { return change(); } finally { busy = false; }
  }

  // Words in one of Stretches' gentle boxes that go past work and study: Ask for support opens by itself, once for
  // those words. True when it is being opened. Nothing typed is changed, sent or noted.
  function openGently(areaId, key, text) {
    const words = key + '\n' + text;
    if (offered.has(words)) return false;
    gentle = words;
    go(supportHref(areaId));
    return true;
  }
  // The box's own blur may never be acted on: a tap on Next, Back or "Save and leave" moves the page first. So each of
  // those looks at the step's gentle boxes itself, and opens the sheet instead of moving on.
  function heldBack(areaId) {
    const boxes = viewStep(DEFS[areaId], areaOf(store.get(), areaId), ctx()).blocks.filter((b) => b.kind === 'text' && b.gentle && soundsHeavy(b.value));
    return boxes.some((b) => openGently(areaId, b.key, b.value));
  }

  function stepActions(areaId) {
    const act = (type, extra = {}) => store.dispatch({ type, area: areaId, ...extra });
    return {
      answer: (key, value, at) => act('answer', at === undefined ? { key, value } : { key, value, at }),
      jump(to) {
        const before = store.get();
        const now = areaOf(moving(() => act('jump', { to })), areaId);
        if (store.get() !== before) go({ name: 'step', area: areaId, step: now.step });
      },
      next() {
        if (heldBack(areaId)) return;
        const before = store.get(), was = areaOf(before, areaId);
        const now = areaOf(moving(() => act('next')), areaId);
        if (store.get() === before) return;
        go(now.step === was.step ? { name: 'done', area: areaId } : { name: 'step', area: areaId, step: now.step });
      },
      back() {
        if (heldBack(areaId)) return;
        if (!areaOf(store.get(), areaId).hist.length) { go({ name: 'home' }); return; }
        go({ name: 'step', area: areaId, step: areaOf(moving(() => act('back')), areaId).step });
      },
      leave: () => { if (!heldBack(areaId)) go({ name: 'home' }); },
    };
  }

  // A session's moves: by screen. Where they are afterwards is the next address: the screen they are on, or the
  // finished area when that press finished it. An area gone through again stays lit (done) the whole way, so "done"
  // alone does not say it was finished: finishing leaves them on the same step, with the same history, and the screen
  // put back to its first, where every other move goes to a later screen or another step.
  function sessionActions(areaId) {
    const act = (type, extra = {}) => store.dispatch({ type, area: areaId, ...extra });
    const place = () => {
      const area = areaOf(store.get(), areaId);
      return { name: 'step', area: areaId, step: area.step, screen: screenAt(DEFS[areaId].steps[area.step], area, ctx()) };
    };
    return {
      answer: (key, value, at) => act('answer', at === undefined ? { key, value } : { key, value, at }),
      next() {
        if (heldBack(areaId)) return;
        act('start');   // a session begins with its first Start: its opening is only looked at
        const before = store.get(), was = areaOf(before, areaId);
        moving(() => act('next', { screens: true }));
        if (store.get() === before) return;
        const now = areaOf(store.get(), areaId);
        const finished = now.done && now.step === was.step && now.hist.length === was.hist.length && (now.screen || 0) <= (was.screen || 0);
        go(finished ? { name: 'done', area: areaId } : place());
      },
      back() {
        if (heldBack(areaId)) return;
        const before = store.get();
        moving(() => act('back', { screens: true }));
        go(store.get() === before ? { name: 'home' } : place());
      },
      leave: () => { if (!heldBack(areaId)) go({ name: 'home' }); },
      // a link inside a step ("Make it smaller"): to the first screen of the step it names
      jump(to) {
        const before = store.get();
        moving(() => act('jump', { to }));
        if (store.get() !== before) go(place());
      },
    };
  }

  function showScreen(route) {
    const def = DEFS[route.area], id = route.area;
    // the opening of a session not begun is only looked at: Later leaves the area as it was, not "in progress"
    const looking = !areaOf(store.get(), id).started && viewScreen(def, areaOf(store.get(), id), ctx()).opening;
    if (!looking) store.dispatch({ type: 'start', area: id });
    store.dispatch({ type: 'goto', area: id, step: route.step, screen: route.screen });
    const here = areaOf(store.get(), id);
    // the phone's Back inside a step: an earlier screen of the step they are on
    if (here.step === route.step && Number.isInteger(route.screen) && route.screen < screenAt(def.steps[here.step], here, ctx())) {
      store.dispatch({ type: 'screen', area: id, to: route.screen });
    }
    const view = viewScreen(def, areaOf(store.get(), id), ctx());
    const key = 'screen:' + view.stepId + ':' + view.screen;
    if (shown && shown.key === key && shown.session) { shown.session.update(view); return; }
    const actions = sessionActions(id);
    const session = drawSession(doc, view, actions, {
      jump: actions.jump, stuck: soundsStuck, support: () => go(supportHref(id)), copy: copied, now: env.now, heavy: soundsHeavy, ask,
      gentle: (key2, text) => { openGently(id, key2, text); }, supportHref: supportHref(id),
      ...(env.speak ? { speak: (words, done) => env.speak(words, done), hush: () => { if (env.hush) env.hush(); } } : {}),
      ...(env.audio && env.frame ? { audio: (src) => env.audio(src), frame: (fn) => env.frame(fn) } : {}),
      ...(env.video ? { video: (sources, poster) => env.video(sources, poster) } : {}),
      // their own sentence as sound, from the server: asked only for a signed-in person, when the server has a voice
      ...(env.sayUrl ? { say: spoken, sayOn: () => voice,
        sayReady: () => { if (voice && !warmed && env.sayReady) { warmed = true; env.sayReady(); } } } : {}),
    });
    const warn = store.saving() ? null : el(doc, 'p', { class: 'jr-warn', attrs: { role: 'status' }, text: UNSAVED });
    // at the opening of an area not begun: what her compass said about it
    frame(key, id, [warn, looking ? compassNote(doc, store.get(), id) : null, session.node], false);
    shown.session = session;
    session.focus();
  }

  function showStep(route) {
    const def = DEFS[route.area];
    if (Array.isArray(def.sessions) && def.sessions.length) { showScreen(route); return; }
    const fresh = !areaOf(store.get(), route.area).started;
    store.dispatch({ type: 'start', area: route.area });
    store.dispatch({ type: 'goto', area: route.area, step: route.step });
    const view = viewStep(def, areaOf(store.get(), route.area), ctx());
    const key = 'step:' + view.stepId;
    if (shown && shown.key === key && shown.step) { shown.step.update(view); return; }
    const step = drawStep(doc, view, stepActions(route.area), { stuck: soundsStuck, support: () => go(supportHref(route.area)), copy: copied, now: env.now, ask,
      heavy: soundsHeavy, gentle: (key, text) => { openGently(route.area, key, text); } });
    const warn = store.saving() ? null : el(doc, 'p', { class: 'jr-warn', attrs: { role: 'status' }, text: UNSAVED });
    frame(key, route.area, [warn, fresh ? compassNote(doc, store.get(), route.area) : null, step.node]);
    shown.step = step;
    step.focus();
  }

  // A sheet (the Roadmap): one page with tabs. It is drawn once; a change, or another tab, updates it in place.
  function showSheet(route) {
    const def = DEFS[route.area], id = route.area;
    store.dispatch({ type: 'start', area: id });
    if (def.opens(areaOf(store.get(), id).answers) !== route.tab && def.tabs.indexOf(route.tab) < 4) store.dispatch({ type: 'put', area: id, path: ['sec'], value: route.tab });
    const journey = store.get();
    const view = { tab: route.tab, answers: areaOf(journey, id).answers, ctx: ctx(), lit: allLit(journey), built: { iv: Object.hasOwn(DEFS, 'iv'), cf: Object.hasOwn(DEFS, 'cf'), cfDone: areaOf(journey, 'cf').done }, now: env.now(), moments: momentsOf(journey), proof: proofOf(journey), guide };
    const key = 'sheet:' + id;
    if (shown && shown.key === key && shown.hub) { shown.day = dayKey(view.now); shown.hub.update(view); return; }
    // The page may have been left open overnight: what is on screen was drawn for another day (its week, its month).
    // The first tap after that draws today's page and changes nothing; the tap after it is today's.
    const act = (type, extra) => { if (shown && shown.day !== dayKey(env.now())) { render(); return; } store.dispatch({ type, area: id, ...extra }); };
    const hub = drawHub(doc, view, {
      put: (path, value) => act('put', { path, value }), add: (path, row, first) => act('add', { path, row, first }),
      drop: (path, index) => { const t = env.now(); if (t - droppedAt < SETTLE_MS) return; droppedAt = t; act('drop', { path, index }); },
      go: (tab) => go(tab === 'home' ? { name: 'home' } : { name: 'sheet', area: id, tab }), copy: copied, save: saveFile, say: (text) => { said.textContent = text; }, now: () => env.now(), ask,
    });
    frame(key, id, hub.node);
    shown.hub = hub;
    shown.day = dayKey(view.now);
  }

  // The purpose card as a picture, and what happened.
  function saveImage(sentence) {
    const saving = env.saveImage ? Promise.resolve().then(() => env.saveImage(sentence)) : Promise.resolve(false);
    return saving.then((ok) => Boolean(ok), () => false).then((ok) => { said.textContent = ok ? 'Saved to your downloads.' : 'That picture couldn’t be saved here. Use Copy instead.'; return ok; });
  }

  function showDone(route) {
    const def = DEFS[route.area];
    const onward = AREAS.find((a) => a.group === 'f' && a.built && statusOf(store.get(), a.id) !== 'done');
    const restart = () => { moving(() => store.dispatch({ type: 'restart', area: route.area })); go({ name: 'step', area: route.area, step: 0 }); };
    if (Array.isArray(def.sessions) && def.sessions.length) {
      frame('done:' + route.area, route.area, drawEarned(doc, def, areaOf(store.get(), route.area), ctx(), {
        copy: copied, restart, saveImage: env.saveImage ? saveImage : null,
        download: (name, text) => saveFile(name, text, 'text/plain;charset=utf-8'),
        next: onward ? { id: onward.id, name: onward.name, blurb: onward.blurb } : null, now: env.now,
      }));
      return;
    }
    frame('done:' + route.area, route.area, drawDone(doc, def, areaOf(store.get(), route.area), ctx(), {
      copy: copied,
      download: (name, text) => saveFile(name, text, 'text/plain;charset=utf-8'),
      next: onward ? { id: onward.id, name: onward.name } : null,
      restart,
    }));
  }

  // What the map needs besides the journey: the time, for the goals check-in, and what "Later" does (a week on).
  // Saving to their account, once the server says someone is signed in (journey/sync.mjs). Until then, and for anyone
  // signed out, the journey is on this device only and nothing is said about an account.
  let sync = null, account = null, accountsOn = false, agreed = false;   // agreed: the account is for 17 and under and a parent or guardian agreed to it
  // how far a copy of an area has got, so two copies can be told apart: finished or the step it is on, and how much is in it
  const standing = (def, area) => {
    const n = Object.keys(area.answers || {}).length, much = n + (n === 1 ? ' answer' : ' answers');
    const more = def.summary ? def.summary(area.answers, area.done) : '';
    if (area.done) return 'Finished' + (more ? ' (' + more + ')' : '');
    return def.sheet ? 'In progress' + (more ? ' (' + more + ')' : '') : 'In progress, step ' + (area.step + 1) + ' of ' + def.steps.length + ', ' + much;
  };
  const syncView = () => {
    if (!sync) return null;
    const s = sync.status();
    return { on: s.on, pending: s.pending, offline: s.offline, signedOut: s.signedOut, foreign: s.foreign, refused: s.refused.map((id) => DEFS[id].title),
      choose: (id, which) => sync.choose(id, which), claim: (mine) => sync.claim(mine),
      conflicts: s.conflicts.map((id) => { const c = sync.conflict(id); return { id, name: DEFS[id].title, mine: standing(DEFS[id], c.mine), theirs: standing(DEFS[id], c.theirs.data), when: longDate(Date.parse(c.theirs.updatedAt)) }; }) };
  };
  // not asked their name and age again: the account's are used, where this device has none of its own
  const nameFromAccount = () => {
    const name = account && typeof account.firstName === 'string' ? account.firstName.trim() : '';
    const mine = store.get().profile;
    if (!mine.name && name && AGES.includes(account.ageBand)) store.dispatch({ type: 'profile', name, age: account.ageBand, guardian: agreed });
    // they had said 17 and under on this phone, and the account they signed in to has a parent or guardian's agreement
    else if (agreed && mine.name && mine.age === account.ageBand && mine.guardian !== true) store.dispatch({ type: 'profile', name: mine.name, age: mine.age, guardian: true });
  };
  // What saving has to say changed: only its own line and cards are drawn again. The map does not move, and focus
  // stays where it is, unless the card that held it has gone (then it goes to the map's heading).
  function syncChanged() {
    nameFromAccount();   // after answers that were not theirs are cleared, the name is theirs again
    if (!shown || shown.key !== 'home') return;
    const holder = (function find(node) { if (!node || typeof node.tagName !== 'string') return null; if (String(node.className || '').split(' ').includes('jr-sync')) return node; for (const kid of Array.from(node.childNodes || [])) { const hit = find(kid); if (hit) return hit; } return null; }(main));
    if (!holder) return;
    const held = holds(holder, doc.activeElement);
    fill(doc, holder, syncNote(doc, syncView()));
    if (held && !holds(holder, doc.activeElement)) { const h = firstTag(main, 'h1'); if (h) h.focus(); }
  }
  function startSync(me) {
    if (sync || !me || !me.user || typeof me.user.id !== 'string' || typeof env.sendJson !== 'function') return;
    account = me.user;
    agreed = account.ageBand === AGES[0] && Boolean(me.consents && me.consents.guardian && me.consents.guardian.value === 'Yes');
    sync = createSync({ store, storage: env.storage, defs: DEFS, later: env.later || ((fn, ms) => setTimeout(fn, ms)), onChange: syncChanged,
      api: { get: () => env.fetchJson('/api/journey').then((got) => { if (!got || !got.areas) throw new Error('unreachable'); return got; }), put: (id, body) => env.sendJson('PUT', '/api/journey/' + id, body).then((out) => { if (!out) throw new Error('unreachable'); return out; }) } });
    nameFromAccount();
    sync.start(me.user.id).then(() => { if (shown && shown.key === 'home') render(); });
  }

  const mapOpts = () => ({ saving: store.saving(), go, now: env.now(), sync: syncView(),
    later: () => store.dispatch({ type: 'answer', area: 'gl', key: 'checkinAt', value: daysOn(env.now(), 7) }),
    seen: () => moving(() => store.dispatch({ type: 'answer', area: 'gl', key: 'checkinAt', value: null })),
    // "Does that fit?": "Not quite" goes on to the front door, so the map is not drawn again first
    fit: (answer) => (answer === 'no' ? moving(() => store.dispatch({ type: 'fit', fit: answer })) : store.dispatch({ type: 'fit', fit: answer })) });

  function render() {
    if (busy) return;
    busy = true;
    try { draw(); } catch (e) { rescue(); } finally { busy = false; }
  }

  // A screen could not be drawn (a saved answer this version cannot show). Never a blank page: the map, with a line
  // saying so; and if even the map cannot be drawn, the way to support and to More, where the phone can be cleared.
  function rescue() {
    if (shown && shown.session) shown.session.hush();   // a clip must not play on under the map
    shown = null;
    env.replace('#/');
    env.setTitle(TITLES.home);
    try {
      frame('home', null, drawMap(doc, store.get(), mapOpts()));
      said.textContent = 'That step could not be opened. Your other answers are still here.';
    } catch (e) {
      frame('stuck', null, [el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'Your map could not be opened' }),
        el(doc, 'p', { class: 'jr-lede', text: 'Something saved on this phone could not be read. You can clear this phone’s answers under More and start again.' }),
        el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: 'more.html#phone' } }, 'Open More'))]);
    }
  }

  function draw() {
    const journey = store.get();
    const asked = parseRoute(env.getHash());
    const route = settle(asked, journey, DEFS, env.now());
    const address = formatRoute(route);
    if (route.name !== 'support') gentle = null;
    if (env.getHash() !== address) env.replace(address);
    if (route.name === 'step') { env.setTitle(DEFS[route.area].title); showStep(route); return; }
    if (route.name === 'sheet') { env.setTitle(DEFS[route.area].title); showSheet(route); return; }
    env.setTitle(route.name === 'done' ? DEFS[route.area].title : TITLES[route.name]);
    if (route.name === 'kim') {
      // only while Kim can take a call: otherwise the step itself (its link is not shown then either)
      if (kim !== 'ready' || typeof env.callKim !== 'function') { env.replace('#/' + route.area); draw(); return; }
      frame('kim', route.area, drawKimMoment(doc, { area: route.area }, {
        call: (share) => env.callKim(momentFor(route.area, areaOf(store.get(), route.area).answers, share)),
        back: () => go({ name: 'step', area: route.area, step: null }),
      }));
    }
    else if (route.name === 'done') showDone(route);
    else if (route.name === 'support') {
      frame('support', route.area, drawSupport(doc, { area: route.area, kim: { state: kim }, young: tooYoung(journey), gentle: Boolean(gentle) }), false);
      if (gentle) offered.add(gentle);   // counted as shown only now that it is
    }
    else if (route.name === 'welcome') {
      frame('welcome', null, drawWelcome(doc, journey, {
        // then Kiran's welcome and Career Compass, in place of the front door (the owner's decision, 13 December 2026);
        // the front door stays on the map as "Change what I need today"
        start: (name, age) => { moving(() => store.dispatch({ type: 'profile', name, age, guardian: agreed && age === AGES[0] })); go('#/cc'); },
        wrongAge: () => store.dispatch({ type: 'profile', name: journey.profile.name, age: '' }),
      }, { guardianWay: accountsOn && !account, kimCalls }));
    } else if (route.name === 'today') {
      frame('today', null, drawToday(doc, journey, {
        // straight into what it points to (Later there returns to the map); the map for "everything", and for anyone stuck,
        // so they see what they said named, and are asked "Does that fit?", first (the two-minute check). "I don't know
        // what I want yet" is named too, but it is their own words: Purpose opens, and the map asks when they come back.
        choose: (t) => { moving(() => { store.dispatch({ type: 'today', ...t }); if (t.job) addInterview((action) => store.dispatch(action), () => store.get(), t.job, env.now()); }); go(t.need && t.need !== 'stuck' ? recommend(store.get()).href : '#/'); },
      }));
    } else if (route.name === 'me') frame('me', null, drawProfile(doc, journey));
    else if (route.name === 'certificate') frame('certificate', null, drawCertificate(doc, journey, { print: () => { if (env.print) env.print(); } }));
    else frame('home', null, drawMap(doc, journey, mapOpts()));
  }

  store.subscribe(() => render());
  render();

  // What the server says about Kim, once: until it answers (or if it never does), she is not offered.
  // (Who is signed in is asked only where there are accounts: without them the server has no such address.)
  env.fetchJson('/api/health')
    .then((health) => (health && health.accounts ? env.fetchJson('/api/me').then((me) => [health, me]) : [health, null]))
    .then(([health, me]) => {
      const kimWas = kim;
      kim = kimCalls ? kimState(health, Boolean(me)) : 'paused';
      accountsOn = Boolean(health && health.accounts);
      startSync(me);
      // An agreement saved on this phone stands only while the account it came from is signed in. Once the server has
      // answered and that is not so (signed out, the sign-in ended, accounts off), it goes. With no answer (offline) it stays.
      const saved = store.get().profile;
      if (health && !agreed && saved.guardian === true) store.dispatch({ type: 'profile', name: saved.name, age: saved.age });
      const was = guide, spoke = voice;
      guide = Boolean(health && health.guide === true && me && me.user);
      voice = Boolean(health && health.say === true && me && me.user);
      // The welcome and the front door show nothing of Kim: they are not drawn again for her (that emptied a name just
      // typed, and sent the door back to its first question). The welcome is, only for someone too young, whose way in
      // follows whether there are accounts.
      const plain = shown && (shown.key === 'welcome' || shown.key === 'today');
      if (shown && (shown.key === 'support' || (kim !== kimWas && !plain) || (shown.key === 'welcome' && tooYoung(store.get())) || ((guide !== was || voice !== spoke) && !plain))) render();
    })
    .catch(() => {});

  // The storage may have changed behind the page (cleared on More, another tab): read it again and draw.
  const reload = () => { store.reload(); render(); };

  // the connection is back: what is waiting for their account is tried again
  const online = () => (sync ? sync.retry() : Promise.resolve());

  return { render, reload, online, store, areas: AREAS };
}
