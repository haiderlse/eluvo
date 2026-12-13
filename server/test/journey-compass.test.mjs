// Kiran's welcome and Career Compass (her latest trial), in place of our front door as the way in (the owner's
// decision of 13 December 2026; built straight from her trial, the owner's go-ahead of the same day), and played as a
// session like the rest of the app (the owner's ask, same day). Her words are taken as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJourney, reduce, areaOf } from '../../journey/engine.mjs';
import { DEFS } from '../../journey/areas.mjs';
import { WHERE, SITUATIONS, COMPASS, INVITE, scoresOf, reading, band, scoreFor, areaNote, average, strongest, weakest } from '../../journey/compass.mjs';
import { compass } from '../../journey/content/compass.mjs';
import { compassNote } from '../../journey/screens/compass.mjs';
import { drawMap } from '../../journey/screens/map.mjs';
import { settle, parseRoute } from '../../journey/route.mjs';
import { walker } from './helpers/area-walk.mjs';
import { fakeDocument, byTag } from './helpers/fake-dom.mjs';

const sam = () => reduce(newJourney(0), { type: 'profile', name: 'Sam', age: '18 to 25' }, DEFS, 1);
const SCORES = [6, 7, 4, 5, 3, 2];
const W = walker(compass);
// Sam's way through: a job ASAP, looking for work, the six scores, an idea on Values, and yes
const walk = (journey = 'Yes, let’s go', start = sam()) => W.walk(start, (v, j, { answer }) => {
  const scale = v.blocks.find((b) => b.kind === 'scale');
  if (scale) return answer(j, scale.key, SCORES[Number(scale.key.slice(1))]);
  if (v.stepId === 'cc.where' && v.screen === 0) return answer(j, 'where', 'I want to get a job ASAP');
  if (v.stepId === 'cc.where' && v.screen === 1) return answer(j, 'sit', 'Looking for work');
  if (v.stepId === 'cc.result' && v.screen === 1) return answer(j, 'focus', 'Values');
  if (v.stepId === 'cc.invite') return answer(j, 'journey', journey);
  return j;
});
const rated = () => walk().j;

test('her six areas, in her order, each one of the areas on the map', () => {
  assert.deepEqual(COMPASS.map((c) => c.full), ['Purpose', 'Values', 'Goals', 'Strengths and skills', 'Stretches', 'Roadmap']);
  assert.deepEqual(COMPASS.map((c) => c.id), ['pp', 'vl', 'gl', 'st', 'sx', 'rm']);
  assert.equal(COMPASS[0].q, 'How clear are you on why you want to work right now?');
  assert.equal(COMPASS[5].ten, 'Your resume is ready, you know where to look, and you’d feel okay in an interview.');
  assert.ok(COMPASS.every((c) => c.tip.length === 3 && c.sub && c.desc && c.link));
  assert.equal(WHERE.length, 5);
  assert.deepEqual(WHERE[2], ['I want to get a job ASAP', 'Got it. We’ll keep things moving, and make sure it’s a job that suits you.']);
  assert.deepEqual(SITUATIONS.map((s) => s[0]), ['Working', 'Studying', 'Looking for work', 'Something else or not sure']);
  assert.deepEqual(scoresOf({ c0: 6, c1: '7', c2: 11, c3: 0, c4: 3.5, c5: 2 }), [6, null, null, null, null, 2], 'a score is a whole number from 1 to 10');
});

test('played as a session, like the rest of the app: cards to pick, the dial for each area, her compass, her invitation', () => {
  const opening = W.view(W.begin(sam()));
  assert.deepEqual([opening.session.title, opening.activity, opening.title], ['Your Career Compass', 'one', 'Curiosity first']);
  assert.deepEqual(opening.say, ['Hey Sam. Before anything else, I’m curious about you.', 'Where are you at right now?']);
  const { j, seen, views } = walk();
  assert.equal(areaOf(j, 'cc').done, true);
  assert.deepEqual(seen.filter((s) => s.startsWith('cc.rate/')).map((s) => s.split('/')[2]), ['dial', 'dial', 'dial', 'dial', 'dial', 'dial']);
  const first = views.find((v) => v.stepId === 'cc.where');
  assert.equal(first.blocks.find((b) => b.kind === 'info').text, 'Got it. We’ll keep things moving, and make sure it’s a job that suits you.', 'her reply to their pick');
  const dial = views.find((v) => v.stepId === 'cc.rate');
  assert.deepEqual(dial.say, ['How clear are you on why you want to work right now?']);
  assert.equal(dial.blocks.find((b) => b.kind === 'scale').heading, 'Purpose');
  assert.match(dial.blocks.find((b) => b.kind === 'info').text, /^You can say in a sentence why you want to work/);
  const result = views.find((v) => v.stepId === 'cc.result');
  assert.deepEqual(result.blocks.find((b) => b.kind === 'wheel').scores, SCORES);
  assert.deepEqual(result.blocks.find((b) => b.kind === 'cards').items.map((c) => c.text), ['Values, 7', 'Roadmap, 2']);
  assert.match(result.say[0], /^You’re looking for work, so these scores point to what to bring into your search\. A few of these feel uncertain/);
  const idea = views.filter((v) => v.stepId === 'cc.result' && v.screen === 1).at(-1);
  assert.match(idea.blocks.find((b) => b.kind === 'info').text, /^Pick one value you want more of/);
  const invite = views.find((v) => v.stepId === 'cc.invite');
  assert.equal(invite.say[2], 'Your compass says Roadmap (ready for jobs) is your biggest opportunity. It’s on your map, and we’ll give it extra attention.');
  assert.equal(walk('Not right now').views.at(-1).blocks.find((b) => b.kind === 'info').text, 'No stress at all. I’ll be right here when you’re ready. Your compass is saved.');
  assert.deepEqual(INVITE, ['Yes, let’s go', 'Tell me more first', 'Not right now']);
});

test('it opens after the name and age, and is not one of the map’s areas', () => {
  assert.equal(settle(parseRoute('#/cc'), sam(), DEFS).name, 'step');
  const doc = fakeDocument();
  const before = drawMap(doc, sam());
  assert.match(before.textContent, /Your Career Compass/);
  assert.ok(byTag(before, 'a').some((a) => a.getAttribute('href') === '#/cc' && a.textContent === 'Start the compass'));
  assert.doesNotMatch(before.textContent, /Carry on.*Compass/);
});

test('her reading of the scores, in her four ways', () => {
  assert.equal(reading([8, 8, 7, 9, 6, 8], null), 'You know yourself pretty well already. This is less about fixing and more about where to grow next. Stretches is your biggest opportunity right now.');
  assert.equal(reading([3, 4, 5, 2, 4, 6], 'Studying'), 'You’re studying, so it’s a good time to shape where your path leads. A few of these feel uncertain right now. That’s really normal, and it’s useful to know, not a judgement. Instead of everything at once, let’s pick one. Strengths and skills could be a good place to start.');
  assert.equal(reading([9, 7, 4, 5, 3, 6], null), 'Purpose looks like one of your strongest foundations, and Stretches is your biggest opportunity for growth. You can use the strong one to build the other.');
  assert.equal(reading([6, 5, 6, 5, 6, 5], null), 'Your scores are fairly balanced. Think about which area would make the biggest difference to your next step if it went up by just one point.');
  assert.equal(average([6, 7, 4, 5, 3, 2]), '4.5');
  assert.equal(strongest([6, 7, 4, 5, 3, 2]), 1);
  assert.equal(weakest([6, 7, 4, 5, 3, 2]), 5);
});

test('her bands, and the score shown on each area of the map', () => {
  assert.deepEqual([1, 4, 5, 7, 8, 10].map((v) => band(v).label), ['Needs the most work', 'Needs the most work', 'Room to grow', 'Room to grow', 'Going well', 'Going well']);
  assert.deepEqual([3, 6, 9].map((v) => band(v).key), ['low', 'mid', 'high']);
  const j = rated();
  assert.deepEqual(scoreFor(j, 'vl'), { area: 'Values', v: 7 });
  assert.deepEqual(scoreFor(j, 'rm'), { area: 'Roadmap', v: 2 });
  assert.equal(scoreFor(j, 'iv'), null, 'Interview Ready is not on her compass');
  assert.equal(scoreFor(sam(), 'pp'), null);
});

test('what she says at the start of an area, from its score', () => {
  assert.equal(areaNote({ area: 'Stretches', v: 3 }), 'In your Career Compass you rated Stretches 3 out of 10. That makes this one of your best places to grow, so it’s worth taking your time here.');
  assert.equal(areaNote({ area: 'Goals', v: 6 }), 'You rated Goals 6 out of 10 in your compass. There’s room to grow, and this is where we do it.');
  assert.equal(areaNote({ area: 'Values', v: 9 }), 'You rated Values 9 out of 10 in your compass. Nice. This will help you put it into words.');
});

test('on the map: each area’s score in her bands, and the compass to see again', () => {
  const doc = fakeDocument(), after = drawMap(doc, rated()).textContent;
  assert.match(after, /Compass Values: 7\/10 • Room to grow/);
  assert.match(after, /Compass Roadmap: 2\/10 • Needs the most work/);
  assert.match(after, /Numbers on the map are your Career Compass scores\. Lower means more to work on there\./);
  assert.match(after, /My Career Compass/);
  assert.doesNotMatch(after, /Start the compass/);
});

test('at the start of an area not begun, what she says about its score', () => {
  const doc = fakeDocument(), j = rated();
  assert.match(compassNote(doc, j, 'sx').textContent, /In your Career Compass you rated Stretches 3 out of 10\./);
  assert.equal(compassNote(doc, j, 'iv'), null);
  assert.equal(compassNote(doc, sam(), 'pp'), null);
});
