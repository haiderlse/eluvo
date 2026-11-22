// What the guide's own story state (@@STATE) already says about the person, as profile updates.
// No model is asked. The summary step checks each one like any other value (the dictionary, the
// do-not-collect list and the consents) before it is saved.
const MAX = 200; // the dictionary's limit for these free-text values
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, MAX) : null);

// { fields: [{ name, value }], records: [{ type, data, match?, key?, linkTo? }] }
//   match:  update the person's record whose `match` value is the same, instead of adding a second;
//   key / linkTo: the inner-log record points at the task saved under that key (its task_id).
// Free chat has no story, so it maps nothing.
export function stateToUpdates(state, { mode } = {}) {
  const out = { fields: [], records: [] };
  if (mode !== 'quest' || state === null || typeof state !== 'object' || Array.isArray(state)) return out;
  const voice = text(state.voice);
  const reply = text(state.reply);
  const skill = text(state.skill);
  const action = text(state.action);
  const prediction = text(state.prediction);
  if (voice) out.records.push({ type: 'parts', data: { part_voice: voice }, match: 'part_voice' });
  if (reply) out.fields.push({ name: 'kind_reply', value: reply });
  if (skill) out.fields.push({ name: 'c_to_build', value: skill });
  if (action) out.records.push({ type: 'tasks', data: { type: 'Small action', description: action, status: 'to do' }, match: 'description', key: 'action' });
  if (prediction) out.records.push({ type: 'task_inner_log', data: { predicted: prediction }, match: 'predicted', linkTo: 'action' });
  return out;
}
