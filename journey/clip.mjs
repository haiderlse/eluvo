// A clip (the sessions design, section 5; plan 5): the guide's words as sound, with the time of each word, so the
// words light up on screen as they are said. Pure functions: nothing here plays or draws.
//   A clip (journey/clips/data.mjs): { src, seconds, parts: [{ line, text, times: [[start, end], …], own }] }
//     one part per sentence said; `text` is that sentence as her line has it; one time pair per word of it;
//     own: true   the words on screen after this part, up to the next part, are the person's own (their why, a date):
//                 the voice does not say them and pauses while they show.
// The voice is recorded once and her lines can change, so the fit is checked every time: when a part's words are not in
// its line, there are no captions, and the screen shows her lines as text with no clip.
const WORDY = /[\p{L}\p{N}]/u;
const EDGES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su;
const SOON = 0.15;        // their words show this long after the voice stops
const LONG_PAUSE = 1;     // a pause with nothing of theirs to show is passed over when it is longer than this

// The lines a Watch screen reads, in order: her lines, then her labels and notes on that screen.
export function watchTexts(view) {
  const notes = (view.blocks || []).filter((b) => (b.kind === 'label' || b.kind === 'info') && typeof b.text === 'string').map((b) => (b.lead || '') + b.text);
  return [...(view.say || []), ...notes];
}

// The words between two parts (or after the last one on a line), as spans of the beat before.
function between(words, part, pauseEnd) {
  const end = part.times[part.times.length - 1][1];
  if (!part.own) return { spans: [{ text: words, at: [end, end], theirs: false }], skip: null };
  const [, open, core, close] = EDGES.exec(words);
  if (!WORDY.test(core)) {
    return { spans: [{ text: words, at: [end, end], theirs: false }], skip: pauseEnd - end > LONG_PAUSE ? [end + 0.25, pauseEnd - SOON] : null };
  }
  const at = [end + SOON, pauseEnd];
  return { spans: [open && { text: open, at: [end, end], theirs: false }, { text: core, at, theirs: true }, close && { text: close, at: [at[0], at[0]], theirs: false }].filter(Boolean), skip: null };
}

// captionsOf(clip, texts) -> null | { seconds, beats: [{ at: [start, end], spans: [{ text, at, theirs }] }], skips }
//   texts: the lines on screen, in order (watchTexts). A beat is one sentence; it lasts until the next begins.
//   skips: [[from, to]] stretches of silence to pass over (a pause kept for words this person does not have).
export function captionsOf(clip, texts) {
  if (!clip || !Array.isArray(clip.parts) || !clip.parts.length || !Array.isArray(texts)) return null;
  const cursor = new Map(), lastOn = new Map(), beats = [], skips = [];
  const startOf = (i) => (i < clip.parts.length ? clip.parts[i].times[0][0] : clip.seconds);
  // the words left on a line after part `from`, up to position `to`: they join that part's beat
  const tail = (line, to, from) => {
    const words = texts[line].slice(cursor.get(line) || 0, to).trim();
    if (!words) return;
    const made = between(words, clip.parts[from], startOf(from + 1));
    beats[from].spans.push(...made.spans);
    if (made.skip) skips.push(made.skip);
  };
  for (let i = 0; i < clip.parts.length; i += 1) {
    const p = clip.parts[i], line = texts[p.line];
    if (typeof line !== 'string' || !Array.isArray(p.times) || !p.times.length) return null;
    const from = cursor.get(p.line) || 0, at = line.indexOf(p.text, from), words = p.text.split(' ');
    if (at < 0 || words.length !== p.times.length) return null;
    const spans = words.map((w, n) => ({ text: w, at: [p.times[n][0], p.times[n][1]], theirs: false }));
    const start = p.times[0][0];
    if (lastOn.has(p.line)) tail(p.line, at, lastOn.get(p.line));
    else if (line.slice(from, at).trim()) spans.unshift({ text: line.slice(from, at).trim(), at: [start, start], theirs: false });   // "1." before a sentence
    beats.push({ at: [start, startOf(i + 1)], spans });
    cursor.set(p.line, at + p.text.length);
    lastOn.set(p.line, i);
  }
  // what is left of a line after its last part: theirs after an `own` part; otherwise words for another screen
  for (const [line, i] of lastOn) if (clip.parts[i].own) tail(line, texts[line].length, i);
  return { seconds: clip.seconds, beats, skips };
}
