// The text sent to Kim's voice, and only that: captions and the saved story keep what she wrote.
// Measured 2026-11-23 (Kokoro, then Whisper on its audio): "000" was read as a single "zero", "1800 55 1800" as
// "eighteen oh, fifty-five, eighteen oh", and "1800 650 890" came out garbled. Written out, all three were read
// right. The crisis reply is the one moment that must be right, so phone numbers are written the way Australians say
// them: 13 11 14 in pairs, 1800 and 1300 numbers as "one eight hundred" then digit by digit, 000 as "triple zero".
const DIGIT = ['oh', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const TEEN = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const digits = (group) => [...group].map((d) => DIGIT[Number(d)]).join(' ');
function pair(two) { // "14" -> "fourteen", "50" -> "fifty", "05" -> "oh five"
  const a = Number(two[0]);
  const b = Number(two[1]);
  if (a === 0) return `oh ${DIGIT[b]}`;
  if (a === 1) return TEEN[b];
  return b === 0 ? TENS[a] : `${TENS[a]} ${DIGIT[b]}`;
}

export function speakable(text) {
  if (typeof text !== 'string') return '';
  return text
    // 1800 55 1800, 1800 650 890, 1300 22 4636: "one eight hundred", then each group digit by digit
    .replace(/\b1([38])00[ -](\d{2,3})[ -](\d{3,4})\b/g, (_, n, g1, g2) => `one ${n === '8' ? 'eight' : 'three'} hundred, ${digits(g1)}, ${g2 === '1800' ? 'one eight hundred' : digits(g2)}`)
    // 13 11 14: three pairs
    .replace(/\b13[ -](\d{2})[ -](\d{2})\b/g, (_, a, b) => `thirteen, ${pair(a)}, ${pair(b)}`)
    // 000 on its own (not part of 2000 or 10,000)
    .replace(/(^|[^\d,.])000(?![\d,]*\d)/g, '$1triple zero')
    .replace(/\$(\d[\d,]*(?:\.\d+)?)/g, (_, n) => `${n} ${n === '1' ? 'dollar' : 'dollars'}`)
    .replace(/(\d)\s?%/g, '$1 percent')
    .replace(/\s&\s/g, ' and ');
}
