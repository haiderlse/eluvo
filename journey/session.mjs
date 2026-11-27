// A session: some of an area's steps, shown one screen at a time, each screen drawn by an activity (the sessions
// design, sections 5 and 8). Pure functions over the engine's answers, as journey/engine.mjs is: nothing here draws.
//   def.sessions   [{ id, title, minutes, leave, steps: [step ids] }]
//   step.screens   [{ activity, say (her lines on this screen, by number), done (may they move on), nextLabel, look }]
//   block.screen   the screen it is on (0 when unmarked)
import { viewStep, screensOf, screenDone, screenAt } from './engine.mjs';
import { chipOptions } from './text.mjs';

// The activities a screen may name: one file each under journey/activities/.
export const ACTIVITY_NAMES = Object.freeze(['watch', 'one', 'few', 'podium', 'reveal', 'build', 'commit']);

const onScreen = (b) => (Number.isInteger(b.screen) ? b.screen : 0);

// The session a step is in, with where the step sits in it; null when the area has no session holding it.
export function sessionOf(def, stepId) {
  const s = (Array.isArray(def.sessions) ? def.sessions : []).find((x) => x.steps.includes(stepId));
  if (!s) return null;
  const titleOf = (id) => (def.steps.find((st) => st.id === id) || { title: '' }).title;
  return { id: s.id, title: s.title, minutes: s.minutes, leave: s.leave, part: s.steps.indexOf(stepId) + 1, parts: s.steps.length, holds: s.steps.map(titleOf) };
}

// The screen they are on, as the session player draws it: her lines and blocks for this screen only, whether they may
// move on, the activity that draws it, and the session around it.
export function viewScreen(def, area, ctx) {
  const step = def.steps[area.step], base = viewStep(def, area, ctx);
  const shown = screensOf(step, area.answers, ctx), screen = screenAt(step, area, ctx);
  const screens = Array.isArray(step.screens) ? step.screens : [];
  const own = screens[screen] || {};
  const first = screen === shown[0], last = screen === shown[shown.length - 1];
  // her lines: those this screen names; when no screen names any, all of them on the first screen
  const named = screens.some((s) => Array.isArray(s.say));
  const say = named ? (Array.isArray(own.say) ? own.say.map((i) => base.say[i]).filter((line) => typeof line === 'string') : []) : first ? base.say : [];
  const session = sessionOf(def, step.id);
  const label = typeof own.nextLabel === 'function' ? own.nextLabel(area.answers, ctx) : own.nextLabel;
  return {
    areaId: base.areaId, areaTitle: base.areaTitle, stepId: base.stepId, index: base.index, title: base.title, time: base.time,
    say, why: first && base.why ? base.why : null,
    blocks: base.blocks.filter((b) => onScreen(b) === screen),
    canNext: screenDone(step, screen, area.answers, ctx),
    nextLabel: label || (last ? base.nextLabel : 'Next'),
    screen, first, last, opening: first && Boolean(session) && session.part === 1,
    activity: own.activity || null,
    look: own.look || null,   // how the activity draws her options (quiet: the ones drawn quieter)
    session,
  };
}

// What "Read this to me" reads: the title (the session's, on its opening screen), her lines, her labels and notes, then
// the options to choose from.
export function speechOf(view) {
  const s = view.opening && view.session ? view.session : null;
  const lines = s ? [s.title, 'About ' + s.minutes + ' minutes', 'You’ll leave with ' + s.leave + '.', ...view.say, 'In this session', ...s.holds]
    : [view.title, ...view.say];
  // each block in the screen's order (her examples are in the sheet, not on the screen)
  for (const b of view.blocks) {
    if ((b.kind === 'label' || b.kind === 'info') && b.text) lines.push((b.lead || '') + b.text);
    else if (b.kind === 'choice') for (const o of b.options) lines.push(...(Array.isArray(o) ? o : [o]));
    else if (b.kind === 'chips') lines.push(...chipOptions(b));
    else if (b.kind === 'starters') lines.push(...b.options);
    else if (b.kind === 'text') lines.push(b.label);
    else if (b.kind === 'sentence') lines.push(b.text || b.empty);
  }
  return lines.filter((line) => typeof line === 'string' && line).join('\n');
}

// The home screen's card for an area's session: Start before it begins, Carry on once it has; null when the area has no
// sessions or is done.
export function cardOf(def, area) {
  if (!Array.isArray(def.sessions) || !def.sessions.length || area.done) return null;
  const s = sessionOf(def, def.steps[area.step].id) || sessionOf(def, def.sessions[0].steps[0]);
  return area.started
    ? { kicker: def.title, title: s.title, line: 'Carry on where you left off. Your answers are kept.', button: 'Carry on' }
    : { kicker: def.title, title: s.title, line: 'About ' + s.minutes + ' minutes. You’ll leave with ' + s.leave + '.', button: 'Start' };
}
