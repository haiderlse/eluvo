// A session: some of an area's steps, shown one screen at a time, each screen drawn by an activity (the sessions
// design, sections 5 and 8). Pure functions over the engine's answers, as journey/engine.mjs is: nothing here draws.
//   def.sessions   [{ id, title, minutes, leave, steps: [step ids] }]
//   step.screens   [{ activity, say (her lines on this screen), done (may they move on), nextLabel, look, clip, open }]
//     say    each entry a line's number, or part of a line: { line, before: text } (up to that text) or { line, from: text }
//     look   how the activity draws it, or a function (answers, ctx) giving that     clip   the clip its Watch plays
//     open   it shows even with no blocks and no lines (a later session's opening)
//   block.screen   the screen it is on (0 when unmarked), or a list of them
import { viewStep, screensOf, screenDone, screenAt, blockScreens } from './engine.mjs';
import { chipOptions } from './text.mjs';

// The activities a screen may name: one file each under journey/activities/.
export const ACTIVITY_NAMES = Object.freeze(['watch', 'one', 'few', 'podium', 'reveal', 'build', 'commit', 'deck', 'pair', 'seats', 'dial', 'rounds']);

// One entry of a screen's `say`: her whole line, or the part of it before or from some of her words. Her question at
// the end of a line can so stand on the next screen, with no letter of hers changed.
function lineOf(lines, entry) {
  if (Number.isInteger(entry)) return lines[entry];
  if (!entry || typeof lines[entry.line] !== 'string') return undefined;
  const line = lines[entry.line];
  if (typeof entry.before === 'string') { const at = line.indexOf(entry.before); return at < 0 ? line : line.slice(0, at).trim(); }
  if (typeof entry.from === 'string') { const at = line.indexOf(entry.from); return at < 0 ? '' : line.slice(at); }
  return undefined;
}


// The session a step is in, with where the step sits in it; null when the area has no session holding it.
// Told who the person is (their answers and context), it leaves out the steps that wait for later for them (a step's
// `wait`: known before they answer anything, unlike a `skip` that follows their answers), and
// lasts as long as the session says it does for them (`minutesFor`); without, it is the whole session.
export function sessionOf(def, stepId, answers, ctx) {
  const s = (Array.isArray(def.sessions) ? def.sessions : []).find((x) => x.steps.includes(stepId));
  if (!s) return null;
  const stepOf = (id) => def.steps.find((st) => st.id === id) || { title: '' };
  const skipped = (id) => { const wait = stepOf(id).wait; return id !== stepId && Boolean(ctx) && typeof wait === 'function' && Boolean(wait(answers || {}, ctx)); };
  const steps = s.steps.filter((id) => !skipped(id));
  const minutes = (ctx && typeof s.minutesFor === 'function' && s.minutesFor(ctx, answers || {})) || s.minutes;
  return { id: s.id, title: s.title, minutes, leave: s.leave, part: steps.indexOf(stepId) + 1, parts: steps.length, holds: steps.map((id) => stepOf(id).title) };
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
  const say = named ? (Array.isArray(own.say) ? own.say.map((entry) => lineOf(base.say, entry)).filter((line) => typeof line === 'string' && line) : []) : first ? base.say : [];
  const session = sessionOf(def, step.id, area.answers, ctx);
  // her why is on the first screen that asks something: a session's opening screen (open) only says what is coming
  const whyAt = shown.find((n) => !(screens[n] && screens[n].open)) ?? shown[0];
  const label = typeof own.nextLabel === 'function' ? own.nextLabel(area.answers, ctx) : own.nextLabel;
  return {
    areaId: base.areaId, areaTitle: base.areaTitle, stepId: base.stepId, index: base.index, title: base.title, time: base.time,
    say, why: screen === whyAt && base.why ? base.why : null,
    blocks: base.blocks.filter((b) => blockScreens(b).includes(screen)),
    canNext: screenDone(step, screen, area.answers, ctx),
    nextLabel: label || (last ? base.nextLabel : 'Next'),
    screen, first, last, opening: first && Boolean(session) && session.part === 1,
    activity: own.activity || null,
    look: (typeof own.look === 'function' ? own.look(area.answers, ctx) : own.look) || null,   // how the activity draws it (quiet: options drawn quieter; art: a drawing)
    clip: own.clip || null,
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
    else if (b.kind === 'picks') lines.push(b.summary, ...b.options.flatMap((o) => [o, b.desc && Object.hasOwn(b.desc, o) ? b.desc[o] : '']));
    else if (b.kind === 'select') lines.push(b.label + ' ' + (b.value || ''));
    else if (b.kind === 'suggest') lines.push(...b.options);
    else if (b.kind === 'link') lines.push(b.label);
    else if (b.kind === 'cards') lines.push(b.heading, ...(b.items || []).flatMap((item) => [...(/\s$/.test(item.title || '') ? [(item.title || '') + (item.text || '')] : [item.title, item.text]), ...(item.more || []).map(([lead, text]) => lead + ': ' + text)]));
    else if (b.kind === 'bars') lines.push(...(b.items || []).map(([label, n]) => label + ': ' + n));
    else if (b.kind === 'scale') lines.push(b.heading, b.note);
  }
  return lines.filter((line) => typeof line === 'string' && line).join('\n');
}

// The home screen's card for an area's session: Start before it begins, Carry on once it has; null when the area has no
// sessions or is done.
export function cardOf(def, area, ctx) {
  if (!Array.isArray(def.sessions) || !def.sessions.length || area.done) return null;
  const s = sessionOf(def, def.steps[area.step].id, area.answers, ctx) || sessionOf(def, def.sessions[0].steps[0], area.answers, ctx);
  return area.started
    ? { kicker: def.title, title: s.title, line: 'Carry on where you left off. Your answers are kept.', button: 'Carry on' }
    : { kicker: def.title, title: s.title, line: 'About ' + s.minutes + ' minutes. You’ll leave with ' + s.leave + '.', button: 'Start' };
}
