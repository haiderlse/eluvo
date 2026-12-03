// The journey's addresses (journey/route.mjs): each step has one, so the phone's Back button steps back and a reload
// stays put. A wrong, old or shared address always lands somewhere the person may be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, formatRoute, settle } from '../../journey/route.mjs';
import { newJourney, reduce } from '../../journey/engine.mjs';
import { DEFS } from '../../journey/areas.mjs';

const run = (j, ...actions) => actions.reduce((acc, a) => reduce(acc, a, DEFS, 9), j);
const sam = () => run(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' });
const ans = (key, value) => ({ type: 'answer', area: 'pp', key, value });
const NEXT = { type: 'next', area: 'pp' };
const atStep2 = () => run(sam(), ans('know', 'Not yet'), NEXT, ans('reasons', ['Helping my family']), NEXT);

test('parseRoute reads the four kinds of address', () => {
  assert.deepEqual(parseRoute(''), { name: 'home' });
  assert.deepEqual(parseRoute('#/'), { name: 'home' });
  // Changed on purpose 2026-11-27 (plan 4): a step's address may name a screen inside it; without one, screen is null.
  assert.deepEqual(parseRoute('#/pp/3'), { name: 'step', area: 'pp', step: 2, screen: null });
  assert.deepEqual(parseRoute('#/pp/done'), { name: 'done', area: 'pp' });
  assert.deepEqual(parseRoute('#/pp'), { name: 'step', area: 'pp', step: null, screen: null }, 'an area with no step: wherever they are in it');
  assert.deepEqual(parseRoute('#/support'), { name: 'support', area: null });
  assert.deepEqual(parseRoute('#/support/pp'), { name: 'support', area: 'pp' });
});

test('anything else is home', () => {
  // Changed on purpose 2026-11-25 (plan 3): a word after an area is now read as a tab (the Roadmap's); for an area with
  // steps, settle() sends it home.
  assert.deepEqual(parseRoute('#/pp/abc'), { name: 'sheet', area: 'pp', tab: 'abc' });
  assert.deepEqual(settle(parseRoute('#/pp/abc'), sam(), DEFS), { name: 'home' });
  for (const hash of ['#/pp/ab', '#/pp/abcdefghi', '#/pp/a-b', '#/pp/0', '#/pp/-1', '#/pp/1.5', '#/pp/3/4/1', '#/<script>', '#/__proto__/1', '#pp/3', '#/PP/3', '#/' + 'a'.repeat(500), null, undefined, 42]) {
    assert.deepEqual(parseRoute(hash), { name: 'home' }, String(hash));
  }
  assert.deepEqual(parseRoute('#/pp/999'), { name: 'step', area: 'pp', step: 998, screen: null }, 'a big number is a number: settle() brings it back');
});

test('formatRoute is the reverse, with steps counted from 1', () => {
  const routes = [{ name: 'home' }, { name: 'step', area: 'pp', step: 0, screen: null }, { name: 'step', area: 'pp', step: 8, screen: null }, { name: 'done', area: 'pp' }, { name: 'support', area: null }, { name: 'support', area: 'pp' }];
  assert.deepEqual(routes.map(formatRoute), ['#/', '#/pp/1', '#/pp/9', '#/pp/done', '#/support', '#/support/pp']);
  for (const r of routes) assert.deepEqual(parseRoute(formatRoute(r)), r);
  assert.equal(formatRoute({ name: 'welcome' }), '#/');
  assert.equal(formatRoute({ name: 'step', area: 'pp', step: null }), '#/pp');
});

test('settle: nobody without a name and an age of 18 or more sees anything but the welcome, except support', () => {
  const fresh = newJourney(0);
  assert.deepEqual(settle({ name: 'home' }, fresh, DEFS), { name: 'welcome' });
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: 8 }, fresh, DEFS), { name: 'welcome' });
  const young = run(fresh, { type: 'profile', name: 'Sam', age: '17 and under' });
  assert.deepEqual(settle({ name: 'done', area: 'pp' }, young, DEFS), { name: 'welcome' });
  assert.deepEqual(settle({ name: 'support', area: 'pp' }, fresh, DEFS), { name: 'support', area: 'pp' }, 'support is for everyone');
  assert.deepEqual(settle({ name: 'support', area: 'nope' }, young, DEFS), { name: 'support', area: null });
});

test('settle: an unknown area, or one not built yet, is home', () => {
  assert.deepEqual(settle({ name: 'step', area: 'zz', step: 0 }, sam(), DEFS), { name: 'home' });
  // Changed on purpose 2026-11-25 (plan 2): Values is built now; the Roadmap is the area not built yet.
  // Changed on purpose 2026-11-25 (plan 3): the Roadmap is built now; Interview Ready is the area not built yet.
  // Changed on purpose 2026-12-03 (plan 8): every area is built now, so this is shown with Interview Ready left out.
  const { iv, ...without } = DEFS;
  assert.ok(iv);
  assert.deepEqual(settle({ name: 'step', area: 'iv', step: 0 }, sam(), without), { name: 'home' });
  assert.deepEqual(settle({ name: 'done', area: 'iv' }, sam(), without), { name: 'home' });
  assert.deepEqual(settle({ name: 'home' }, sam(), DEFS), { name: 'home' });
});

test('settle: a step past the furthest they have reached becomes the furthest', () => {
  // Changed on purpose 2026-11-27 (plan 4): Purpose is a session, so its step routes carry the screen too.
  const j = atStep2();
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: 8 }, j, DEFS), { name: 'step', area: 'pp', step: 2, screen: 0 });
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: 998 }, j, DEFS), { name: 'step', area: 'pp', step: 2, screen: 0 });
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: 1 }, j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 0 }, 'an earlier step is theirs to open');
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: null }, j, DEFS), { name: 'step', area: 'pp', step: 2, screen: 0 });
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: 5 }, sam(), DEFS), { name: 'step', area: 'pp', step: 0, screen: 0 });
});

test('settle: the finished screen of an area that is not finished is its current step', () => {
  assert.deepEqual(settle({ name: 'done', area: 'pp' }, atStep2(), DEFS), { name: 'step', area: 'pp', step: 2, screen: 0 });
});

test('settle: the finished screen of a finished area stays, and any of its steps may be opened', () => {
  const answers = { know: 'Not yet', reasons: ['Helping my family'], energy: ['Being active or outdoors'], help: ['Kids'], comefor: ['Ideas'], noticing: 'Yes, that’s me', doWhat: 'help kids', why: 'I can help my family', tests: 'Yes', spoke: 'None, it felt fine', test: 'Not right now' };
  let j = sam();
  for (let i = 0; i < 9; i += 1) {
    for (const [key, value] of Object.entries(answers)) j = reduce(j, ans(key, value), DEFS, 9);
    j = reduce(j, NEXT, DEFS, 9);
  }
  assert.deepEqual(settle({ name: 'done', area: 'pp' }, j, DEFS), { name: 'done', area: 'pp' });
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: 8 }, j, DEFS), { name: 'step', area: 'pp', step: 8, screen: 0 });
});

// ---------- plan 2 ----------
const litArea = { step: 0, hist: [], started: true, done: true, doneAt: 5, answers: {} };
const allFive = () => ({ ...sam(), areas: { pp: litArea, vl: litArea, gl: litArea, st: litArea, sx: litArea } });

test('#/certificate is an address of its own', () => {
  assert.deepEqual(parseRoute('#/certificate'), { name: 'certificate' });
  assert.equal(formatRoute({ name: 'certificate' }), '#/certificate');
  assert.deepEqual(parseRoute('#/certificate/pp'), { name: 'home' });
  assert.deepEqual(parseRoute('#/certificates'), { name: 'home' });
});

test('settle: #/certificate before all five are done lands on the map; after, it stays; never before the welcome', () => {
  assert.deepEqual(settle({ name: 'certificate' }, sam(), DEFS), { name: 'home' });
  const four = allFive(); delete four.areas.sx;
  assert.deepEqual(settle({ name: 'certificate' }, four, DEFS), { name: 'home' });
  assert.deepEqual(settle({ name: 'certificate' }, allFive(), DEFS), { name: 'certificate' });
  assert.deepEqual(settle({ name: 'certificate' }, { ...allFive(), profile: { name: '', age: '' } }, DEFS), { name: 'welcome' });
});

// ---------- plan 3: the Roadmap is one page with tabs ----------
test('the Roadmap\'s addresses parse and format; a tab that does not exist is home', () => {
  for (const tab of ['aim', 'resume', 'linkedin', 'cover', 'month', 'tracker', 'checkin', 'review']) {
    assert.deepEqual(parseRoute('#/rm/' + tab), { name: 'sheet', area: 'rm', tab });
    assert.equal(formatRoute({ name: 'sheet', area: 'rm', tab }), '#/rm/' + tab);
    assert.deepEqual(settle({ name: 'sheet', area: 'rm', tab }, sam(), DEFS), { name: 'sheet', area: 'rm', tab });
  }
  assert.deepEqual(settle(parseRoute('#/rm/nonsense'), sam(), DEFS), { name: 'home' });
  assert.deepEqual(settle(parseRoute('#/pp/tracker'), sam(), DEFS), { name: 'home' }, 'a tab of an area that has steps');
  assert.deepEqual(parseRoute('#/rm/Tracker'), { name: 'home' });
  assert.deepEqual(parseRoute('#/rm/tracker/x'), { name: 'home' });
});

test('settle: #/rm, #/rm/done and #/rm/3 open the Roadmap’s home (plan 7); #/rm/kit opens the kit section last open (the aim at first); nobody without a name and an age sees it', () => {
  for (const hash of ['#/rm', '#/rm/done', '#/rm/3', '#/rm/base']) assert.deepEqual(settle(parseRoute(hash), sam(), DEFS), { name: 'sheet', area: 'rm', tab: 'base' }, hash);
  assert.deepEqual(settle(parseRoute('#/rm/kit'), sam(), DEFS), { name: 'sheet', area: 'rm', tab: 'aim' });
  const later = run(sam(), { type: 'put', area: 'rm', path: ['sec'], value: 'cover' });
  assert.deepEqual(settle(parseRoute('#/rm'), later, DEFS), { name: 'sheet', area: 'rm', tab: 'base' });
  assert.deepEqual(settle(parseRoute('#/rm/kit'), later, DEFS), { name: 'sheet', area: 'rm', tab: 'cover' });
  assert.deepEqual(settle(parseRoute('#/rm/tracker'), newJourney(0), DEFS), { name: 'welcome' });
});

// ---------- plan 4: a screen inside a step ----------
const NX = { type: 'next', area: 'pp', screens: true };
// Sam in the session: the question answered, then two reasons, so the podium is the screen they are on.
const atPodium = () => run(sam(), { type: 'start', area: 'pp' }, NX, ans('know', 'Not yet'), NX, ans('reasons', ['Helping my family', 'Getting out of a rut']), NX);

test('a screen part in the address: parsed, written back, and nonsense goes home', () => {
  assert.deepEqual(parseRoute('#/pp/3/2'), { name: 'step', area: 'pp', step: 2, screen: 1 });
  assert.deepEqual(parseRoute('#/pp/3/99'), { name: 'step', area: 'pp', step: 2, screen: 98 });
  for (const bad of ['#/pp/3/0', '#/pp/3/x', '#/pp/3/100', '#/pp/3/01', '#/pp/done/2', '#/rm/tracker/2', '#/pp/3/2/1', '#/support/pp/2', '#/certificate/1/2']) {
    assert.deepEqual(parseRoute(bad), { name: 'home' }, bad);
  }
  assert.equal(formatRoute({ name: 'step', area: 'pp', step: 2, screen: 1 }), '#/pp/3/2');
  assert.equal(formatRoute({ name: 'step', area: 'pp', step: 2, screen: 0 }), '#/pp/3');
  assert.equal(formatRoute({ name: 'step', area: 'pp', step: 2 }), '#/pp/3');
  assert.deepEqual(parseRoute(formatRoute({ name: 'step', area: 'pp', step: 2, screen: 1 })), { name: 'step', area: 'pp', step: 2, screen: 1 });
});

test('settle: Purpose opens where they are, to the screen, and an address cannot run ahead of them', () => {
  const j = atPodium();
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: null, screen: null }, j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 });
  assert.deepEqual(settle(parseRoute('#/pp/2/2'), j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 });
  assert.deepEqual(settle(parseRoute('#/pp/2'), j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 0 }, 'a step address with no screen is its first');
  assert.deepEqual(settle(parseRoute('#/pp/2/3'), j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 }, 'pulled back to theirs');
  assert.deepEqual(settle(parseRoute('#/pp/1/2'), j, DEFS), { name: 'step', area: 'pp', step: 0, screen: 1 }, 'a step they have passed: any of its screens');
  assert.deepEqual(settle(parseRoute('#/pp/1/9'), j, DEFS), { name: 'step', area: 'pp', step: 0, screen: 1 });
  assert.deepEqual(settle({ name: 'done', area: 'pp' }, j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 }, 'not finished: where they are');
});

test('settle: a screen that does not show for their answers gives the shown one below it', () => {
  const j = run(sam(), { type: 'start', area: 'pp' }, NX, ans('know', 'Not yet'), NX, ans('reasons', ['Helping my family']));
  assert.deepEqual(settle(parseRoute('#/pp/2/2'), j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 0 });
  // the podium was where they were, then a reason was unpicked (in another tab): the reasons screen
  const unpicked = run(atPodium(), ans('reasons', ['Helping my family']));
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: null, screen: null }, unpicked, DEFS), { name: 'step', area: 'pp', step: 1, screen: 0 });
});

// Every area of the app is a session now (plan 6), so this is proved on a made-up area with her steps and no sessions.
test('settle: an area without sessions takes no screen', () => {
  const plain = { ...DEFS, st: { ...DEFS.st, sessions: undefined, steps: DEFS.st.steps.map((s) => ({ ...s, screens: undefined })) } };
  assert.deepEqual(settle(parseRoute('#/st/1/2'), sam(), plain), { name: 'step', area: 'st', step: 0 });
  assert.equal(formatRoute(settle(parseRoute('#/st/1/2'), sam(), plain)), '#/st/1');
});

// Plan 4's final review: an address past where they can go gave their step's first screen, moving them back a screen.
test('settle: an address past where they can go is pulled back to their own screen', () => {
  const j = atPodium();
  assert.deepEqual(settle(parseRoute('#/pp/3'), j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 });
  assert.deepEqual(settle(parseRoute('#/pp/9/2'), j, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 });
});

test('settle: going through a finished area again, its address opens their own screen', () => {
  const j = atPodium();
  const again = { ...j, areas: { ...j.areas, pp: { ...j.areas.pp, done: true, doneAt: 3 } } };
  assert.deepEqual(settle({ name: 'step', area: 'pp', step: null, screen: null }, again, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 });
  assert.deepEqual(settle(parseRoute('#/pp/2/2'), again, DEFS), { name: 'step', area: 'pp', step: 1, screen: 1 });
});
