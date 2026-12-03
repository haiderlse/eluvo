// Confidence Builder's own home (plan 9): "One rung at a time". Her four parts, in the wording of the trial (version
// 1794966428-ef0b, lines 1551 to 1584): the ladder to climb, the proof file, an encouragement message, and the monthly
// check beside the first. It is a screen of the Roadmap, and what it keeps is in the Roadmap's document (climb): the
// ladder as it is being climbed (it starts as the one built in Confidence Builder, and gains smaller rungs), the rungs
// done, what they add to their proof file, and each monthly check.
//   view.proof   the whole proof file (journey/proof.mjs), from the page;   view.want.part   the part to open at
import { el, fill } from '../dom.mjs';
import { answersOf, at as entry } from '../engine.mjs';
import { button } from '../kinds-base.mjs';
import { drawBlock } from '../kinds.mjs';
import { MOST_RUNGS, smallerRung, climbOf, lastCheck } from '../content/roadmap.mjs';
import { SITS, rungsOf } from '../content/confidence.mjs';
import { metVoice } from '../content/stretches.mjs';
import { addTab } from './hub.mjs';

const PARTS = [['ladder', 'My ladder'], ['proof', 'Proof file'], ['encourage', 'Encouragement'], ['check', 'Monthly check']];
const ASK = 'Hi! I’m working on my confidence for job hunting. What’s one thing you think I’m good at?';
const SAME_TAP = 300;
const arr = (v) => (Array.isArray(v) ? v : []);
const said = (v) => typeof v === 'string' && v.trim() !== '';
const p = (doc, cls, text) => el(doc, 'p', { class: cls, text });
const stack = (doc, ...kids) => el(doc, 'div', { class: 'jr-stack' }, kids);

function drawClimb(doc, first, actions) {
  let view = first, part = PARTS.some((x) => x[0] === (first.want && first.want.part)) ? first.want.part : 'ladder', actedAt = -Infinity, rated = {};
  const cfOf = (v) => answersOf(v.ctx, 'cf');
  if (!said(cfOf(first).focus) || rungsOf(cfOf(first)).length === 0) {
    return { node: stack(doc, p(doc, 'jr-note', 'Your ladder is built in Confidence Builder.'), first.built.cf ? el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: '#/cf' } }, 'Confidence Builder')) : null), update() {} };
  }
  const sameTap = () => { const t = typeof actions.now === 'function' ? actions.now() : null; if (t == null) return false; if (t - actedAt < SAME_TAP) return true; actedAt = t; return false; };
  const tabs = PARTS.map(([id, label]) => button(doc, 'jr-rm-stage', label, () => { part = id; draw(); }));
  const body = el(doc, 'div', { class: 'jr-stack' });
  // boxes that are not part of the saved document until their button is pressed
  const loose = (id, label, multi) => { const input = el(doc, multi ? 'textarea' : 'input', { class: 'jr-input', attrs: { id, type: multi ? null : 'text', maxlength: multi ? 280 : 300, rows: multi ? 3 : null } }); return { input, node: el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: id }, text: label }), input) }; };
  const proud = loose('rm-climb-proud', 'Add something you’re proud of', false), reply = loose('rm-climb-reply', 'Paste their reply here', true);
  // the ladder is kept here from their first move on it
  const keep = (ladder) => { const c = view.answers.climb || {}; if (c.for !== cfOf(view).focus || !arr(c.ladder).length) actions.put(['climb'], { ...c, for: cfOf(view).focus, ladder }); };   // the rungs done on an earlier ladder are kept: they are on the map

  function ladderPart() {
    const cf = cfOf(view), c = climbOf(view.answers, cf), voice = metVoice(answersOf(view.ctx, 'sx'));
    const did = (t) => { if (sameTap()) return; keep(c.ladder); actions.add(['climb', 'done'], { t, at: view.now, for: cf.focus }); actions.say(c.next === c.ladder.length - 1 ? 'Top of the ladder!' : 'You did it. That’s in your proof file.'); };
    const notYet = (i, t) => {
      if (sameTap()) return;
      if (c.ladder.length >= MOST_RUNGS) { actions.say('That’s okay. No guilt.'); return; }
      keep(c.ladder);
      actions.put(['climb', 'ladder'], [...c.ladder.slice(0, i), smallerRung(t), ...c.ladder.slice(i)]);
      actions.say('That’s okay. Here’s a smaller rung first. No guilt.');
    };
    return [p(doc, 'jr-small', 'Focus: ' + cf.focus + '. Your go-to tool: ' + (cf.tool || '') + '.'),
      el(doc, 'ol', { class: 'jr-rm-rungs' }, c.ladder.map((t, i) => { const done = c.ticks[i]; return el(doc, 'li', { class: 'jr-rm-rung' + (done ? ' jr-rm-rung-done' : '') },
        el(doc, 'span', { class: 'jr-rm-rung-n', attrs: { 'aria-hidden': 'true' }, text: done ? '✓' : String(i + 1) }),
        stack(doc, el(doc, 'span', { text: t + (done ? ' (done)' : '') }), i === c.next ? stack(doc, voice && voice.reply ? p(doc, 'jr-small', 'Your reply: “' + voice.reply + '”') : null,
          el(doc, 'div', { class: 'jr-row' }, el(doc, 'span', { class: 'jr-small', text: 'How did it go?' }), button(doc, 'app-btn app-btn-plum', 'I did it', () => did(t)), button(doc, 'app-btn app-btn-line', 'Part of it, or not yet', () => notYet(i, t)))) : null)); })),
      c.next === -1 ? el(doc, 'div', { class: 'jr-note jr-ok jr-stack jr-rm-top', attrs: { tabindex: -1 } }, el(doc, 'b', { text: 'You reached the top of your ladder.' }), p(doc, 'jr-fit', 'Re-check your confidence and choose what to work on next.'),
        el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', 'Monthly check', () => { if (sameTap()) return; part = 'check'; draw(); tabs[3].focus(); }))) : null];
  }
  function proofPart() {
    const add = () => { const t = String(proud.input.value || '').trim(); if (!t || sameTap()) return; actions.add(['climb', 'proof'], { text: t.slice(0, 300), at: view.now }); proud.input.value = ''; };
    return [p(doc, 'jr-small', 'When the Doubter speaks up, open this. It grows every time you climb a rung, apply for a job, do an interview or get a kind word.'),
      el(doc, 'ul', { class: 'jr-rm-proofs' }, [...arr(view.proof)].reverse().map((x) => el(doc, 'li', { class: 'jr-rm-proof', text: '✦ ' + x.text }))),
      proud.node, el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', 'Add to my proof file', add))];
  }
  function encouragePart() {
    const add = () => { const t = String(reply.input.value || '').trim(); if (!t || sameTap()) return; actions.add(['climb', 'proof'], { text: 'Someone said: ' + t.slice(0, 280), at: view.now }); reply.input.value = ''; actions.say('Added to your proof file.'); part = 'proof'; draw(); tabs[1].focus(); };
    return [p(doc, 'jr-fit', 'Sometimes other people see our strengths more clearly than we do. Send this to someone you trust:'),
      stack(doc, p(doc, 'jr-copytext', ASK), el(doc, 'div', { class: 'jr-row' }, button(doc, 'jr-add', 'Copy', () => actions.copy(ASK)))),
      reply.node, el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', 'Add to my proof file', add))];
  }
  // each situation's 1 to 10 is drawn once and set in place: a tap stays where it was made
  let scales = [];
  function checkPart() {
    const cf = cfOf(view), firstTime = cf.first || cf.r || {}, last = lastCheck(view.answers, cf);
    const had = (r, s) => Number.isInteger(entry(r, s)), num = (r, s) => (had(r, s) ? entry(r, s) : '-');
    const save = () => {
      const changed = Object.keys(rated);
      if (!changed.length) { actions.say('Rate at least one.'); return; }
      if (sameTap()) return;
      const now = { ...rated }, up = changed.filter((k) => had(firstTime, k) && now[k] > entry(firstTime, k));
      const r = Object.fromEntries(SITS.map(([s]) => [s, now[s] ?? entry(last, s)]).filter(([, n]) => Number.isInteger(n)));
      rated = {};
      actions.add(['climb', 'checks'], { at: view.now, r });
      actions.say(up.length ? up[0] + ': ' + num(firstTime, up[0]) + ' then, ' + now[up[0]] + ' now.' : 'Saved.');
    };
    scales = SITS.map(([s]) => { const block = { kind: 'scale', key: 'r', at: s, name: s }; return { block, ...drawBlock(doc, { ...block, value: rated[s] }, (key, value, where) => { rated = { ...rated, [where]: value }; setScales(); }, {}) }; });
    return [p(doc, 'jr-fit', 'Let’s see how your confidence has changed. Re-rate each situation.'),
      ...SITS.map(([s], n) => el(doc, 'div', { class: 'jr-card' }, el(doc, 'b', { text: s }), p(doc, 'jr-small', 'First time: ' + num(firstTime, s) + ' • Last: ' + num(last, s)), scales[n].node)),
      el(doc, 'div', { class: 'jr-row' }, button(doc, 'app-btn app-btn-plum', 'Save my check', save), first.built.cf ? el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/cf/3' } }, 'Start a new ladder') : null)];
  }
  const setScales = () => { for (const sc of scales) sc.update({ ...sc.block, value: rated[sc.block.at] }); };
  const DRAW = { ladder: ladderPart, proof: proofPart, encourage: encouragePart, check: checkPart };
  // what a part shows, so that typing or a tick elsewhere never redraws it under their fingers
  const sig = () => JSON.stringify([part, part === 'check' ? lastCheck(view.answers, cfOf(view)) : part === 'proof' ? arr(view.proof).map((x) => x.text) : part === 'ladder' ? [climbOf(view.answers, cfOf(view)), cfOf(view).tool] : 0]);
  let shown = null;
  function draw() {
    tabs.forEach((b, n) => b.setAttribute('aria-pressed', String(PARTS[n][0] === part)));
    const now = sig();
    if (now === shown) { if (part === 'check') setScales(); return; }
    const held = doc.activeElement && typeof doc.activeElement.textContent === 'string' ? doc.activeElement.textContent : null;
    shown = now;
    fill(doc, body, DRAW[part]());
    // a button that was drawn again keeps focus by its words (the next rung's "I did it")
    // the top of the ladder: the last "I did it" has gone, and the note says where they are
    const top = part === 'ladder' && held === 'I did it' ? Array.from(body.childNodes).find((n) => n && n.className && n.className.split(' ').includes('jr-rm-top')) : null;
    if (top) { top.focus(); return; }
    if (held) { const again = Array.from(body.childNodes).flatMap(function all(n) { return n && n.tagName ? [n, ...Array.from(n.childNodes || []).flatMap(all)] : []; }).find((n) => n.tagName.toLowerCase() === 'button' && n.textContent === held); if (again && doc.activeElement !== again && !tabs.includes(doc.activeElement)) again.focus(); }
  }
  draw();
  return { node: stack(doc, el(doc, 'div', { class: 'jr-rm-stages', attrs: { role: 'group', 'aria-label': 'Parts' } }, tabs), body), update(next) { view = next; draw(); } };
}

addTab('ladder', drawClimb);
