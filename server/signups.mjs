// The coach waitlist and the pilot request (the owner, 18 December 2026). Each sign-up is saved first, in its own
// SQLite file on this computer (DATA_DIR/signups.sqlite, private to this user), and then a notice is posted to the
// owner's Discord channel by the bot (DISCORD_BOT_TOKEN, DISCORD_SIGNUPS_CHANNEL_ID in server/.env). A notice that
// cannot be posted never loses the sign-up: the row records why, without the token.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const AREAS = ['Careers and job search', 'Interviews', 'Confidence', 'Study and exams', 'Leadership', 'Something else'];
const TYPES = ['Employment services participants', 'University or TAFE students', 'School leavers', 'Something else'];
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

function problem(code, message) {
  return Object.assign(new Error(message), { code });
}
const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() : '');
function required(v, max, code, what) {
  const s = text(v);
  if (!s || s.length > max) throw problem(code, `Please give ${what} (up to ${max} characters).`);
  return s;
}
function oneOf(v, list, code, what) {
  const s = text(v);
  if (!list.includes(s)) throw problem(code, `Please choose ${what} from the list.`);
  return s;
}
function link(v) {
  const s = text(v);
  if (!s) return '';
  if (s.length > 300 || !URL.canParse(s) || !/^https?:$/.test(new URL(s).protocol)) throw problem('bad_link', 'Please give a web address that starts with https://, or leave it empty.');
  return s;
}

// What the form sent, checked and cleaned: { kind, name, email, details }. Throws { code, message } otherwise.
export function validateSignup(body) {
  const kind = body && typeof body === 'object' ? body.kind : undefined;
  if (kind !== 'coach' && kind !== 'pilot') throw problem('bad_kind', 'That form is not one of ours.');
  const name = required(body.name, 100, 'bad_name', 'your name');
  const email = text(body.email).toLowerCase();
  if (email.length > 200 || !EMAIL.test(email)) throw problem('bad_email', 'Please give an email address we can reply to.');
  const details = kind === 'coach'
    ? { area: oneOf(body.area, AREAS, 'bad_area', 'what you coach'), link: link(body.link) }
    : { org: required(body.org, 150, 'bad_org', 'your organisation'), type: oneOf(body.type, TYPES, 'bad_type', 'who would use it') };
  return { kind, name, email, details };
}

// Discord shows what people typed as typed: markdown is escaped, links are not masked or previewed, nobody is pinged.
const plain = (s) => String(s).replace(/([\\*_~`|>#[\]()-])/g, '\\$1');
export function discordNotice({ id, kind, name, email, details }) {
  const lines = kind === 'coach'
    ? [`New coach waitlist sign-up (#${id})`, `Name: ${plain(name)}`, `Email: ${email}`, `What they coach: ${plain(details.area)}`, `Website or LinkedIn: ${details.link ? `<${details.link}>` : 'none given'}`]
    : [`New pilot request (#${id})`, `Name: ${plain(name)}`, `Organisation: ${plain(details.org)}`, `Work email: ${email}`, `Who would use it: ${plain(details.type)}`];
  return { content: lines.join('\n'), allowed_mentions: { parse: [] }, flags: 4 };
}

function loadSqlite() {
  const original = process.emitWarning; // node:sqlite warns once that it is experimental; keep the log clean
  process.emitWarning = function emitWarning(w, ...rest) {
    if (/sqlite/i.test(String(w?.message ?? w))) return undefined;
    return original.call(process, w, ...rest);
  };
  try {
    return createRequire(import.meta.url)('node:sqlite');
  } finally {
    process.emitWarning = original;
  }
}

function openFile(dataDir) {
  const { DatabaseSync } = loadSqlite();
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, 'signups.sqlite');
  fs.closeSync(fs.openSync(file, 'a', 0o600));
  fs.chmodSync(file, 0o600);
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`CREATE TABLE IF NOT EXISTS signups (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('coach', 'pilot')),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL,
    notified_at TEXT,
    notify_error TEXT
  )`);
  return db;
}

// discord: { token, channelId } or null (no notices; sign-ups are still kept).
export function createSignups({ dataDir, discord, fetch = globalThis.fetch, now = () => new Date() }) {
  const db = openFile(dataDir);
  const insert = db.prepare('INSERT INTO signups (kind, name, email, details, created_at) VALUES (?, ?, ?, ?, ?)');
  const sent = db.prepare('UPDATE signups SET notified_at = ?, notify_error = NULL WHERE id = ?');
  const failed = db.prepare('UPDATE signups SET notify_error = ? WHERE id = ?');

  async function notify(signup) {
    if (!discord?.token || !discord?.channelId) return 'Discord is not set up on this server.';
    try {
      const res = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(discord.channelId)}/messages`, {
        method: 'POST',
        headers: { authorization: `Bot ${discord.token}`, 'content-type': 'application/json', 'user-agent': 'DiscordBot (eluvo, 1)' },
        body: JSON.stringify(discordNotice(signup)),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok ? null : `Discord answered ${res.status}.`;
    } catch (err) {
      return `Discord could not be reached (${err?.name || 'error'}).`;
    }
  }

  return {
    async add(body) {
      const s = validateSignup(body);
      const { lastInsertRowid } = insert.run(s.kind, s.name, s.email, JSON.stringify(s.details), now().toISOString());
      const id = Number(lastInsertRowid);
      const why = await notify({ id, ...s });
      if (why) failed.run(why, id);
      else sent.run(now().toISOString(), id);
      return { id, notified: !why };
    },
    list() {
      return db.prepare('SELECT * FROM signups ORDER BY id').all().map((r) => ({ ...r, details: JSON.parse(r.details) }));
    },
    close() {
      db.close();
    },
  };
}
