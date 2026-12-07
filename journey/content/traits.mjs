// "How you tend to be" (the owner's go-ahead of 7 December 2026, after the wireframes): twenty statements about how a
// person usually is, and what each of five traits is good for. Part of "Know myself"; it is not one of her areas and is
// not on her map: it is opened from the profile (journey/screens/profile.mjs).
//
// The statements are the short form of the International Personality Item Pool's five-factor markers (the Mini-IPIP:
// Donnellan, Oswald, Baird and Lucas, 2006; key at ipip.ori.org/MiniIPIPKey.htm). The pool is in the public domain and
// may be edited: they are reworded here in plain first-person words, so this is a guide for thinking, not a measured test.
// Every word here is ours and waits for the author (journey/wording-changes.json, me.traits).
//
// What is kept: q0 to q19 (an answer from SCALE each), fits (does it sound like them).
const frozen = (list) => Object.freeze(list.map(Object.freeze));

export const SCALE = Object.freeze(['Not like me', 'A little like me', 'Somewhat like me', 'Mostly like me', 'A lot like me']);
// In the short form's order: one of each trait in turn. turned: agreeing counts towards the other end.
const S = (trait, text, turned = false) => ({ trait, text, turned });
export const STATEMENTS = frozen([
  S('people', 'I’m the life of the party.'), S('warm', 'I feel for people when they’re having a hard time.'), S('steady', 'I get chores done straight away.'), S('calm', 'My mood changes a lot.', true), S('curious', 'I have a vivid imagination.'),
  S('people', 'I don’t talk a lot.', true), S('warm', 'I’m not interested in other people’s problems.', true), S('steady', 'I often forget to put things back where they belong.', true), S('calm', 'I’m relaxed most of the time.'), S('curious', 'I’m not interested in big ideas or theories.', true),
  S('people', 'I talk to lots of different people at a party.'), S('warm', 'I feel other people’s emotions.'), S('steady', 'I like order.'), S('calm', 'I get upset easily.', true), S('curious', 'I find big ideas or theories hard to follow.', true),
  S('people', 'I keep in the background.', true), S('warm', 'I’m not really interested in other people.', true), S('steady', 'I make a mess of things.', true), S('calm', 'I rarely feel down.'), S('curious', 'I don’t have a good imagination.', true),
]);

// Each trait: its name on the bars, then how it reads at the lower end, in the middle and at the upper end:
// [what to call it, what it means, what it is good for]. No end is the bad one.
const T = (id, label, low, mid, high) => ({ id, label, parts: frozen([low, mid, high]) });
export const TRAITS = frozen([
  T('people', 'Energised by people',
    ['Thinks best with some quiet', 'You recharge on your own and you tend to listen before you speak.', 'A strength in focused work: stock, kitchens, making and fixing, anything that needs concentration.'],
    ['Happy with people or on your own', 'You can enjoy a crowd and you can enjoy your own company.', 'A strength in work that mixes both: some time with people, some time getting on with it.'],
    ['Energised by people', 'You get your energy from being around others and you’re happy to speak up.', 'A strength where the work is with people: customers, teams, phones, events.']),
  T('warm', 'Warm and cooperative',
    ['Straight and practical', 'You deal with the task in front of you and don’t get pulled into everyone’s business.', 'A strength where a clear head matters: safety, deadlines, honest feedback.'],
    ['Kind, with a level head', 'You care about people and you can still keep some distance when you need to.', 'A strength where you need to be fair to everyone: a counter, a roster, a team.'],
    ['Warm and tuned in to others', 'You notice how other people feel and it matters to you.', 'A strength in care work, customer service and any team.']),
  T('steady', 'Organised and steady',
    ['Flexible and easy-going', 'You’d rather get going than plan every step, and a bit of mess doesn’t bother you.', 'A strength in busy, changing places where no two days are the same.'],
    ['Organised when it counts', 'You can be tidy and on time when it matters, and relaxed when it doesn’t.', 'A strength in work where plans change: you can follow a routine and bend it.'],
    ['Organised and steady', 'You like things in order and you tend to finish what you start.', 'A strength employers ask for by name: reliable, on time, careful.']),
  T('calm', 'Calm under pressure',
    ['Feels things strongly', 'Your moods can move around, and you notice early when something is off.', 'A strength in spotting what others miss: a worried customer, a mistake about to happen.'],
    ['Mostly steady', 'Some things get to you and most things don’t.', 'A strength in everyday pressure: you notice a problem without being thrown by it.'],
    ['Calm under pressure', 'You stay fairly steady, and things don’t rattle you for long.', 'A strength when it gets busy or something goes wrong.']),
  T('curious', 'Curious about new things',
    ['Practical and hands-on', 'You like things you can see and do more than big ideas.', 'A strength in hands-on work: you learn by doing and you get on with it.'],
    ['Open to ideas, feet on the ground', 'You enjoy a new idea when you can see what it’s for.', 'A strength in making good ideas actually happen.'],
    ['Curious and full of ideas', 'You like imagining, wondering how things work and trying a different way.', 'A strength in creative work, solving problems and learning new things fast.']),
]);

const valueOf = (answer) => SCALE.indexOf(answer);   // 0 to 4; -1 when it is not on the scale
// Each trait as a share, 0 to 100, of the way from its lower end to its upper; null until all twenty are answered.
export function scoresOf(a) {
  const answers = a && typeof a === 'object' ? a : {};
  const values = STATEMENTS.map((s, i) => valueOf(answers['q' + i]));
  if (values.some((v) => v < 0)) return null;
  return Object.fromEntries(TRAITS.map((t) => {
    const mine = STATEMENTS.map((s, i) => (s.trait === t.id ? (s.turned ? 4 - values[i] : values[i]) : null)).filter((v) => v !== null);
    return [t.id, Math.round((mine.reduce((sum, v) => sum + v, 0) / (mine.length * 4)) * 100)];
  }));
}
// How a score reads: the lower end up to 37, the middle to 62, the upper end from 63.
export function readingOf(id, score) {
  const t = TRAITS.find((x) => x.id === id);
  if (!t || !Number.isFinite(score)) return null;
  const [name, line, strength] = t.parts[score <= 37 ? 0 : score <= 62 ? 1 : 2];
  return { id, label: t.label, name, line, strength };
}
// Their five readings, in the traits' order; none until every statement is answered.
export const readingsOf = (a) => { const scores = scoresOf(a); return scores ? TRAITS.map((t) => ({ ...readingOf(t.id, scores[t.id]), score: scores[t.id] })) : []; };
const FITS = Object.freeze(['Yes', 'Mostly', 'Not really']);
const doubted = (a) => a.fits === FITS[2];

const steps = [
  { id: 'tr.start', title: 'How you tend to be', time: 'about 1 minute',
    say: ['Twenty quick statements about how you usually are. There are no good or bad answers, and no result is better than another.', 'Go with your first thought. You can change any answer.'],
    screens: [{ activity: 'watch', nextLabel: 'Start' }],
    blocks: [],
    complete: () => true },
  { id: 'tr.q', title: 'Twenty statements', time: 'about 3 minutes',
    // each statement is its screen's own line, as her questions are
    say: STATEMENTS.map((s) => s.text),
    screens: STATEMENTS.map((s, i) => ({ activity: 'one', say: [i], done: (a) => valueOf(a['q' + i]) >= 0 })),
    blocks: STATEMENTS.flatMap((s, i) => [
      { kind: 'choice', key: 'q' + i, screen: i, options: SCALE },
      { kind: 'label', screen: i, id: 'n' + i, small: true, text: 'Statement ' + (i + 1) + ' of ' + STATEMENTS.length },
    ]),
    complete: (a) => scoresOf(a) !== null },
  { id: 'tr.found', title: 'What I found', time: 'about 1 minute',
    say: ['Here’s how you tend to be, going by what you said. Each one is good for something.', 'Does this sound like you?'],
    screens: [{ activity: 'few', say: [0] }, { activity: 'one', say: [1], done: (a) => FITS.includes(a.fits) }],
    blocks: (a) => {
      const found = readingsOf(a);
      return [
        { kind: 'bars', screen: 0, most: 100, items: found.map((r) => [r.label, r.score]) },
        { kind: 'cards', screen: 0, items: found.map((r) => ({ title: r.name, text: r.line + ' ' + r.strength })) },
        { kind: 'choice', key: 'fits', screen: 1, options: FITS },
        ...(doubted(a) ? [{ kind: 'info', screen: 1, live: true, text: 'Thanks for saying so. You know yourself best. Twenty statements can’t know you, and you can do them again any time.' }] : []),
      ];
    },
    complete: (a) => FITS.includes(a.fits) },
];

export const traits = {
  id: 'tr',
  title: 'How you tend to be',
  steps,
  sessions: [{ id: 'you', title: 'How you tend to be', minutes: 4, leave: 'five things about how you tend to be, and what each is good for', steps: steps.map((s) => s.id) }],
  noImage: true,
  doneTitle: () => 'That’s how you tend to be.',
  doneLine: (a) => (doubted(a) ? 'You know yourself best. It’s on your profile as a guess, and you can do the statements again any time.' : 'Saved to your profile. It’s a guide for thinking about work that suits you, never a rule.'),
  after: { href: '#/me', label: 'See my profile' },
  keep: (a) => readingsOf(a).map((r) => ({ kind: 'small', text: r.name + ': ' + r.strength })),
  summary: (a, done) => (!done ? '' : doubted(a) ? 'You said this doesn’t sound like you.' : readingsOf(a).map((r) => r.name).join(' • ')),
};
