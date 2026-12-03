// A Roadmap page with a working document behind it, for the tests: every action goes through the real reducer and the
// page is updated with the result, as journey/page.mjs does. screen(tab, start, ctx, { now, saves }).
import { fakeDocument, all, byTag, fire } from './fake-dom.mjs';
import { drawHub } from '../../../journey/roadmap/all.mjs';
import { roadmap } from '../../../journey/content/roadmap.mjs';
import { reduce, newJourney, areaOf } from '../../../journey/engine.mjs';
import { nodeText } from '../../../journey/text.mjs';

export const NOW = new Date(2026, 10, 25, 12).getTime();   // Wednesday 25 November 2026
export function screen(tab, start = {}, ctx = { name: 'Sam', now: NOW, areas: {} }, opts = {}) {
  const doc = fakeDocument(), defs = { rm: roadmap };
  const out = { doc, said: [], copied: [], files: [], went: [], tab, now: opts.now ?? NOW };
  out.clock = { t: out.now, hold: false };
  out.guide = opts.guide === true;   // the server's guide can answer: set it to true later to see a screen take it up
  // The time of a tap, for the double-tap guards. Taps are a second apart, as a person's are, unless a test holds the
  // clock (clock.hold = true) to make the two halves of a double tap itself.
  let j = reduce(newJourney(1), { type: 'profile', name: ctx.name || 'Sam', age: '18 to 25' }, defs, 2);
  for (const [k, v] of Object.entries(start)) j = reduce(j, { type: 'put', area: 'rm', path: [k], value: v }, defs, 3);
  const answers = () => areaOf(j, 'rm').answers;
  const show = () => ({ tab: out.tab, answers: answers(), ctx: { ...ctx, now: out.now }, lit: true, built: opts.built || { iv: false, cf: false }, now: out.now, moments: opts.moments || answers().moments || [], proof: opts.proof || [], guide: out.guide === true });
  const act = (action) => { j = reduce(j, { area: 'rm', ...action }, defs, out.now); out.hub.update(show()); };
  const saves = opts.saves !== false;
  out.hub = drawHub(doc, show(), {
    put: (path, value) => act({ type: 'put', path, value }), add: (path, row, first) => act({ type: 'add', path, row, first }), drop: (path, index) => act({ type: 'drop', path, index }),
    go: (to, want) => { out.went.push(to); out.want = want; if (to !== 'home') { out.tab = to === 'kit' ? 'aim' : to; out.hub.update(show()); } }, copy: (text) => out.copied.push(text), say: (text) => out.said.push(text), now: opts.clock || (() => (out.clock.hold ? out.clock.t : (out.clock.t += 1000))),
    ...(opts.ask ? { ask: opts.ask } : {}),
    save: async (name, data, type, cannot) => { out.files.push([name, data, type]); if (!saves) out.said.push(cannot); return saves; },
  });
  // go as a screen of the Roadmap goes (with what the next screen is opened for)
  out.hub.go = (to, want) => out.hub.actions.go(to, want);
  const panel = () => all(out.hub.node, (e) => e.className.split(' ').includes('jr-rm-panel'))[0];
  const labelled = (label, nth) => { const l = byTag(panel(), 'label').filter((x) => x.textContent.startsWith(label))[nth]; return all(panel(), (e) => e.getAttribute('id') === l.getAttribute('for'))[0]; };
  // every button under a node that is not inside something hidden
  const shown = (node) => (!node || typeof node.tagName !== 'string' || node.hidden ? [] : [...(node.tagName === 'button' ? [node] : []), ...node.childNodes.flatMap(shown)]);
  return Object.assign(out, {
    answers, panel, node: out.hub.node, text: () => nodeText(panel()),
    box: (label, nth = 0) => labelled(label, nth),
    type(label, value, nth = 0) { const b = labelled(label, nth); b.value = value; fire(b, 'input'); return b; },
    button: (label, nth = 0) => shown(panel()).filter((b) => b.textContent === label)[nth],
    press(label, nth = 0) { const b = out.button(label, nth); if (!b) throw new Error('no button: ' + label); return fire(b, 'click'); },
    at(now) { out.now = now; out.hub.update(show()); return out; },
    // screens that come one at a time (plan 7): on by n, each a tap of its own
    next(n = 1) { for (let i = 0; i < n; i += 1) { out.clock.t += 1000; out.press('Next'); } return out; },
  });
}
