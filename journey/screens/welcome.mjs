// The first screen: who the guide is, a name, an age. Someone aged 17 or under sees "Not yet, but soon" instead.
// Her wording, from the trial's opening screen; the line about this phone and the Talk to Kim link are ours
// (journey/wording-changes.json).
//   actions.start(name, age)   they pressed Let's start with both filled in
//   actions.wrongAge()         "I chose the wrong age"
import { el } from '../dom.mjs';
import { AGES, LIMITS, tooYoung } from '../engine.mjs';

// With accounts, someone 17 or under has a way in: an account a parent or guardian agrees to (the owner's decision,
// 4 December 2026; these words are ours, journey/wording-changes.json). Kids Helpline stays.
function withGuardian(doc, actions) {
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-card' },
      el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'You’ll need a parent or guardian' }),
      el(doc, 'p', { class: 'jr-lede', text: 'Eluvo is built for people aged 18 to 25. If you’re 17 or under, you can use it when a parent or guardian agrees. Ask them to be with you while you make an account.' }),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'a', { class: 'app-btn app-btn-plum', attrs: { href: 'account/signup.html' } }, 'Make an account')),
      el(doc, 'p', { class: 'jr-small', text: 'A careers adviser at school or Kids Helpline (1800 55 1800) can help too.' }),
      el(doc, 'a', { class: 'jr-tel', attrs: { href: 'tel:1800551800' } }, 'Call Kids Helpline', el(doc, 'b', { text: '1800 55 1800' })),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => actions.wrongAge() } }, 'I chose the wrong age'))));
}

function notYet(doc, actions) {
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-card' },
      el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'Not yet, but soon' }),
      el(doc, 'p', { class: 'jr-lede', text: 'Eluvo is built for people aged 18 to 25. We’d love to see you when you turn 18. Until then, a careers adviser at school or Kids Helpline (1800 55 1800) can help.' }),
      el(doc, 'a', { class: 'jr-tel', attrs: { href: 'tel:1800551800' } }, 'Call Kids Helpline', el(doc, 'b', { text: '1800 55 1800' })),
      el(doc, 'div', { class: 'jr-row' }, el(doc, 'button', { class: 'app-btn app-btn-line', attrs: { type: 'button' }, on: { click: () => actions.wrongAge() } }, 'I chose the wrong age'))));
}

//   opts.guardianWay: there are accounts and they are signed out, so 17 and under is shown the way in
//   opts.kimCalls: false while calls with Kim are paused (KIM_CALLS in tools/build-site.mjs): no "Talk to Kim"
export function drawWelcome(doc, journey, actions, opts = {}) {
  if (tooYoung(journey)) return opts.guardianWay ? withGuardian(doc, actions) : notYet(doc, actions);
  let age = '';
  const name = el(doc, 'input', { class: 'jr-input', attrs: { id: 'jr-name', type: 'text', maxlength: LIMITS.name, placeholder: 'First name or nickname', autocomplete: 'given-name' } });
  const problem = el(doc, 'p', { class: 'jr-hint', attrs: { role: 'alert' } });
  const ages = AGES.map((label) => el(doc, 'button', { class: 'jr-chip', attrs: { type: 'button', 'aria-pressed': 'false' }, on: { click: () => choose(label) } }, label));
  function choose(label) {
    age = label;
    for (const b of ages) b.setAttribute('aria-pressed', String(b.textContent === label));
  }
  function start() {
    const given = String(name.value || '').trim();
    if (!given) { problem.textContent = 'Add a name or nickname first.'; name.focus(); return; }
    if (!age) { problem.textContent = 'Choose your age group.'; return; }
    problem.textContent = '';
    actions.start(given, age);
  }
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); start(); } });
  return el(doc, 'div', { class: 'jr-page' },
    el(doc, 'div', { class: 'jr-stack' },
      el(doc, 'h1', { class: 'jr-title', attrs: { tabindex: -1 }, text: 'Hi, I’m your Eluvo guide.' }),
      el(doc, 'p', { class: 'jr-lede', text: 'Eluvo helps you work out what matters to you, what you’re good at and what holds you back, then turns it into a plan for getting a job. You can go at your own pace, stop any time, and “I’m not sure” is always a fine answer.' })),
    el(doc, 'div', { class: 'jr-card' },
      el(doc, 'div', { class: 'jr-field' }, el(doc, 'label', { attrs: { for: 'jr-name' }, text: 'What should I call you?' }), name),
      el(doc, 'p', { class: 'jr-q', attrs: { id: 'jr-age' }, text: 'How old are you?' }),
      el(doc, 'div', { class: 'jr-ages', attrs: { role: 'group', 'aria-labelledby': 'jr-age' } }, ages),
      problem,
      el(doc, 'div', { class: 'jr-row' },
        el(doc, 'button', { class: 'app-btn app-btn-plum', attrs: { type: 'button' }, on: { click: start } }, 'Let’s start'),
        opts.kimCalls === false ? null : el(doc, 'a', { class: 'app-btn app-btn-line', attrs: { href: 'quest.html' } }, 'Talk to Kim'))),
    el(doc, 'p', { class: 'jr-small', text: 'Your answers stay on this phone until you sign in.' }));
}
