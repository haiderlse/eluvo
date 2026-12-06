// The story state, as the page keeps it, kept on the server. These three functions give the same
// answers as the page's own shown(), parseState() and applyState() (artifact/c-quest.html); a test
// runs both on the same inputs. Nothing here logs anything.
import { EMOS } from '../live/reply.mjs';

const VOICES = Object.freeze(['Over-thinker', 'Overwhelmed', 'Pleaser', 'Doubter', 'Comparer', 'Snooze Button', 'Alarm Bell']);
const SKILLS = Object.freeze(['Calm', 'Curiosity', 'Clarity', 'Compassion', 'Confidence', 'Courage', 'Creativity', 'Connectedness']);
const BLANK_QUEST = Object.freeze({ step: 0, setting: null, voice: null, fits: null, reply: null, skill: null, action: null, prediction: null, sealed: false, support: false, emo: 'neutral' });
const BLANK_FREE = Object.freeze({ emo: 'neutral', support: false });

// What the guide said out loud: the reply without its @@EMO line and without @@STATE and what follows.
export function spokenText(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/^\s*@@EMO[^\n]*\n?/, '');
  const at = text.indexOf('@@');
  if (at >= 0) text = text.slice(0, at);
  return text.replace(/@+\s*$/, '').replace(/\s+$/, '');
}

// The object after the last @@STATE marker, or null.
export function parseState(raw) {
  if (typeof raw !== 'string') return null;
  const at = raw.lastIndexOf('@@STATE');
  if (at < 0) return null;
  const from = raw.indexOf('{', at);
  const to = raw.lastIndexOf('}');
  if (from < 0 || to < from) return null;
  try {
    return JSON.parse(raw.slice(from, to + 1));
  } catch {
    return null;
  }
}

const str = (value, max = 220) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
const isObject = (value) => value !== null && typeof value === 'object';
const oneOf = (list, value, max) => {
  const text = str(value, max);
  return text && list.includes(text) ? text : null;
};

// The stored state with only its own keys, each with the page's starting value when it is missing.
function known(prev, blank) {
  const out = { ...blank };
  if (isObject(prev)) for (const key of Object.keys(blank)) if (prev[key] !== undefined) out[key] = prev[key];
  return out;
}

// A new state: `prev` with what `next` (the guide's @@STATE object) changes. Neither is changed.
// C-Quest: a value carries forward until a new one comes; the voice and the skill must be on the
// page's lists; `sealed` never goes back to false; `support` is always the latest word.
// Free chat keeps only a mood and the support flag.
export function mergeStoryState(prev, next, mode) {
  const free = mode === 'free';
  const state = known(prev, free ? BLANK_FREE : BLANK_QUEST);
  if (!isObject(next)) return state;
  const emo = oneOf(EMOS, next.emo, 20) ?? state.emo;
  const support = next.support === true;
  if (free) return { emo, support };
  const step = Number(next.step);
  return {
    step: step >= 1 && step <= 11 ? Math.round(step) : state.step,
    setting: str(next.setting, 80) || state.setting,
    voice: oneOf(VOICES, next.voice, 30) ?? state.voice,
    fits: next.fits === true || next.fits === false ? next.fits : state.fits,
    reply: str(next.reply) || state.reply,
    skill: oneOf(SKILLS, next.skill, 30) ?? state.skill,
    action: str(next.action) || state.action,
    prediction: str(next.prediction) || state.prediction,
    sealed: next.sealed === true ? true : state.sealed,
    support,
    emo,
  };
}
