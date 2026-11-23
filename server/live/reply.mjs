// Streaming parser for Live Kim replies.
// Contract: first line "@@EMO <emotion>", then spoken text, last line "@@STATE {json}".
// Neither marker line is ever spoken. onSpokenEnd (optional) fires once, as soon as the spoken text is known to be
// complete: on finding the @@STATE marker, or at end() when none came. onState still fires at end().

export const EMOS = ['neutral', 'warm', 'happy', 'concerned', 'surprised'];

const EMO_MARKER = '@@EMO';
const STATE_MARKER = '@@STATE';
const HEAD_LIMIT = 40;
const ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr']);
const BARE_EMO = /^@@EMO[ \t\r]*$/;

// Index just past the end of the first complete sentence in text, or -1.
function sentenceEnd(text) {
  for (let i = 0; i < text.length - 1; i++) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    if (!/\s/.test(text[i + 1])) continue;
    if (ch === '.') {
      const word = /([A-Za-z]+)$/.exec(text.slice(0, i));
      if (word && ABBREVIATIONS.has(word[1].toLowerCase())) continue;
    }
    return i + 1;
  }
  return -1;
}

// Length of the longest suffix of text that is a proper prefix of marker.
function partialMarkerLength(text, marker) {
  const max = Math.min(text.length, marker.length - 1);
  for (let n = max; n > 0; n--) {
    if (marker.startsWith(text.slice(text.length - n))) return n;
  }
  return 0;
}

export function createReplyParser({ onEmo, onSentence, onState, onSpokenEnd }) {
  let phase = 'head'; // head -> body -> state
  let head = '';
  let pending = '';
  let stateRaw = '';
  let ended = false;
  let spokenDone = false;

  function emitSentences() {
    let idx;
    while ((idx = sentenceEnd(pending)) !== -1) {
      const s = pending.slice(0, idx).trim();
      pending = pending.slice(idx);
      if (s) onSentence(s);
    }
  }

  // The last words, with or without an end mark, then the spoken part is complete.
  function flushTail() {
    const tail = pending.trim();
    pending = '';
    if (tail) onSentence(tail);
    if (!spokenDone) {
      spokenDone = true;
      onSpokenEnd?.();
    }
  }

  function takeBody(text) {
    pending += text;
    const at = pending.indexOf(STATE_MARKER);
    if (at !== -1) {
      stateRaw = pending.slice(at + STATE_MARKER.length);
      pending = pending.slice(0, at);
      phase = 'state';
      emitSentences();
      flushTail();
      return;
    }
    // Hold back a trailing partial marker so it is never spoken.
    const hold = partialMarkerLength(pending, STATE_MARKER);
    const held = pending.slice(pending.length - hold);
    pending = pending.slice(0, pending.length - hold);
    emitSentences();
    pending += held;
  }

  function decideHead(force) {
    head = head.replace(/^\s+/, '');
    if (head === '' && !force) return;
    const nl = head.indexOf('\n');
    let emo = 'neutral';
    let rest = head;
    if (nl !== -1) {
      const m = /^@@EMO[ \t]+(\S+)[ \t\r]*$/.exec(head.slice(0, nl));
      if (m) {
        if (EMOS.includes(m[1])) emo = m[1];
        rest = head.slice(nl + 1);
      } else if (BARE_EMO.test(head.slice(0, nl))) {
        // The marker alone on its line (the real model does this now and then): the mood is the next line, if that
        // line is one of the moods and nothing else. Either way the marker is dropped, and never spoken.
        const after = head.slice(nl + 1);
        const nl2 = after.indexOf('\n');
        const next = (nl2 === -1 ? after : after.slice(0, nl2)).trim();
        if (nl2 === -1 && !force && after.length < HEAD_LIMIT && EMOS.some((e) => e.startsWith(next))) return; // the mood may still be arriving
        if ((nl2 !== -1 || force) && EMOS.includes(next)) {
          emo = next;
          rest = nl2 === -1 ? '' : after.slice(nl2 + 1);
        } else rest = after;
      }
    } else if (!force) {
      const couldBeMarker = head.startsWith(EMO_MARKER) || EMO_MARKER.startsWith(head);
      if (couldBeMarker && head.length < HEAD_LIMIT) return;
    } else {
      const m = /^@@EMO[ \t]+(\S+)[ \t\r]*$/.exec(head);
      if (m) {
        if (EMOS.includes(m[1])) emo = m[1];
        rest = '';
      }
    }
    head = '';
    phase = 'body';
    onEmo(emo);
    if (rest) takeBody(rest);
  }

  return {
    push(text) {
      if (ended || !text) return;
      if (phase === 'head') {
        head += text;
        decideHead(false);
      } else if (phase === 'body') {
        takeBody(text);
      } else {
        stateRaw += text;
      }
    },
    end() {
      if (ended) return;
      ended = true;
      if (phase === 'head') decideHead(true);
      if (phase === 'body') {
        // Drop any held-back partial marker, then flush the remainder.
        const hold = partialMarkerLength(pending, STATE_MARKER);
        pending = pending.slice(0, pending.length - hold);
        emitSentences();
      }
      flushTail();
      let state = null;
      if (phase === 'state') {
        try {
          const parsed = JSON.parse(stateRaw.trim());
          state = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
        } catch {
          state = null;
        }
      }
      onState(state);
    },
  };
}

export function spokenText(full) {
  // the mood line; or the marker alone and the mood on the next line (see decideHead)
  let text = String(full ?? '').replace(/^\s*@@EMO[ \t\r]*\n[ \t]*(?:neutral|warm|happy|concerned|surprised)[ \t\r]*(\n|$)/, '').replace(/^\s*@@EMO[^\n]*(\n|$)/, '');
  const at = text.indexOf(STATE_MARKER);
  if (at !== -1) text = text.slice(0, at);
  return text.trim();
}
