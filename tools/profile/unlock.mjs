// Unlock one account that five wrong passwords have locked, without waiting the 15 minutes.
//   node tools/profile/unlock.mjs <email>
// For the person who runs the server, on the server's own machine: it opens the database file
// directly. There is no web route for this. It prints "unlocked" or "no such account" and nothing
// else: never whether an account was locked, never anything about another account.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDb } from '../../server/profile/db.mjs';
import { createStore } from '../../server/profile/store.mjs';
import { normalizeEmail, emailOk } from '../../server/auth/password.mjs';

const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'server');

// DATA_DIR from a settings file, read the way server.mjs reads server/.env; undefined when not there.
function dataDirIn(file) {
  if (!fs.existsSync(file)) return undefined;
  let found;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#') || m[1] !== 'DATA_DIR') continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    found = value;
  }
  return found;
}

// Where the server keeps its database: DATA_DIR from the environment, else from server/.env, else
// server/data. The same answer server.mjs comes to.
export function dataDirFor(env = process.env, { envFile = path.join(SERVER_DIR, '.env') } = {}) {
  const fromFile = env.ELUVO_NO_ENV_FILE === '1' ? undefined : dataDirIn(envFile);
  const dir = env.DATA_DIR || fromFile;
  return dir ? path.resolve(dir) : path.join(SERVER_DIR, 'data');
}

// 'unlocked' or 'no such account'. Throws Error('bad_email') for anything that is not an email.
export function unlockAccount({ email, dataDir = dataDirFor() }) {
  const address = normalizeEmail(email);
  if (!emailOk(address)) throw new Error('bad_email');
  const file = path.join(dataDir, 'cquest.db');
  if (!fs.existsSync(file)) return 'no such account'; // never make a database just to look in it
  const db = openDb(file);
  try {
    const store = createStore(db);
    const user = store.userByEmail(address);
    if (!user) return 'no such account';
    store.clearLoginFailures(user.id);
    return 'unlocked';
  } finally {
    db.close();
  }
}

function main(argv) {
  if (argv.length !== 1 || !emailOk(normalizeEmail(argv[0]))) {
    process.stderr.write('Usage: node tools/profile/unlock.mjs <email>\n');
    process.exit(2);
  }
  const result = unlockAccount({ email: argv[0] });
  process.stdout.write(`${result}\n`);
  process.exit(result === 'unlocked' ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main(process.argv.slice(2));
