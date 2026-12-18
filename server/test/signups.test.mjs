// The coach waitlist and the pilot request (the owner, 18 December 2026): each sign-up is saved on Eluvo's own server
// and a notice is posted to the owner's Discord channel by the bot. The forms stay hidden until the owner says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateSignup, discordNotice, createSignups } from '../signups.mjs';
import { startServer, api } from './helpers/spawn-server.mjs';

const read = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'eluvo-signups-'));
const coach = (o = {}) => ({ kind: 'coach', name: 'Jo Lee', email: 'Jo@Example.com', area: 'Interviews', link: 'https://example.com/jo', ...o });
const pilot = (o = {}) => ({ kind: 'pilot', name: 'Ana Ruiz', org: 'Westside Jobs', email: 'ana@westside.example.org', type: 'School leavers', ...o });

// A fake fetch that records what was sent to Discord.
function fakeFetch(status = 200) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: status < 300, status, text: async () => '' };
  };
  return Object.assign(fn, { calls });
}

test('a coach sign-up is cleaned: trimmed, email lower-cased, only the form’s fields kept', () => {
  const s = validateSignup({ ...coach({ name: '  Jo Lee  ' }), extra: 'dropped' });
  assert.deepEqual(s, { kind: 'coach', name: 'Jo Lee', email: 'jo@example.com', details: { area: 'Interviews', link: 'https://example.com/jo' } });
});

test('a pilot request is cleaned to its own fields', () => {
  assert.deepEqual(validateSignup(pilot()), { kind: 'pilot', name: 'Ana Ruiz', email: 'ana@westside.example.org', details: { org: 'Westside Jobs', type: 'School leavers' } });
});

test('a sign-up the form could not have sent is refused, with a plain reason', () => {
  const bad = [
    [{ ...coach(), kind: 'other' }, 'bad_kind'],
    [coach({ name: '' }), 'bad_name'],
    [coach({ name: 'x'.repeat(101) }), 'bad_name'],
    [coach({ email: 'not an email' }), 'bad_email'],
    [coach({ area: 'Astrology' }), 'bad_area'],
    [coach({ link: 'javascript:alert(1)' }), 'bad_link'],
    [pilot({ org: '' }), 'bad_org'],
    [pilot({ type: 'Everyone' }), 'bad_type'],
    [null, 'bad_kind'],
  ];
  for (const [body, code] of bad) assert.throws(() => validateSignup(body), (e) => e.code === code && typeof e.message === 'string', code);
  assert.equal(validateSignup(coach({ link: '' })).details.link, '', 'the link is optional');
});

test('the notice says what was signed up for, cannot ping anyone, and shows no previews', () => {
  const n = discordNotice({ id: 7, ...validateSignup(coach({ name: '@everyone **Jo** [x](https://bad.example)' })) });
  assert.match(n.content, /^New coach waitlist sign-up \(#7\)/);
  assert.match(n.content, /Email: jo@example\.com/);
  assert.match(n.content, /What they coach: Interviews/);
  assert.ok(!n.content.includes('**Jo**') && n.content.includes('\\*\\*Jo\\*\\*'), 'markdown in what people typed is shown as typed');
  assert.ok(!n.content.includes('[x](https'), 'no masked links');
  assert.deepEqual(n.allowed_mentions, { parse: [] });
  assert.equal(n.flags, 4, 'link previews are suppressed');
  assert.match(discordNotice({ id: 8, ...validateSignup(pilot()) }).content, /^New pilot request \(#8\)[\s\S]*Organisation: Westside Jobs[\s\S]*Who would use it: School leavers/);
});

test('a sign-up is saved first, then posted to the channel by the bot', async () => {
  const dir = tmp();
  const fetch = fakeFetch();
  const s = createSignups({ dataDir: dir, discord: { token: 'T', channelId: '123' }, fetch });
  try {
    const r = await s.add(coach());
    assert.equal(r.notified, true);
    assert.equal(fetch.calls.length, 1);
    assert.equal(fetch.calls[0].url, 'https://discord.com/api/v10/channels/123/messages');
    assert.equal(fetch.calls[0].init.headers.authorization, 'Bot T');
    const [row] = s.list();
    assert.equal(row.kind, 'coach');
    assert.equal(row.email, 'jo@example.com');
    assert.deepEqual(row.details, { area: 'Interviews', link: 'https://example.com/jo' });
    assert.ok(row.notified_at, 'the notice is recorded as sent');
    assert.equal((fs.statSync(path.join(dir, 'signups.sqlite')).mode & 0o777), 0o600, 'the file is private');
  } finally {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('when Discord fails or is not set up, the sign-up is still kept and the failure is recorded, without the token', async () => {
  const dir = tmp();
  const s = createSignups({ dataDir: dir, discord: { token: 'SECRET-T', channelId: '123' }, fetch: fakeFetch(403) });
  const off = createSignups({ dataDir: dir, discord: null, fetch: fakeFetch() });
  try {
    assert.equal((await s.add(pilot())).notified, false);
    assert.equal((await off.add(coach())).notified, false);
    const rows = s.list();
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => !r.notified_at && r.notify_error), 'each says why it was not posted');
    assert.ok(rows.every((r) => !r.notify_error.includes('SECRET-T')));
  } finally {
    s.close(); off.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the server takes a sign-up from its own pages, with no access code, and refuses other sites', async () => {
  const srv = await startServer({ ACCESS_CODE: 'code-for-kim' });
  try {
    const ok = await api(srv.base, '/api/signup', { method: 'POST', body: pilot() });
    assert.equal(ok.status, 201);
    assert.deepEqual(await ok.json(), { ok: true });
    const other = await api(srv.base, '/api/signup', { method: 'POST', body: pilot(), origin: 'https://evil.example' });
    assert.equal(other.status, 403);
    const bad = await api(srv.base, '/api/signup', { method: 'POST', body: pilot({ email: 'nope' }) });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error, 'bad_email');
    // a filled-in trap field (people never see it) is thanked and not kept
    const bot = await api(srv.base, '/api/signup', { method: 'POST', body: pilot({ website: 'spam' }) });
    assert.equal(bot.status, 201);
    const s = createSignups({ dataDir: srv.dataDir, discord: null });
    assert.equal(s.list().length, 1);
    s.close();
    assert.ok(!srv.output().includes('ana@westside.example.org'), 'no sign-up is written to the log');
  } finally {
    await srv.stop();
  }
});

test('the forms post to the server, keep the trap field out of sight, and stay hidden until the owner says', () => {
  for (const [page, form, section, button] of [['coaches.html', 'cform', 'join', '#join'], ['providers.html', 'pform', 'contact', '#contact']]) {
    const h = read(page);
    assert.match(h, new RegExp(`<section class="cta" id="${section}" hidden>`), page + ': the form stays hidden');
    assert.match(h, new RegExp(`<a class="btn btn-gold" href="${button}" hidden>`), page + ': its button stays hidden');
    assert.match(h, new RegExp(`<form id="${form}" data-kind="(coach|pilot)">`));
    assert.match(h, /<label class="trap" aria-hidden="true">[^<]*<input type="text" name="website" tabindex="-1" autocomplete="off"><\/label>/);
    assert.ok(!h.includes('This form is not connected'), page + ': the mockup line is gone');
    assert.match(h, /<script src="signup.js"><\/script>/);
  }
  const js = read('signup.js');
  assert.match(js, /'api\/signup'/);
  assert.ok(!/console\.log/.test(js));
});
