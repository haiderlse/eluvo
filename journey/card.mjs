// The purpose card saved as an image (the sessions design, sections 9 and 11): where each line of their sentence sits on
// a 1080 x 1350 card. Pure: the page measures with its canvas and draws (journey/main.mjs); the tests measure with a
// stand-in. The size starts large and comes down until every line fits; at the smallest size the text is cut at a word
// and ends with an ellipsis, so the card never runs off the bottom. Lines that leave room sit in the middle of it, the
// heading ("My why, in my own words") moving with them, 60 px above the first: a short sentence does not leave the
// card's lower half empty.
//   measure(text, size) -> its width in px at that font size
//   -> { size, heading: the heading's y, lines: [{ text, x, y, width }] }
export const CARD = Object.freeze({ width: 1080, height: 1350, margin: 80, top: 360, bottom: 1190 });
const WIDTH = CARD.width - 2 * CARD.margin;
const BIGGEST = 88, SMALLEST = 40, STEP = 4, HEADING = 60;

// A word too wide for a line of its own (a long link, names run together) is broken where the line ends.
function pieces(word, size, measure) {
  const out = [];
  let rest = word;
  while (rest.length > 1 && measure(rest, size) > WIDTH) {
    let n = rest.length - 1;
    while (n > 1 && measure(rest.slice(0, n), size) > WIDTH) n -= 1;
    out.push(rest.slice(0, n));
    rest = rest.slice(n);
  }
  return [...out, rest];
}

// Greedy: as many words on each line as fit.
function wrap(words, size, measure) {
  const lines = [];
  let line = '';
  for (const word of words.flatMap((w) => pieces(w, size, measure))) {
    const longer = line ? line + ' ' + word : word;
    if (!line || measure(longer, size) <= WIDTH) line = longer;
    else { lines.push(line); line = word; }
  }
  return line ? [...lines, line] : lines;
}

// The last line kept, with words taken off until it and the ellipsis fit.
function ending(line, size, measure) {
  const words = line.split(' ');
  while (words.length > 1 && measure(words.join(' ') + '…', size) > WIDTH) words.pop();
  return words.join(' ') + '…';
}

export function cardPlan(text, measure) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  for (let size = BIGGEST; size >= SMALLEST; size -= STEP) {
    const height = Math.round(size * 1.18);
    const room = Math.floor((CARD.bottom - CARD.top) / height);
    let lines = wrap(words, size, measure);
    if (lines.length > room && size > SMALLEST) continue;
    if (lines.length > room) lines = [...lines.slice(0, room - 1), ending(lines[room - 1], size, measure)];
    const top = CARD.top + Math.max(0, Math.round((CARD.bottom - CARD.top - lines.length * height) / 2));
    return { size, heading: top - HEADING, lines: lines.map((t, i) => ({ text: t, x: CARD.margin, y: top + i * height, width: measure(t, size) })) };
  }
  return { size: SMALLEST, heading: CARD.top - HEADING, lines: [] };
}
