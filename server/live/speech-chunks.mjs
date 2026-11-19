// Groups a reply's sentences into the pieces Ali speaks, one /say each. Fewer, longer pieces let the voice keep
// its flow across sentences. Pure: no I/O, timers injected. Never logs text.
//   - the first piece is the first sentence alone, sent at once (time to the first word);
//     a first sentence under firstMinWords words is held up to holdMs and joined with the next one;
//   - the rest is one piece at the end, flushed early at a sentence boundary once it passes maxRestChars;
//   - no piece is longer than maxPieceChars (an over-long sentence is split at a comma, else between words).

export const AVATAR_TEXT_LIMIT = 1000; // avatar-service AVATAR_MAX_TEXT_CHARS default (and 30 s of audio)
export const MAX_PIECE_CHARS = 300; // about 20 s of speech: well under both avatar limits

const words = (s) => s.split(/\s+/).filter(Boolean).length;

// Splits text into parts of at most max characters: at the last ", " before the cap (a clause boundary, unless that
// would leave a tiny first part), else at the last space, and only mid-word for a single word longer than max.
function split(text, max) {
  const parts = [];
  let rest = text;
  while (rest.length > max) {
    const comma = rest.lastIndexOf(', ', max - 1);
    let cut = comma >= max / 2 ? comma + 1 : rest.lastIndexOf(' ', max);
    if (cut <= 0) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function createSpeechChunker({
  onPiece, firstMinWords = 4, holdMs = 600, maxRestChars = 220, maxPieceChars = MAX_PIECE_CHARS,
  setTimeout: setT = setTimeout, clearTimeout: clearT = clearTimeout,
}) {
  let first = true; // the first piece has not been sent yet
  let held = null; // a short first sentence waiting for the next one
  let timer = null;
  let rest = []; // sentences after the first piece, not sent yet
  let restLen = 0;
  let done = false;

  const len = (list) => list.reduce((n, s) => n + s.length, 0) + Math.max(0, list.length - 1);

  function stopTimer() {
    if (timer !== null) clearT(timer);
    timer = null;
  }

  function sendFirst(sentences) {
    first = false;
    held = null;
    stopTimer();
    onPiece(sentences);
  }

  function flushRest() {
    if (!rest.length) return;
    const piece = rest;
    rest = [];
    restLen = 0;
    onPiece(piece);
  }

  function addRest(s) {
    if (rest.length && restLen + 1 + s.length > maxPieceChars) flushRest();
    rest.push(s);
    restLen = len(rest);
    if (restLen > maxRestChars) flushRest();
  }

  function add(s) {
    if (!first) return addRest(s);
    if (held !== null) {
      const joined = [held, s];
      if (len(joined) <= maxPieceChars) return sendFirst(joined);
      sendFirst([held]);
      return addRest(s);
    }
    if (words(s) >= firstMinWords) return sendFirst([s]);
    held = s;
    timer = setT(() => { timer = null; if (!done && held !== null) sendFirst([held]); }, holdMs);
    timer?.unref?.();
  }

  return {
    sentence(text) {
      if (done) return;
      const s = String(text ?? '').trim();
      if (!s) return;
      for (const part of split(s, maxPieceChars)) add(part);
    },
    end() {
      if (done) return;
      if (held !== null) sendFirst([held]);
      flushRest();
      done = true;
      stopTimer();
    },
    cancel() {
      done = true;
      held = null;
      rest = [];
      restLen = 0;
      stopTimer();
    },
  };
}
