// Kim's own lines for a turn that came to nothing. They go through the avatar, never the brain, so she can always
// say them: her face and voice run on this machine, and only the brain needs the internet.
//   missed  she heard speech but no words (as before)
//   stt     hearing failed on our side (Whisper answered with an error)
//   brain   the brain failed or went quiet before she had said anything
//   cut     the brain failed after she had started: she finishes what arrived, then says this
//   type    the third turn in a row that came to nothing in hearing: she points to the text box
//   hello   the greeting itself failed
// The wordings rotate from a random start, so one is never said twice in a row and calls differ. From the third turn
// in a row that came to nothing she speaks at most once every gapMs, so a noise cannot keep her apologising.
export const MISSED_LINES = Object.freeze([
  'Sorry, I missed that. Say it again?',
  'Sorry, I didn\'t catch that. Could you say it again?',
  'Hmm, I didn\'t quite hear you. One more time?',
  'Sorry, that didn\'t come through. Say it again?',
]);
export const SORRY_LINES = Object.freeze({
  stt: Object.freeze([
    'Sorry, that was a glitch on my end. Could you say that again?',
    'Sorry, something slipped on my side. Can you say it once more?',
    'That one got lost on my end, sorry. Could you repeat it?',
  ]),
  brain: Object.freeze([
    'Sorry, I lost my thread for a second. Could you say that again?',
    'Sorry, I lost my train of thought there. What were you saying?',
    'I lost my thread, sorry. Can you say that once more?',
  ]),
  cut: Object.freeze([
    'Sorry, I lost the rest of that thought. Where were we?',
    'Sorry, my mind went blank there. Could you say that last bit again?',
  ]),
  type: Object.freeze([
    'Sorry, I still can\'t hear you properly. You can also type it below.',
    'I\'m having trouble hearing you today. You can also type it below.',
  ]),
  hello: Object.freeze([
    'Hi, I\'m here. Give me a moment, then tell me what\'s on your mind.',
  ]),
});
export const TYPE_AFTER = 3;
const GAP_MS = 20000;
const HEARING = new Set(['missed', 'stt']); // the kinds typing would get round; a brain failure is not one

export function createSorry({ random = Math.random, now = Date.now, gapMs = GAP_MS } = {}) {
  const at = {}; // kind -> the next wording
  let inARow = 0; // turns in a row that came to nothing
  let lastLate = null; // when she last spoke in a run of TYPE_AFTER or more
  const linesOf = (kind) => (kind === 'missed' ? MISSED_LINES : SORRY_LINES[kind]);
  function next(kind) {
    const lines = linesOf(kind);
    if (at[kind] === undefined) at[kind] = Math.min(lines.length - 1, Math.floor(random() * lines.length));
    const line = lines[at[kind] % lines.length];
    at[kind] += 1;
    return { kind, line };
  }
  return {
    nothing() { inARow += 1; }, // a turn came to nothing (no words, or an error)
    heard() { inARow = 0; lastLate = null; }, // the person's words got through
    // -> { kind, line }, or null when she should stay quiet. kind is what to count: 'type' when she points to the box.
    pick(kind) {
      if (kind === 'hello') return next('hello');
      if (inARow >= TYPE_AFTER) {
        if (lastLate !== null && now() - lastLate < gapMs) return null;
        lastLate = now();
        if (HEARING.has(kind)) return next('type');
      }
      return next(kind);
    },
  };
}
