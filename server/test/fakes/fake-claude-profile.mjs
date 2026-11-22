// Stand-in for `claude -p --output-format json` as the profile summary runs it: it reads stdin to the
// end, then prints one result object and exits.
//   FAKE_CLAUDE_PROFILE_OUTPUT: JSON for structured_output (left out: none, the result text is used)
//   FAKE_CLAUDE_PROFILE_RESULT: the result text (default "done")
//   FAKE_CLAUDE_PROFILE_MODE:   error (is_error true), garbage (prints text that is not JSON), hang (never answers)
//   FAKE_CLAUDE_PROFILE_LOG:    a file that gets { argv, env: [names], stdin, system } for the test to read
import fs from 'node:fs';

const mode = process.env.FAKE_CLAUDE_PROFILE_MODE || '';
let stdin = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { stdin += d; });
process.stdin.on('end', () => {
  const argv = process.argv.slice(2);
  if (process.env.FAKE_CLAUDE_PROFILE_LOG) {
    const at = argv.indexOf('--system-prompt-file');
    let system = '';
    try { system = fs.readFileSync(argv[at + 1], 'utf8'); } catch { /* none */ }
    fs.writeFileSync(process.env.FAKE_CLAUDE_PROFILE_LOG, JSON.stringify({ argv, env: Object.keys(process.env), stdin, system, cwd: process.cwd() }));
  }
  if (mode === 'hang') return void setInterval(() => {}, 1000);
  if (mode === 'garbage') return void process.stdout.write('I could not do that.');
  const out = { type: 'result', subtype: 'success', is_error: mode === 'error', result: process.env.FAKE_CLAUDE_PROFILE_RESULT ?? 'done' };
  if (process.env.FAKE_CLAUDE_PROFILE_OUTPUT) out.structured_output = JSON.parse(process.env.FAKE_CLAUDE_PROFILE_OUTPUT);
  return void process.stdout.write(JSON.stringify(out));
});
