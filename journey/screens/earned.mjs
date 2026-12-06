// The end of a session, "what you earned" (the sessions design, section 5): the area lit up, her closing title, the keep
// card with their sentence highlighted (to save as an image or copy), her closing line, then what is next beside
// "That’s enough for today" as an equal choice, and a way to go through it again.
// An area marked noImage (Stretches) is copied or downloaded only: its card is never saved as a picture.
//   actions.copy(text) · actions.saveImage(sentence) or null · actions.download(fileName, text) or none · actions.restart()
//   actions.next: { id, name, blurb } or null · actions.now: the clock, for the double-tap rule (journey/screens/sync.mjs)
import { el } from '../dom.mjs';
import { ignoreFirstMoment } from './sync.mjs';

export function drawEarned(doc, def, area, ctx, actions) {
  const keep = def.keep(area.answers, ctx).filter((k) => k.text);
  const copyText = keep.map((k) => k.text).join('\n');
  const sentence = (keep.find((k) => k.kind === 'sentence') || { text: '' }).text;
  const next = actions.next;
  const later = typeof def.later === 'function' ? def.later(area.answers, ctx) : [];
  const line = (k) => (k.kind === 'sentence'
    ? el(doc, 'p', { class: 'jr-keepline' }, el(doc, 'span', { class: 'jr-mark', text: k.text }))
    : el(doc, 'p', { class: k.kind === 'strong' ? 'jr-strong' : 'jr-small', text: k.text }));
  const button = (label, onClick) => el(doc, 'button', { class: 'jr-add', attrs: { type: 'button' }, on: { click: onClick } }, label);
  return ignoreFirstMoment(el(doc, 'div', { class: 'jr-earned' },
    el(doc, 'p', { class: 'jr-eyebrow', text: def.title + ' is lit up' }),
    el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: def.doneTitle ? def.doneTitle(area.answers, ctx) : 'Nice work, ' + ctx.name + '.' }),
    keep.length ? el(doc, 'section', { class: 'jr-keepcard', attrs: { 'aria-label': 'Your keep card' } },
      keep.map(line),
      el(doc, 'div', { class: 'jr-row' },
        actions.saveImage && sentence && !def.noImage ? button('Save as an image', () => actions.saveImage(sentence)) : null,
        button('Copy', () => actions.copy(copyText)),
        actions.download ? button('Download', () => actions.download('Eluvo-' + def.title.replaceAll(' ', '-') + '.txt', copyText + '\n')) : null)) : null,
    def.doneLine ? el(doc, 'p', { class: 'jr-lede', text: def.doneLine(area.answers, ctx) }) : null,
    next
      ? el(doc, 'section', { class: 'jr-nextcard', attrs: { 'aria-labelledby': 'jr-next-title' } },
        el(doc, 'h2', { class: 'jr-next-title', attrs: { id: 'jr-next-title' }, text: 'Next: ' + next.name }),
        next.blurb ? el(doc, 'p', { class: 'jr-small', text: next.blurb }) : null,
        el(doc, 'div', { class: 'jr-equal' },
          el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/' + next.id } }, 'Start'),
          el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/' } }, 'That’s enough for today')))
      : el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: '#/' } }, 'Back to my map')),
    // where an area leads once it is done (Confidence Builder: climbing its ladder)
    def.after ? el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: def.after.href } }, def.after.label)) : null,
    // an area that is done more than once (Interview Ready's practice room) offers that again, at its step
    def.again && def.steps.some((st) => st.id === def.again.step) ? el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: '#/' + def.id + '/' + (def.steps.findIndex((st) => st.id === def.again.step) + 1) } }, def.again.label)) : null,
    // her steps a shorter way through left out (Interview Ready for an interview that was close): each with its way in
    later.length ? el(doc, 'section', { class: 'jr-later', attrs: { 'aria-labelledby': 'later-title' } },
      el(doc, 'h2', { class: 'jr-next-title', attrs: { id: 'later-title' }, text: 'Lessons you left for later' }),
      el(doc, 'ul', { class: 'jr-later-list' }, later.map(([title, href]) => el(doc, 'li', null, el(doc, 'a', { class: 'jr-link', attrs: { href } }, title))))) : null,
    el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'jr-link', attrs: { type: 'button' }, on: { click: () => actions.restart() } }, 'Go through it again'))), actions.now || Date.now);
}
