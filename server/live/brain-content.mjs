// Shared message builder for every brain.
// The page owns the story, so each user turn carries the state at the top.

export function userContent({ state, text, frame }) {
  const blocks = [
    { type: 'text', text: 'STATE SO FAR, kept by the page: ' + JSON.stringify(state) + '\n\n' + text },
  ];
  if (frame) {
    blocks.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: frame } });
  }
  return blocks;
}

export function brainError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

// Plain-text replay of earlier turns, used when a process has to be restarted. name: the guide's name.
export function historyText(history, name = 'Ali') {
  if (!history || !history.length) return '';
  const lines = history.map((t) => (t.role === 'assistant' ? `${name}: ` : 'Person: ') + t.content);
  return 'EARLIER IN THIS CONVERSATION:\n' + lines.join('\n') + '\n\n';
}
