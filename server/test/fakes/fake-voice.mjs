// Stand-in for server/voice/say.py: the same lines in and out, with a few bytes in place of the sound.
//   VOICE_FAKE_MODE: noise (a library's own line before each answer), flood (a long run of output with no line end),
//                    slow (answers after 400 ms), hang (never answers), die (exits when asked), error (says it cannot),
//                    never-ready (does not start)
//   VOICE_FAKE_LOG:  a file that gets one line per start ("start <args>") and per text asked for
import fs from 'node:fs';
import readline from 'node:readline';

const mode = process.env.VOICE_FAKE_MODE || '';
const note = (line) => { if (process.env.VOICE_FAKE_LOG) fs.appendFileSync(process.env.VOICE_FAKE_LOG, line + '\n'); };
note('start ' + process.argv.slice(2).join(' '));
if (mode === 'die-at-start') process.exit(4);
if (mode !== 'never-ready') process.stdout.write(JSON.stringify({ ready: true }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, text } = JSON.parse(line);
  note('say ' + text);
  if (mode === 'hang') return;
  if (mode === 'die') process.exit(3);
  if (mode === 'flood') { process.stdout.write('x'.repeat(12000)); return; }
  if (mode === 'noise') process.stdout.write('Loading voice weights...\n');
  if (mode === 'error') { process.stdout.write(JSON.stringify({ id, error: 'failed' }) + '\n'); return; }
  const sound = Buffer.from('RIFF:' + text);
  const answer = () => { process.stdout.write(JSON.stringify({ id, bytes: sound.length }) + '\n'); process.stdout.write(sound); };
  if (mode === 'slow') setTimeout(answer, 400); else answer();
});
