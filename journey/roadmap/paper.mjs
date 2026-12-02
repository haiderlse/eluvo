// The resume as a page (plan 7): on the Roadmap's home, and above the section being written, where it grows a
// section at a time with the one being written marked. Drawn from resumeLines(), as the Word file is.
//   drawPaper(doc) -> { node, set(lines, at) }     at: the section now being written (0 is the contact details);
//                                                   with none, the whole page and nothing marked
import { el, fill } from '../dom.mjs';

const KIND = { name: 'jr-rs-name', contact: 'jr-rs-line', head: 'jr-rs-head', role: 'jr-rs-role', p: 'jr-rs-line' };
// the headings of resumeLines(), in the order of her sections on screen
const HEADS = ['PROFESSIONAL SUMMARY', 'CORE SKILLS', 'PROFESSIONAL EXPERIENCE', 'EDUCATION', 'LICENCES, CHECKS & CERTIFICATIONS', 'PROFESSIONAL STRENGTHS', 'ADDITIONAL INFORMATION', 'REFEREES'];

export function drawPaper(doc) {
  const node = el(doc, 'div', { class: 'jr-resume', attrs: { 'aria-label': 'Resume preview', role: 'region' } });
  function set(lines, at) {
    const parts = [];
    let part = { index: 0, kids: [] }, list = null;
    for (const [kind, text] of lines) {
      if (kind === 'head') { parts.push(part); part = { index: HEADS.indexOf(text) + 1, kids: [] }; }
      if (kind !== 'bul') list = null;
      if (kind === 'bul') { if (!list) { list = el(doc, 'ul', { class: 'jr-rs-list' }); part.kids.push(list); } list.appendChild(el(doc, 'li', { text })); continue; }
      part.kids.push(el(doc, 'div', { class: KIND[kind] + (/\[.*\]/.test(text) ? ' jr-rs-ph' : ''), text }));
    }
    parts.push(part);
    const whole = !Number.isInteger(at);
    const drawn = parts.filter((p) => whole || p.index <= at).map((p) => ({ index: p.index, node: el(doc, 'div', { class: 'jr-rs-part' + (!whole && p.index === at ? ' jr-rs-now' : '') }, p.kids) }));
    fill(doc, node, drawn.map((d) => d.node));
    const now = drawn.find((d) => !whole && d.index === at);
    // the part being written stays in view as the page grows (a real page only: the tests' stand-in has no layout)
    node.scrollTop = now && typeof now.node.offsetTop === 'number' ? Math.max(0, now.node.offsetTop - 48) : 0;
  }
  return { node, set };
}
