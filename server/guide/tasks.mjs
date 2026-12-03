// Her eight AI tasks (the server plan, part 3). The style line, each task's prompt and the closing line are hers,
// word for word (the trial, version 1794966428-ef0b, lines 257 to 261, 683, 1105, 1132, 1150, 1202, 1303, 1336 and
// 1411): server/test/guide.test.mjs holds them to her file. `keys` is every answer a task may be sent, by her names
// for them; anything else is refused, so a page cannot send more of a person than the task needs.
import { SHAPES } from '../../journey/content/interview.mjs';

export const STYLE = 'Write in Australian English for a young person aged 18 to 25. Use plain, warm, simple words. Never use em dashes. Never invent experience, skills, results or facts that are not in the information given.';
export const ENDING = 'Reply with only the requested text, no preamble.';

const fixed = (text, keys) => Object.freeze({ prompt: () => text, keys: Object.freeze(keys) });

export const TASKS = Object.freeze({
  purpose_sentences: fixed('Write two different one-sentence purpose statements for this young person using exactly this shape: "To [do what] for [whom], so that [their why]." Base them only on their answers. Put each on its own line, no numbering.',
    ['reasons', 'mostImportant', 'energy', 'help', 'peopleComeFor']),
  resume_summary: fixed('Write a two or three sentence professional summary for an entry-level Australian resume. Start with what kind of worker they are, then the experience they have, then the role they are aiming for.',
    ['roles', 'industries', 'workType', 'skills', 'strengths', 'serExamples', 'purpose', 'current']),
  linkedin_about: fixed('Rewrite this LinkedIn About section for a young person looking for entry-level work. Three or four sentences, first person, friendly and professional.',
    ['draft', 'roles', 'strengths', 'values']),
  cover_letter: fixed('Polish this cover letter starter for an entry-level Australian job. Keep it to about half a page, keep the [role], [employer] and [when] placeholders, and keep their real examples.',
    ['letter']),
  tailor: fixed('A young person is applying for this job. From the job ad, list the three things the employer asks for most. For each, name which of their SER examples matches best and how to mention it. Then write a two-sentence resume summary tailored to this job. Use short plain headings.',
    ['jobAd', 'job', 'employer', 'serExamples', 'summary', 'skills']),
  about_me: fixed('Draft a one-minute answer to "Tell me about yourself" for a job interview, in three parts: WHY (why they like this kind of work, one or two sentences, not a life story), WHAT (what they have done and are good at: experience that fits, one highlight, one or two strengths), WHERE (where they want to go and why this job is the next step). Return exactly three lines starting with WHY:, WHAT:, WHERE:.',
    ['name', 'purpose', 'energy', 'values', 'strengths', 'serExamples', 'roles', 'industries', 'workType']),
  star: fixed('Turn this SER example into a STAR answer for the interview question. Keep their real details. Return four lines starting with S:, T:, A:, R:.',
    ['question', 'skill', 'example', 'result']),
  // the shape the answer should take goes into her prompt, as on her page; it is one of her five and is not sent again
  feedback: Object.freeze({
    prompt: ({ shape }) => 'You are a kind, specific interview coach. Give feedback on this answer in exactly four short lines: "What worked: ...", "Try: ...", "Shape: ..." (did it follow the expected shape: ' + shape + '), "Landing: ..." (did it end with a clear closing line). Never give a score.',
    keys: Object.freeze(['question', 'answer', 'shape']), inPrompt: Object.freeze(['shape']),
  }),
});

const MOST_CHARS = 24_000;   // every answer a task takes, as JSON: a pasted job ad (4,000) and their examples fit many times over
const MOST_DEPTH = 3;        // a list of examples, each with its parts
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function plain(value, depth) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return true;
  if (depth >= MOST_DEPTH) return false;
  if (Array.isArray(value)) return value.every((v) => plain(v, depth + 1));
  return isObject(value) && Object.values(value).every((v) => plain(v, depth + 1));
}

// May this be sent for this task: one of the eight, only its own answers, plain values, of a size the app could send.
export function checkData(task, data) {
  if (typeof task !== 'string' || !Object.hasOwn(TASKS, task) || !isObject(data)) return false;
  const spec = TASKS[task];
  if (!Object.keys(data).every((k) => spec.keys.includes(k)) || !plain(data, 0)) return false;
  if (task === 'feedback' && !SHAPES.includes(data.shape)) return false;
  return JSON.stringify(data).length <= MOST_CHARS;
}

// What the model is given: her style and the task as the system text; the answers and her closing line as the message.
export function wording(task, data) {
  const spec = TASKS[task];
  const sent = Object.fromEntries(Object.entries(data).filter(([k]) => !(spec.inPrompt || []).includes(k)));
  return { system: STYLE + '\n\n' + spec.prompt(data), user: 'Information:\n' + JSON.stringify(sent, null, 1) + '\n\n' + ENDING };
}

const MOST_ANSWER = 6000;
// The answer as the page gets it: trimmed, no long dash (her rule, whatever the model did), the apostrophe inside a
// word as the app writes it, no run of blank lines.
export function tidy(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[ \t]*—[ \t]*/g, ', ').replace(/[ \t]+–[ \t]+/g, ', ').replace(/(\p{L})'(\p{L})/gu, '$1’$2').replace(/\n{3,}/g, '\n\n').trim().slice(0, MOST_ANSWER);
}
