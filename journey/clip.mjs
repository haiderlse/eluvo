// A clip (the sessions design, section 5; plan 5): the guide's words as sound, with the time of each word, so the
// words light up on screen as they are said. Pure functions: nothing here plays or draws.
//   A clip (journey/clips/data.mjs): { src, seconds, parts: [{ line, text, times: [[start, end], …], own }] }
//     one part per sentence said; `text` is that sentence as her line has it; one time pair per word of it;
//     own: true   the words on screen after this part, up to the next part, are the person's own (their why, a date):
//                 the voice does not say them and pauses while they show.
//     then        her own words that lead into theirs in that pause ("by around"): shown, not said, not highlighted
// The voice is recorded once and her lines can change, so the fit is checked every time: when a part's words are not in
// its line, there are no captions, and the screen shows her lines as text with no clip.
const WORDY = /[\p{L}\p{N}]/u;
const EDGES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su;
export const SOON = 0.15;        // their words show this long after the voice stops
const LONG_PAUSE = 1;     // a pause with nothing of theirs to show is passed over when it is longer than this

// The lines a Watch screen reads, in order: her lines, then her labels and notes on that screen.
export function watchTexts(view) {
  const notes = (view.blocks || []).filter((b) => (b.kind === 'label' || b.kind === 'info') && typeof b.text === 'string').map((b) => (b.lead || '') + b.text);
  return [...(view.say || []), ...notes];
}

// The words on screen after an `own` part, as spans of its beat: her words that lead in (part.then, "by around"), then
// theirs, highlighted, for as long as the voice waits. null when her lead-in words are not there (they have changed).
function ownWords(words, part, pauseEnd) {
  const end = part.times[part.times.length - 1][1], soon = end + SOON, spans = [];
  let rest = words;
  if (part.then) {
    if (!rest.startsWith(part.then)) return null;
    spans.push({ text: part.then, at: [soon, soon], theirs: false });
    rest = rest.slice(part.then.length).trim();
  }
  const [, open, core, close] = EDGES.exec(rest);
  if (!WORDY.test(core)) {
    if (rest) spans.push({ text: rest, at: [end, end], theirs: false });
    return { spans, skip: !part.then && pauseEnd - end > LONG_PAUSE ? [end + 0.25, pauseEnd - SOON] : null };
  }
  spans.push(...[open && { text: open, at: [end, end], theirs: false }, { text: core, at: [soon, pauseEnd], theirs: true }, close && { text: close, at: [soon, soon], theirs: false }].filter(Boolean));
  // what a voice would say in this pause: her words that lead in, then theirs (the server plan, part 4)
  return { spans, skip: null, say: { at: soon, until: pauseEnd, text: (part.then ? part.then + ' ' : '') + core } };
}

const NUMBER = /^\s*(\d+\.)?\s*$/;   // all that may stand before a sentence unsaid: a list's number
const wordy = (ch) => typeof ch === 'string' && WORDY.test(ch);

// captionsOf(clip, texts) -> null | { seconds, beats: [{ at: [start, end], spans: [{ text, at, theirs }] }], skips, says }
//   texts: the lines on screen, in order (watchTexts). A beat is one sentence; it lasts until the next begins.
//   skips: [[from, to]] stretches of silence to pass over (a pause kept for words this person does not have).
//   says: [{ at, until, text }] the person's own words a voice may say in the pause kept for them (from `at`; the
//         clip goes on at `until`).
// The fit is exact. Every line has a sentence said; each sentence is found whole, as whole words, in the order said;
// and no word is on screen unsaid, but a number before a sentence and the words an `own` part pauses for.
export function captionsOf(clip, texts) {
  if (!clip || !Array.isArray(clip.parts) || !clip.parts.length || !Array.isArray(texts)) return null;
  const cursor = new Map(), lastOn = new Map(), beats = [], skips = [], says = [];
  const startOf = (i) => (i < clip.parts.length ? clip.parts[i].times[0][0] : clip.seconds);
  // the words on a line after part `from`, up to position `to`: theirs when that part pauses for them, else none may be there
  const tail = (line, to, from) => {
    const words = texts[line].slice(cursor.get(line) || 0, to).trim(), part = clip.parts[from];
    if (!part.own) return words === '';
    const made = ownWords(words, part, startOf(from + 1));
    if (!made) return false;
    beats[from].spans.push(...made.spans);
    if (made.skip) skips.push(made.skip);
    if (made.say) says.push(made.say);
    return true;
  };
  for (let i = 0; i < clip.parts.length; i += 1) {
    const p = clip.parts[i], line = texts[p.line];
    if (typeof line !== 'string' || !Array.isArray(p.times) || !p.times.length) return null;
    const from = cursor.get(p.line) || 0, at = line.indexOf(p.text, from), words = p.text.split(' ');
    if (at < 0 || words.length !== p.times.length || wordy(line[at - 1]) || wordy(line[at + p.text.length])) return null;
    const spans = words.map((w, n) => ({ text: w, at: [p.times[n][0], p.times[n][1]], theirs: false }));
    const start = p.times[0][0], before = line.slice(from, at);
    if (lastOn.has(p.line)) { if (!tail(p.line, at, lastOn.get(p.line))) return null; }
    else if (!NUMBER.test(before)) return null;
    else if (before.trim()) spans.unshift({ text: before.trim(), at: [start, start], theirs: false });   // "1." before a sentence
    beats.push({ at: [start, startOf(i + 1)], spans });
    cursor.set(p.line, at + p.text.length);
    lastOn.set(p.line, i);
  }
  if (!texts.every((line, n) => lastOn.has(n))) return null;
  for (const [line, i] of lastOn) if (!tail(line, texts[line].length, i)) return null;
  return { seconds: clip.seconds, beats, skips, says: says.sort((a, b) => a.at - b.at) };
}
