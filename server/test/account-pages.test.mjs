// The sign-up and sign-in pages, their helpers, the legal texts and the page's sign-in gate.
// Run from the repo root, as the other page tests are.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { startServer, api, signUp } from './helpers/spawn-server.mjs';
import { loadSchema, fieldOf } from '../profile/schema.mjs';
import { legalText } from '../profile/legal.mjs';
import { fakeDocument, toHtml } from './helpers/fake-dom.mjs';
import { CALL_HTML } from './helpers/kim-calls.mjs';

const Account = createRequire(import.meta.url)('../../account/account.js');
// A page, with the script that is its own (account/<name>.page.js) after it: the page's words and its code are checked together.
// quest.html is the call page as the build writes it with calls with Kim on (KIM_CALLS in tools/build-site.mjs): while
// they are paused the file itself is a short note, and the call page's own behaviour is still what is checked here.
const read = (file) => {
  if (file === 'quest.html') return CALL_HTML;
  const text = fs.readFileSync(file, 'utf8');
  const own = file.replace(/\.html$/, '.page.js');
  return /^account\/[a-z]+\.html$/.test(file) && fs.existsSync(own) ? `${text}\n${fs.readFileSync(own, 'utf8')}` : text;
};
// The sign-up form as markup: what Account.signupForm builds with DOM methods, written out with everything escaped.
const esc = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const formHtml = (fields, options) => toHtml(Account.signupForm(fakeDocument(), fields, options));
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

const stage1 = () => [...loadSchema().fields.filter((f) => f.stage === 1), fieldOf('consent_parts_work')];
const good = (overrides = {}) => ({
  email: 'sam@example.com', password: 'correct horse battery', first_name: 'Sam', age_band: '18 to 25', start_option: 'I want to grow my confidence',
  situation: 'Studying', experience_level: 'None yet', world: 'Retail', consents: { terms: true, privacy: true, ai: true, parts_work: 'Yes' }, ...overrides,
});

test('signupProblems flags a missing answer, a short password and a missing guardian, with the sheet\'s labels', () => {
  const fields = stage1();
  assert.deepEqual(Account.signupProblems(good(), fields), []);
  assert.deepEqual(Account.signupProblems(good({ pace_preference: 'Normal', accessibility_prefs: ['Larger text'], referral_source: 'Friend' }), fields), []);

  const one = (overrides) => {
    const problems = Account.signupProblems(good(overrides), fields);
    assert.equal(problems.length, 1, JSON.stringify(problems));
    return problems[0];
  };
  const missing = one({ world: '' });
  assert.equal(missing.field, 'world');
  assert.ok(missing.message.includes(fieldOf('world').label), missing.message); // the sheet's own question
  assert.equal(one({ first_name: '   ' }).field, 'first_name');
  assert.ok(one({ first_name: undefined }).message.includes('What should I call you?'));
  assert.equal(one({ first_name: 'x'.repeat(25) }).field, 'first_name');
  assert.equal(one({ age_band: '18-25' }).field, 'age_band');
  assert.equal(one({ pace_preference: 'Warp speed' }).field, 'pace_preference');
  assert.equal(one({ accessibility_prefs: ['Dark mode'] }).field, 'accessibility_prefs');

  const short = one({ password: 'short' });
  assert.equal(short.field, 'password');
  assert.match(short.message, /10/);
  assert.equal(one({ password: ' '.repeat(12) }).field, 'password');
  assert.equal(one({ password: 'x'.repeat(201) }).field, 'password');
  assert.equal(one({ password: 'sam@example.com' }).field, 'password');
  assert.equal(one({ email: 'sam@example' }).field, 'email');
  assert.equal(one({ email: '' }).field, 'email');

  const young = { age_band: '17 and under' };
  const guardian = one(young);
  assert.equal(guardian.field, 'guardian_consent');
  assert.ok(guardian.message.includes('parent or guardian'), guardian.message);
  assert.equal(one({ ...young, guardian: { name: 'Kim Lee', agreed: false } }).field, 'guardian_consent');
  assert.equal(one({ ...young, guardian: { name: '  ', agreed: true } }).field, 'guardian_consent');
  assert.equal(one({ ...young, guardian: { name: 'x'.repeat(61), agreed: true } }).field, 'guardian_consent');
  assert.deepEqual(Account.signupProblems(good({ ...young, guardian: { name: 'Kim Lee', agreed: true } }), fields), []);
  assert.deepEqual(Account.signupProblems(good({ guardian: undefined }), fields), []); // an adult needs none

  for (const kind of ['terms', 'privacy', 'ai']) {
    const p = one({ consents: { terms: true, privacy: true, ai: true, parts_work: 'Yes', [kind]: false } });
    assert.equal(p.field, `consent_${kind}`);
    assert.ok(p.message.includes(fieldOf(`consent_${kind}`).label), p.message);
  }
  assert.equal(one({ consents: { terms: true, privacy: true, ai: true } }).field, 'consent_parts_work');
  assert.equal(one({ consents: { terms: true, privacy: true, ai: true, parts_work: 'Maybe' } }).field, 'consent_parts_work');

  // everything wrong at once: one problem per answer, in the order of the form
  const all = Account.signupProblems({}, fields).map((p) => p.field);
  assert.deepEqual(all, ['email', 'password', 'first_name', 'age_band', 'consent_terms', 'consent_privacy', 'consent_ai', 'consent_parts_work', 'start_option', 'situation', 'experience_level', 'world']);
  assert.deepEqual(Account.signupProblems(null, fields).map((p) => p.field), all);
});

test('signupProblems agrees with the server on which answer is wrong', async () => {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com' });
  cleanups.push(s.stop);
  const fields = (await (await api(s.base, '/api/schema/stage1')).json()).fields;
  const cases = [{ world: 'Mining' }, { first_name: 'x'.repeat(25) }, { password: 'short' }, { age_band: '17 and under' }, { email: 'nope' },
    { consents: { terms: true, privacy: false, ai: true, parts_work: 'Yes' } }, { consents: { terms: true, privacy: true, ai: true } }, { accessibility_prefs: ['Dark mode'] }];
  for (const overrides of cases) {
    const form = { ...good(overrides), versions: { terms: 'v2', privacy: 'v2' } };
    const r = await api(s.base, '/api/auth/signup', { method: 'POST', body: form });
    assert.equal(r.status, 400, JSON.stringify(overrides));
    assert.equal((await r.json()).field, Account.signupProblems(form, fields)[0].field, JSON.stringify(overrides));
  }
});

test('nextUrl refuses "//evil.com", "https://evil.com" and "javascript:"', () => {
  const home = '/quest.html';
  assert.equal(Account.nextUrl('?next=/quest.html'), '/quest.html');
  assert.equal(Account.nextUrl('?next=%2Faccount%2Fprofile.html'), '/account/profile.html');
  assert.equal(Account.nextUrl('?a=1&next=/quest.html?x=1%23top'), '/quest.html?x=1#top');
  const safe = (got) => got.startsWith('/') && !got.startsWith('//') && !/[\\\u0000-\u001f]/.test(got) && new URL(got, 'https://site.example').origin === 'https://site.example';
  for (const bad of ['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com', '\\\\evil.com', '/%5Cevil.com', '%2F%2Fevil.com', '/\t/evil.com', '/\n/evil.com', ' /quest.html',
    'quest.html', 'evil.com', '', '/', '/%2F%2Fevil.com/../..//evil.com', 'data:text/html,x', '/quest.html\u0000', '///evil.com', '/.//evil.com/..//evil.com', '/a/..//evil.com']) {
    const got = Account.nextUrl(`?next=${encodeURIComponent(bad)}`);
    assert.ok(got === home || safe(got), `${JSON.stringify(bad)} -> ${got}`);
  }
  for (const bad of ['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com', '', '/a/..//evil.com']) assert.equal(Account.nextUrl(`?next=${encodeURIComponent(bad)}`), home, bad);
  assert.equal(Account.nextUrl('?next=//evil.com'), home);
  assert.equal(Account.nextUrl(''), home);
  assert.equal(Account.nextUrl(undefined), home);
  assert.equal(Account.nextUrl('?next=/a&next=//evil.com'), '/a'); // the first one, as the page reads it
});

// Every input, select and textarea has an id and a <label for> it; every fieldset has a legend.
function checkForm(html, name) {
  const labelled = new Set([...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map((m) => m[1]));
  const controls = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)].filter((m) => !/\btype="hidden"/.test(m[2]));
  assert.ok(controls.length > 0, `${name} has inputs`);
  for (const [, tag, attrs] of controls) {
    const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
    assert.ok(id, `${name}: ${tag} has an id`);
    assert.ok(labelled.has(id), `${name}: #${id} has a label`);
  }
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, `${name}: ids are unique`);
  const sets = html.match(/<fieldset\b/g)?.length ?? 0;
  assert.equal((html.match(/<fieldset\b[^>]*>\s*<legend\b/g) ?? []).length, sets, `${name}: every fieldset starts with a legend`);
  return { controls, sets };
}

test('the sign-up page has a label for every input and a legend for every group', () => {
  const page = read('account/signup.html');
  const fields = stage1();
  const built = formHtml(fields);
  assert.ok(page.includes('id="signupForm"') && page.includes('id="fields"'));
  const { sets } = checkForm(built, 'the sign-up form');
  assert.ok(sets >= 10, `${sets} groups`);

  // the sheet's wording, never retyped: every label and value shown comes from the fields
  for (const f of fields) assert.ok(built.includes(esc(f.label)), f.label);
  for (const name of ['age_band', 'start_option', 'situation', 'experience_level', 'world', 'pace_preference', 'accessibility_prefs', 'referral_source', 'consent_parts_work']) {
    for (const value of fieldOf(name).values) assert.ok(built.includes(`value="${esc(value)}"`), `${name}: ${value}`);
  }
  for (const value of ['Office and admin (more to come)', 'I want to get a job ASAP', 'What should I call you?']) assert.ok(!page.includes(value), `"${value}" is not typed into the page`);
  // nothing is ever parsed as markup: a label that looks like a tag is text, and the form is built with no HTML at all
  const evilLabel = Account.signupForm(fakeDocument(), [{ name: 'first_name', label: '<img src=x onerror=alert(1)>', type: 'text', requirement: 'Essential', stage: 1 }]);
  assert.ok(toHtml(evilLabel).includes('&lt;img') && !toHtml(evilLabel).includes('<img'));
  assert.equal(Account.signupFormHtml, undefined, 'no builder of markup is left');
  assert.equal(Account.escapeHtml, undefined);
  // a field's name is escaped too, wherever it lands: an id, a name attribute, a for
  for (const name of ['first_name', 'age_band', 'consent_terms', 'consent_parts_work', 'world', 'email']) {
    const evil = fields.map((f) => (f.name === name ? { ...f, name: `${name}"><script>alert(1)</script>` } : f));
    const out = formHtml(Object.assign(evil, {}));
    const direct = formHtml([{ ...fields.find((f) => f.name === name), name: `x"><script>alert(1)</script>` }]);
    assert.ok(!out.includes('<script>') && !direct.includes('<script>'), name);
  }
  // a group of radio buttons is a radiogroup named by its legend
  assert.match(built, /<fieldset id="g-age_band" role="radiogroup" aria-labelledby="g-age_band-legend"><legend id="g-age_band-legend">/);
  assert.match(built, /<fieldset id="g-accessibility_prefs" role="group" aria-labelledby="g-accessibility_prefs-legend">/);

  // the order of spec 6.3: account, name, age, agreements, guardian, the stage-1 choices
  const order = ['id="f-email"', 'id="f-password"', 'id="f-first_name"', 'name="age_band"', 'id="f-consent_terms"', 'id="f-consent_privacy"', 'id="f-consent_ai"', 'name="consent_parts_work"',
    'id="guardian"', 'name="start_option"', 'name="situation"', 'name="experience_level"', 'name="world"', 'name="pace_preference"', 'name="accessibility_prefs"', 'name="referral_source"'];
  const at = order.map((mark) => built.indexOf(mark));
  assert.ok(at.every((i) => i >= 0), JSON.stringify(order.filter((_, i) => at[i] < 0)));
  assert.deepEqual([...at].sort((a, b) => a - b), at);

  assert.match(built, /<fieldset id="guardian" hidden>/); // shown only for "17 and under"
  // the owner's setup code is asked for only when the page is opened with ?setup=1
  assert.ok(!built.includes('setup_token'));
  const withSetup = formHtml(fields, { setup: true });
  checkForm(withSetup, 'the sign-up form with a setup code');
  assert.match(withSetup, /<label for="f-setup_token">Setup code<\/label>/);
  assert.match(withSetup, /<input type="password" id="f-setup_token" name="setup_token" autocomplete="off"/);
  assert.match(page, /get\('setup'\) === '1'/);

  assert.match(built, /href="legal\.html#terms"/);
  assert.match(built, /href="legal\.html#privacy"/);
  assert.ok(built.includes('This part looks at the voices that hold you back at work or study. You can change this later.'));
  assert.match(built, /<input type="password" id="f-password"[^>]*autocomplete="new-password"/);
  assert.match(built, /<input type="email" id="f-email"[^>]*autocomplete="email"/);
  assert.match(page, /<div[^>]*id="errors"[^>]*aria-live="(polite|assertive)"/);
  assert.match(page, /<script src="account\.js"><\/script>/);
  assert.match(page, /<html lang="en"( data-kim-calls="off")?>/);
  assert.ok(!/—/.test(page + built), 'no em dashes in what people read');
});

test('the sign-in page is a labelled form with a way to sign up and a line about forgotten passwords', () => {
  const page = read('account/index.html');
  checkForm(page, 'the sign-in page');
  assert.match(page, /<input type="email" id="email"[^>]*autocomplete="email"/);
  assert.match(page, /<input type="password" id="password"[^>]*autocomplete="current-password"/);
  assert.match(page, /href="signup\.html"/);
  assert.ok(page.includes('Forgot your password? Ask the person who runs this pilot for a reset link.'));
  assert.ok(page.includes("That email or password didn't work. If you've tried several times, wait 15 minutes and try again.")); // one message for every failure
  assert.match(page, /<div[^>]*id="errors"[^>]*aria-live=/);
  const legal = read('account/legal.html');
  assert.match(legal, /id="terms"/);
  assert.match(legal, /id="privacy"/);
  for (const html of [page, legal, read('account/signup.html')]) {
    assert.ok(!/—/.test(html));
    assert.ok(!/\son[a-z]+="/.test(html), 'no inline handlers');
    assert.ok(!/innerHTML/.test(html), 'what the server sends is put on the page as text: no markup is ever built from it');
  }
});

test('the call page asks for sign-in in one place: where it asks the server how it is set up', () => {
  const body = (html, name) => {
    const at = html.indexOf(`function ${name}(`);
    assert.ok(at >= 0, `${name}() not found`);
    let depth = 0;
    for (let i = html.indexOf('{', at); i < html.length; i += 1) {
      if (html[i] === '{') depth += 1;
      else if (html[i] === '}' && (depth -= 1) === 0) return html.slice(at, i + 1);
    }
    throw new Error(`${name}() is not closed`);
  };
  for (const file of ['artifact/c-quest.html', 'quest.html']) {
    const html = read(file);
    const boot = body(html, 'bootSite');
    assert.match(boot, /h\.accounts/);
    assert.match(boot, /\/api\/me/);
    assert.ok(boot.includes('Sign in to call Kim'), file);
    assert.ok(boot.includes("accountUrl('index.html?next=/quest.html')") && boot.includes("accountUrl('signup.html?next=/quest.html')"), file); // both links keep the way back
    assert.ok(boot.includes('Sign out'), file);
    assert.match(boot, /EluvoApp\.action\('Your profile',[^;]*location\.assign\(accountUrl\('profile\.html'\)\)/, `${file}: Your profile is in the top bar once signed in`);
    assert.match(boot, /\/api\/auth\/logout/);
    assert.match(boot, /EluvoApp\.forgetShell\(\)/, `${file}: signing out drops the kept shell`);
    // nothing about accounts anywhere else in the page: the sign-in gate is one place, where the page asks the server how it is set up
    const rest = html.replace(boot, '');
    for (const mark of ['/api/me', 'h.accounts', 'Sign in to call Kim', 'account/', '/api/auth/']) assert.ok(!rest.includes(mark), `${file}: "${mark}" outside bootSite`);
  }
  assert.equal(body(read('quest.html'), 'bootSite'), body(read('artifact/c-quest.html'), 'bootSite'), 'quest.html is rebuilt');
});

test('the privacy notice says where speech and the voice run from what is switched on, and names a cloud service when one is', () => {
  const flat = (facts) => legalText('privacy', facts).text.replace(/\s+/g, ' ');
  // a speech service in the cloud is named, and "our own server" is not claimed for it
  const eleven = flat({ stt: 'ElevenLabs', voice: 'ElevenLabs', live: null });
  assert.match(eleven, /Turning your voice into text is done by ElevenLabs, an outside speech service: your audio is sent to it\./);
  assert.match(eleven, /The voice that reads replies aloud is made by ElevenLabs, an outside voice service: the words of each reply are sent to it\./);
  assert.ok(!/our own server/.test(eleven));
  assert.match(flat({ stt: 'OpenAI' }), /done by OpenAI, an outside speech service: your audio is sent to it\./);
  // speech on this machine: said so, and no provider is named
  const own = flat({ stt: 'local', voice: null, live: 'local' });
  assert.match(own, /Turning your voice into text is done on our own server\./);
  assert.match(own, /In a live video call, the voice and face you hear and see are made on our own server\./);
  assert.ok(!/ElevenLabs|OpenAI|outside (speech|voice) service/.test(own));
  // a speech or video service on another computer is not "our own server"
  const away = flat({ stt: 'remote', live: 'remote' });
  assert.match(away, /Turning your voice into text is done by a speech service on another computer: your audio is sent to it\./);
  assert.match(away, /made by a video service on another computer: the words of each reply are sent to it\./);
  assert.ok(!/our own server/.test(away));
  // a mixed set-up says each part truly
  const mixed = flat({ stt: 'ElevenLabs', live: 'local' });
  assert.match(mixed, /done by ElevenLabs/);
  assert.match(mixed, /the voice and face you hear and see are made on our own server/);
  // unknown values claim nothing
  assert.ok(!/our own server|Evil/.test(flat({ stt: 'Evil Corp', voice: 'x', live: 'x' })));
});

test('the privacy text says draft, names Anthropic, says pictures and audio are not stored, and says how to delete', () => {
  const { version, text } = legalText('privacy');
  assert.equal(version, 'v2');
  assert.equal(text.split('\n')[0], 'Draft. Needs legal review before any pilot.');
  const flat = text.replace(/\s+/g, ' ');
  assert.match(flat, /Anthropic/);
  assert.match(flat, /to write Kim's replies/);
  assert.match(flat, /summary of each session/);
  assert.match(flat, /Camera pictures and audio are not stored/);
  assert.match(flat, /kept until you delete your account/); // how long the conversation text is kept
  assert.match(flat, /Who can see it/);
  assert.match(flat, /Every time the owner opens a conversation it is logged/);
  assert.match(flat, /Download my data/);
  assert.match(flat, /Delete my account/);
  assert.match(flat, /\bCV\b/);
  assert.match(flat, /LinkedIn/);
  assert.match(flat, /The picture is thrown away/);
  // true to this deployment: what a live call sends, and no claim that health details are refused
  assert.match(flat, /still pictures from your camera and the words you say \(as text\) are sent to Anthropic's Claude/);
  assert.match(flat, /Anthropic processes what is sent to it under its own terms/);
  assert.match(flat, /We do not ask for these, and the sign-up and profile forms refuse them; anything you say in a conversation is kept as part of it\./);
  assert.ok(!/we refuse to save/.test(flat), 'no claim that a conversation is filtered');
  // looking out for the person: said plainly, and where the note is and is not shown
  assert.match(flat, /Your conversations are also read to notice when someone may need support/);
  assert.match(flat, /a short note is kept for the person who runs this site, so that someone can check in with you/);
  assert.match(flat, /It is not shown in Your profile\. It is included when you download your data, and it is deleted with your account\./);
  // only what is true is promised about editing
  assert.ok(!/see, change or clear every one/.test(flat));
  assert.match(flat, /change or clear the ones you gave or that were filled in for you/);
  assert.ok(!/You can see all of it in Your profile/.test(flat));
  assert.ok(!flat.includes('\u2014'), 'no em dashes');
  assert.match(flat, /We do not ask for health details\. Please do not share them\./);
  assert.ok(!/\{\{|\}\}/.test(text), 'nothing is left to fill in');
  assert.ok(!/\bAli\b/.test(text), 'the guide is Kim');
  // with nothing set up for speech, no provider is named and nothing is claimed to run here
  assert.ok(!/ElevenLabs|OpenAI|Whisper|our own server/i.test(flat), 'no provider is named, and nothing is claimed, unless it is configured');
  assert.match(flat, /Turning your voice into text is switched off on this site\./);
  const terms = legalText('terms');
  assert.equal(terms.text.split('\n')[0], 'Draft. Needs legal review before any pilot.');
  assert.ok(terms.text.length > 400);
  assert.match(terms.text, /not therapy/i);
  const cloud = legalText('privacy', { stt: 'ElevenLabs', voice: 'ElevenLabs', live: 'local' }).text;
  for (const t of [text, terms.text, cloud]) {
    assert.ok(!/—/.test(t), 'no em dashes');
    assert.ok(!/\b(utilize|pursuant|herein|aforementioned)\b/i.test(t));
    assert.ok(Math.max(...t.split('\n').map((l) => l.length)) <= 110, 'short lines');
  }
});

test('GET /api/schema/stage1 returns the sheet\'s labels', async () => {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com' });
  cleanups.push(s.stop);
  const r = await api(s.base, '/api/schema/stage1', { origin: null }); // no sign-in, no Origin: the sign-up page needs it first
  assert.equal(r.status, 200);
  const { fields } = await r.json();
  assert.deepEqual(fields, JSON.parse(JSON.stringify(stage1())));
  assert.deepEqual(fields.map((f) => f.name), ['email', 'first_name', 'age_band', 'consent_terms', 'consent_privacy', 'consent_ai', 'guardian_consent', 'start_option', 'situation',
    'experience_level', 'world', 'pace_preference', 'accessibility_prefs', 'referral_source', 'consent_parts_work']);
  assert.equal(fields.find((f) => f.name === 'world').label, 'Which kind of work would you like to try on?');
  assert.equal((await api(s.base, '/api/schema/stage1', { method: 'POST', body: {} })).status, 405);
  for (const p of ['/api/schema/stage5', '/api/schema/', '/api/schema']) {
    const other = await api(s.base, p);
    assert.ok([401, 404, 405].includes(other.status), `${p} ${other.status}`);
    assert.ok(!(await other.text()).includes('linkedin_url'), p); // nothing but stage 1 is public
  }

  // the pages themselves are served, and a signed-up person can then be recognised
  for (const [p, type] of [['/account/', 'text/html'], ['/account/index.html', 'text/html'], ['/account/signup.html', 'text/html'], ['/account/legal.html', 'text/html'], ['/account/account.js', 'text/javascript']]) {
    const page = await fetch(s.base + p);
    assert.equal(page.status, 200, p);
    assert.ok(page.headers.get('content-type').startsWith(type), p);
    await page.arrayBuffer();
  }
  const cookie = await signUp(s.base);
  assert.equal((await api(s.base, '/api/me', { cookie })).status, 200);
});

// bootSite() as the page has it, run against stand-ins for the page around it. The result says what the
// page did, in order; boot() runs it again (what the code box does once the code is right); actions are
// the top bar's buttons the page added, by label.
function bootWith(file, { health, me = 401, code = '', story = { quest: { started: false, turns: [], state: {} }, free: { turns: [], state: {} } }, local = null, flags = {}, api = '', userId = 'u1', importStatus = 201 }) {
  const html = read(file);
  const at = html.indexOf('function bootSite(');
  let depth = 0;
  let end = -1;
  for (let i = html.indexOf('{', at); i < html.length; i += 1) {
    if (html[i] === '{') depth += 1;
    else if (html[i] === '}' && (depth -= 1) === 0) { end = i + 1; break; }
  }
  const did = [];
  const el = () => ({ hidden: false, disabled: false, textContent: '', style: {}, children: [], attrs: {}, on: {}, appendChild(c) { this.children.push(c); }, addEventListener(type, fn) { this.on[type] = fn; }, setAttribute(k, v) { this.attrs[k] = v; }, remove() { this.removed = true; }, focus() { if (this.textContent) did.push(`focus:${this.textContent}`); } });
  const offline = el();
  const shownBoxes = []; // what the page put in front of the "offline" box (the offer to bring a saved story in)
  offline.parentNode = { insertBefore: (box) => shownBoxes.push(box) };
  const site = { base: null, code: '' };
  const actions = {};
  let signOut = null;
  const siteFetch = (pathname, opts = {}) => {
    did.push(`fetch:${pathname}`);
    if (pathname === '/api/health') return Promise.resolve({ ok: true, status: 200, json: async () => health });
    if (pathname === '/api/auth/logout') return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    if (pathname === '/api/story') return Promise.resolve({ ok: story !== null, status: story === null ? 500 : 200, json: async () => story });
    if (pathname === '/api/story/import') {
      did.push('import:' + JSON.parse(opts.body).turns.map((t) => `${t.role}=${t.content}`).join('|'));
      if (importStatus === 0) return Promise.reject(new Error('offline'));
      return Promise.resolve({ ok: importStatus === 201, status: importStatus, json: async () => ({}) });
    }
    return Promise.resolve({ ok: me === 200, status: me, json: async () => ({ user: { id: userId } }) });
  };
  const EluvoApp = {
    action(label, shapes, onClick) { did.push(`action:${label}`); actions[label] = onClick; signOut = { id: '', remove() { this.id = ''; } }; return signOut; },
    forgetShell() { did.push('forgetShell'); return Promise.resolve(1); },
  };
  const CQuest = {};
  const env = {
    window: { ELUVO_API: api, EluvoApp, CQuest }, sessionStorage: { getItem: () => code }, site, siteFetch, navigator: { onLine: true },
    document: { createTextNode: (t) => ({ textContent: t }) }, location: { protocol: 'https:', reload() { did.push('reload'); }, assign(to) { did.push(`go:${to}`); } },
    $: (id) => (id === 'offline' ? offline : id === 'signOutBtn' ? (signOut?.id === 'signOutBtn' ? signOut : null) : id === 'importBox' ? (shownBoxes.find((b) => !b.removed) ?? null) : id === 'profileBtn' ? null : el()), node: (tag, cls, text) => Object.assign(el(), { tag, className: cls, textContent: text ?? '' }),
    liveAvail: true, liveStarts: () => {}, forgetStory: () => did.push('forgetStory'),
    // the story: what GET /api/story gave goes to useServerStory; a story saved in this browser (local) may be offered once
    useServerStory: (j) => did.push(`story:${j.quest.started ? 'started' : 'empty'}`), load: () => local, shown: (t) => t.replace(/@@.*$/s, '').trim(), wipe: () => did.push('wipe'), note: (t) => did.push(`note:${t}`),
    localStorage: { getItem: (k) => flags[k] ?? null, setItem: (k, v) => { flags[k] = v; did.push(`flag:${k}=${v}`); } },
    askCode: () => did.push('askCode'), siteReady: () => did.push('siteReady'), unavailable: (why) => did.push(`unavailable:${why ?? ''}`),
  };
  const bootSite = new Function(...Object.keys(env), `${html.slice(at, end)}; return bootSite;`)(...Object.values(env));
  bootSite();
  return { did, site, offline, actions, CQuest, flags, shownBoxes, boot: bootSite, settle: () => new Promise((resolve) => setTimeout(resolve, 5)) };
}

test('with an access code and accounts both on, a new visitor is asked for the code first, then to sign in', async () => {
  for (const file of ['artifact/c-quest.html', 'quest.html']) {
    // nobody signed in, no code yet: the code box, and nothing about signing in (sign-up and sign-in need the code too)
    const fresh = bootWith(file, { health: { live: true, locked: true, unlocked: false, accounts: true } });
    await fresh.settle();
    assert.deepEqual(fresh.did, ['fetch:/api/health', 'askCode'], file);
    assert.ok(!fresh.offline.textContent.includes('Sign in'), file);

    // once the code is right the code box starts the page again (bootSite), which carries on to the sign-in check
    const coded = bootWith(file, { health: { live: true, locked: true, unlocked: true, accounts: true }, code: 'let-me-in' });
    await coded.settle();
    assert.deepEqual(coded.did, ['fetch:/api/health', 'fetch:/api/me'], file);
    assert.deepEqual(coded.offline.children.map((c) => c.textContent), ['Sign in to call Kim', 'You need an account to talk to Kim. Making one takes a minute.', 'Sign in', 'Make an account'], file);
    assert.deepEqual(coded.offline.children.filter((c) => c.href).map((c) => c.href), ['account/index.html?next=/quest.html', 'account/signup.html?next=/quest.html'], file);
    assert.equal(coded.offline.hidden, false);

    // the code is already known to this tab and the person is signed in: straight to the call page, with a Sign out button
    const known = bootWith(file, { health: { live: true, locked: true, unlocked: true, accounts: true }, me: 200, code: 'let-me-in' });
    await known.settle();
    assert.deepEqual(known.did, ['fetch:/api/health', 'fetch:/api/me', 'action:Your profile', 'action:Sign out', 'fetch:/api/story', 'story:empty', 'siteReady'], file);
    // the page is started again later (Try again, or the code box): one Sign out button, not two
    known.boot();
    await known.settle();
    assert.deepEqual(known.did.slice(7), ['fetch:/api/health', 'fetch:/api/me', 'fetch:/api/story', 'story:empty', 'siteReady'], file);
    // signing out: the server first, then the kept copy of the app's shell is dropped, then the page starts again
    known.did.length = 0;
    known.actions['Sign out']();
    await known.settle();
    assert.deepEqual(known.did, ['fetch:/api/auth/logout', 'forgetShell', 'reload'], file);

    // a code and no accounts: as before, no sign-in check at all
    const plain = bootWith(file, { health: { live: true, locked: true, unlocked: false, accounts: false } });
    await plain.settle();
    assert.deepEqual(plain.did, ['fetch:/api/health', 'askCode'], file);
    const plainCoded = bootWith(file, { health: { live: true, locked: true, unlocked: true, accounts: false }, code: 'let-me-in' });
    await plainCoded.settle();
    assert.deepEqual(plainCoded.did, ['fetch:/api/health', 'siteReady'], file);
    // no code, accounts on
    const open = bootWith(file, { health: { live: true, locked: false, unlocked: true, accounts: true } });
    await open.settle();
    assert.deepEqual(open.did, ['fetch:/api/health', 'fetch:/api/me'], file);
    // the sign-in check itself failing is "the server cannot be reached", never a blank page
    const broken = bootWith(file, { health: { live: true, locked: false, unlocked: true, accounts: true }, me: 500 });
    await broken.settle();
    assert.deepEqual(broken.did, ['fetch:/api/health', 'fetch:/api/me', 'unavailable:server'], file);
  }
  // the code box starts the page again once the code is right
  for (const file of ['artifact/c-quest.html', 'quest.html']) assert.match(read(file), /sessionStorage\.setItem\('eluvo-code',v\)\}catch\(x\)\{\}bootSite\(\);/, file);
});

test('Task 9: signed in, the page takes the story from the server; a story saved in the browser is offered to that person with three choices, and only a settled answer is remembered', async () => {
  const health = { live: true, locked: false, unlocked: true, accounts: true };
  const saved = { started: true, savedAt: Date.UTC(2026, 10, 3, 12), turns: [{ role: 'user', content: 'I feel stuck' }, { role: 'assistant', content: 'Tell me more.\n@@STATE {"step":2}' }], state: { step: 2 } };
  const serverStory = { quest: { started: true, turns: [{ role: 'user', content: 'hello' }], state: { step: 1 } }, free: { turns: [], state: {} } };
  for (const file of ['artifact/c-quest.html', 'quest.html']) {
    // the account has a story: it is used, and nothing is offered even with a story in the browser
    const has = bootWith(file, { health, me: 200, story: serverStory, local: saved });
    await has.settle();
    assert.deepEqual(has.did, ['fetch:/api/health', 'fetch:/api/me', 'action:Your profile', 'action:Sign out', 'fetch:/api/story', 'story:started', 'siteReady'], file);
    assert.equal(has.shownBoxes.length, 0, file);
    // the account's story is empty and the browser has one: offered, with what it is and three choices
    const offer = bootWith(file, { health, me: 200, local: saved });
    await offer.settle();
    assert.equal(offer.shownBoxes.length, 1, file);
    const [box] = offer.shownBoxes;
    assert.deepEqual(box.children.slice(0, 3).map((c) => c.textContent), ['This browser has a saved C-Quest story', 'Only bring it in if this story is yours. It becomes part of your account.', 'Saved on 3 November 2026. It starts: “I feel stuck”'], file);
    const [yes, later, notMine] = box.children[3].children;
    assert.deepEqual([yes.textContent, later.textContent, notMine.textContent], ['Bring it in', 'Not now', 'It’s not mine: remove it from this browser'], file);
    // Bring it in, and the server takes it (201): the turns go up (Kim's lines without their markers), this person's flag is set, the browser's copy goes, the story is read again
    offer.did.length = 0;
    yes.on.click();
    await offer.settle();
    assert.deepEqual(offer.did, ['fetch:/api/story/import', 'import:user=I feel stuck|assistant=Tell me more.', 'flag:cquest-imported:u1=1', 'wipe', 'fetch:/api/story', 'story:empty', 'note:Your saved story is in your account now. Call Kim to carry on.'], file);
    assert.equal(box.removed, true, file);
    // Not now: nothing is sent, removed or remembered; the offer is not made again on this page, and is on the next visit
    const wait = bootWith(file, { health, me: 200, local: saved });
    await wait.settle();
    wait.did.length = 0;
    wait.shownBoxes[0].children[3].children[1].on.click();
    assert.deepEqual([wait.did, wait.shownBoxes[0].removed, wait.flags], [[], true, {}], file);
    wait.boot();
    await wait.settle();
    assert.equal(wait.shownBoxes.length, 1, `${file}: not asked again on this page`);
    // It's not mine: the copy in this browser goes and this person is never asked again; nothing is sent
    const refuse = bootWith(file, { health, me: 200, local: saved });
    await refuse.settle();
    refuse.did.length = 0;
    refuse.shownBoxes[0].children[3].children[2].on.click();
    await refuse.settle();
    assert.deepEqual(refuse.did, ['flag:cquest-imported:u1=1', 'wipe', 'note:That story has been removed from this browser.'], file);
    assert.equal(refuse.shownBoxes[0].removed, true, file);
    // the flag is this person's own: set, there is no offer; another person's flag (a shared browser), or the old one for the whole browser, hides nothing
    const asked = bootWith(file, { health, me: 200, local: saved, flags: { 'cquest-imported:u1': '1' } });
    await asked.settle();
    assert.equal(asked.shownBoxes.length, 0, file);
    const shared = bootWith(file, { health, me: 200, local: saved, userId: 'u2', flags: { 'cquest-imported:u1': '1', 'cquest-imported': '1' } });
    await shared.settle();
    assert.equal(shared.shownBoxes.length, 1, file);
    // a story saved before dates were kept says so, and a long first line is cut
    const old = bootWith(file, { health, me: 200, local: { started: true, turns: [{ role: 'assistant', content: 'Hello.' }, { role: 'user', content: 'x'.repeat(200) }], state: {} } });
    await old.settle();
    assert.equal(old.shownBoxes[0].children[2].textContent, `Saved before you signed in. It starts: “${'x'.repeat(80)}…”`, file);
    // I5: the server says the account already has a story (409): settled, the buttons are not left dead, and the copy in this browser can be removed or kept
    for (const [pick, did] of [[0, ['wipe', 'note:That story has been removed from this browser.']], [1, []]]) {
      const full = bootWith(file, { health, me: 200, local: saved, importStatus: 409 });
      await full.settle();
      full.did.length = 0;
      full.shownBoxes[0].children[3].children[0].on.click();
      await full.settle();
      assert.deepEqual(full.did.slice(0, 3), ['fetch:/api/story/import', 'import:user=I feel stuck|assistant=Tell me more.', 'flag:cquest-imported:u1=1'], file);
      assert.ok(!full.did.includes('wipe'), `${file}: nothing is removed until the person says so`);
      assert.equal(full.shownBoxes.length, 2, file);
      const [, second] = full.shownBoxes;
      assert.equal(full.shownBoxes[0].removed, true, file);
      assert.deepEqual(second.children.slice(0, 2).map((c) => c.textContent), ['Your account already has a story', 'So the saved one was not brought in. It is still in this browser.'], file);
      assert.deepEqual(second.children[2].children.map((c) => c.textContent), ['Remove it from this browser', 'Keep it here'], file);
      full.did.length = 0;
      second.children[2].children[pick].on.click();
      assert.deepEqual([full.did, second.removed], [did, true], file);
    }
    // I5: any other answer (too many requests, a server fault, no connection) settles nothing: the buttons work again, with a plain message
    for (const importStatus of [429, 500, 0]) {
      const failed = bootWith(file, { health, me: 200, local: saved, importStatus });
      await failed.settle();
      failed.did.length = 0;
      const buttons = failed.shownBoxes[0].children[3].children;
      buttons[0].on.click();
      assert.deepEqual(buttons.map((b) => b.disabled), [true, true, true], `${file}: no second tap while it is being sent`);
      await failed.settle();
      assert.deepEqual(failed.did, ['fetch:/api/story/import', 'import:user=I feel stuck|assistant=Tell me more.', 'note:That story could not be brought in just now. Nothing has changed. Try again in a moment.', 'focus:Bring it in'], `${file}: ${importStatus}`);
      assert.deepEqual([buttons.map((b) => b.disabled), failed.shownBoxes[0].removed, failed.flags], [[false, false, false], undefined, {}], `${file}: ${importStatus}`);
    }
    // no story in the browser: no offer; the story could not be read: "the server cannot be reached", never an empty story shown as theirs
    const none = bootWith(file, { health, me: 200 });
    await none.settle();
    assert.equal(none.shownBoxes.length, 0, file);
    const broken = bootWith(file, { health, me: 200, story: null });
    await broken.settle();
    assert.deepEqual(broken.did.slice(-2), ['fetch:/api/story', 'unavailable:server'], file);
    // accounts off: the page never asks for a story, and behaves as before
    const off = bootWith(file, { health: { live: true, locked: false, unlocked: true, accounts: false }, local: saved });
    await off.settle();
    assert.deepEqual(off.did, ['fetch:/api/health', 'siteReady'], file);

    const html = read(file);
    // signed in, nothing of the story is written to the browser; "Start over" and "Clear free chat" also tell the server
    assert.match(html, /function save\(\)\{if\(serverStory\)return;try\{S\.savedAt=Date\.now\(\);/, `${file}: a story saved in the browser keeps when`);
    assert.match(html, /function saveFree\(\)\{if\(serverStory\)return;/, file);
    assert.match(html, /function tellServer\(pathname\)\{\s*if\(!serverStory\)return;/, file);
    assert.match(html, /renderStory\(\);closeSide\(\);\s*tellServer\('\/api\/story\/reset'\);/, file);
    assert.match(html, /function clearFree\(\)\{[^\n]*tellServer\('\/api\/story\/clear-free'\)\}/, file);
    assert.equal((html.match(/serverStory=true/g) ?? []).length, 1, `${file}: only useServerStory switches it on`);
  }
});

test('I2: on a page served from somewhere else, the account links go to the server\'s own address, and come back to its quest.html', async () => {
  const health = { live: true, locked: false, unlocked: true, accounts: true };
  for (const file of ['artifact/c-quest.html', 'quest.html']) {
    // nobody signed in: both ways in are on the server (config.js names it, here with a slash at the end)
    const out = bootWith(file, { health, api: 'https://eluvo.example/' });
    await out.settle();
    assert.deepEqual(out.offline.children.filter((c) => c.href).map((c) => c.href), ['https://eluvo.example/account/index.html?next=/quest.html', 'https://eluvo.example/account/signup.html?next=/quest.html'], file);
    // signed in: Your profile is the server's page too
    const signed = bootWith(file, { health, me: 200, api: 'https://eluvo.example' });
    await signed.settle();
    signed.did.length = 0;
    signed.actions['Your profile']();
    assert.deepEqual(signed.did, ['go:https://eluvo.example/account/profile.html'], file);
    // the call ended signed out: the same
    signed.CQuest.needSignIn();
    assert.deepEqual(signed.offline.children.filter((c) => c.href).map((c) => c.href), ['https://eluvo.example/account/index.html?next=/quest.html', 'https://eluvo.example/account/signup.html?next=/quest.html'], file);
    // on the server's own pages the links stay beside the page, as before
    const home = bootWith(file, { health, me: 200 });
    await home.settle();
    home.did.length = 0;
    home.actions['Your profile']();
    assert.deepEqual(home.did, ['go:account/profile.html'], file);
  }
  assert.match(read('server/README.md'), /With accounts on, people use the server’s own address|With accounts on, people use the server's own address/);
});

test('a call that ends because the person is signed out shows the sign-in prompt, and the top bar\'s account buttons go', async () => {
  for (const file of ['artifact/c-quest.html', 'quest.html']) {
    const page = bootWith(file, { health: { live: true, locked: false, unlocked: true, accounts: true }, me: 200 });
    await page.settle();
    assert.equal(typeof page.CQuest.needSignIn, 'function', file);
    assert.ok(!page.did.includes('forgetStory'), file);
    page.CQuest.needSignIn();
    assert.ok(page.did.includes('forgetStory'), `${file}: M2: the story on the screen and in memory goes with the sign-in`);
    assert.match(read(file), /function forgetStory\(\)\{S=\{started:false,turns:\[\],state:blank\(\),chips:\[\]\};F=blankFree\(\);emptyLog\(\);\$\('supportBox'\)\.hidden=true;note\(''\);renderStory\(\)\}/, file);
    assert.doesNotMatch(/function forgetStory\(\)\{[^\n]*\}/.exec(read(file))[0], /wipe|localStorage/, `${file}: a story saved in this browser before the account is not touched`);
    assert.deepEqual(page.offline.children.map((c) => c.textContent), ['You are signed out', 'Your call has ended. Sign in again to carry on with Kim.', 'Sign in', 'Make an account'], file);
    assert.equal(page.offline.hidden, false, file);
  }
  const live = fs.readFileSync('live.js', 'utf8'), state = fs.readFileSync('live-state.js', 'utf8');
  assert.match(live, /if \(r\.status === 401 && j\.error === 'need_signin'\) throw \{ code: 'need_signin' \};/, 'a 401 from /avatar/* that says need_signin');
  assert.ok(live.indexOf("j.error === 'need_signin'") < live.indexOf("throw { code: 'need_code' }"), 'checked before the access-code case');
  assert.match(live, /if \(needCode === 'signin'\) \{ if \(Q\.needSignIn\) Q\.needSignIn\(\); \}/);
  assert.match(state, /else if \(c === 'need_signin'\) ui\.end\('', 'signin'\);/);
});

test('the sign-in and sign-up pages ask for the access code when the server wants one, and send it to /api/unlock', async () => {
  for (const file of ['account/index.html', 'account/signup.html']) {
    const page = read(file);
    assert.match(page, /<fieldset id="codeBox" hidden>\s*<legend>/, file);
    assert.match(page, /<label for="accessCode">Access code<\/label>/, file);
    assert.match(page, /<input type="password" id="accessCode"[^>]*autocomplete="off"/, file);
    assert.match(page, /Account\.sendWithCode\(document, function \(\) \{\s*return Account\.api\('\/api\/auth\/(login|signup)'/, file);
    assert.match(page, /Account\.codeProblem\(b\)/, file);
    assert.ok(!page.includes('Open the quest page, enter your access code'), `${file}: no detour through another page`);
  }
  // Account.unlock posts the code, and keeps it for this tab only when the server says it is right
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com', ACCESS_CODE: 'let-me-in' });
  cleanups.push(s.stop);
  const kept = new Map();
  const real = { fetch: globalThis.fetch, sessionStorage: globalThis.sessionStorage };
  globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  globalThis.fetch = (path, opts = {}) => real.fetch(s.base + path, { ...opts, headers: { ...opts.headers, origin: s.base } });
  try {
    const refused = await Account.api('/api/auth/login', { body: { email: 'sam@example.com', password: 'correct horse battery' } });
    assert.deepEqual([refused.status, refused.body.error], [401, 'need_code']);
    assert.equal((await Account.unlock('not-the-code')).ok, false);
    assert.equal(kept.size, 0);
    assert.equal((await Account.unlock(' let-me-in ')).ok, true);
    assert.equal(kept.get('eluvo-code'), 'let-me-in');
    const form = { ...good(), versions: { terms: 'v2', privacy: 'v2' } };
    assert.equal((await Account.api('/api/auth/signup', { body: form })).status, 201); // the code now rides along
    assert.equal((await Account.api('/api/auth/login', { body: { email: form.email, password: form.password } })).status, 200);
    // the page's flow: a refusal for want of a code opens the box; with a code typed, it is checked first
    kept.clear();
    const box = { hidden: true };
    const input = { value: '' };
    const doc = { getElementById: (id) => (id === 'codeBox' ? box : id === 'accessCode' ? input : null) };
    const login = () => Account.api('/api/auth/login', { body: { email: form.email, password: form.password } });
    const first = await Account.sendWithCode(doc, login);
    assert.equal(first.body.error, 'need_code');
    assert.equal(box.hidden, false);
    assert.deepEqual(Account.codeProblem(first.body), { field: 'accessCode', message: 'This preview is by invitation. Enter your access code.' });
    input.value = 'wrong';
    const wrong = await Account.sendWithCode(doc, login);
    assert.deepEqual(Account.codeProblem(wrong.body), { field: 'accessCode', message: 'That code is not right. Try again.' });
    input.value = 'let-me-in';
    assert.equal((await Account.sendWithCode(doc, login)).status, 200);
    assert.equal(Account.codeProblem({ error: 'bad_login' }), null);
  } finally {
    globalThis.fetch = real.fetch;
    if (real.sessionStorage === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = real.sessionStorage;
  }
});

// Just enough of a page for Account.showProblems: elements with attributes, and a list of them all.
function fakePage() {
  const all = [];
  const make = (tag, id = '') => {
    const attrs = new Map();
    const el = {
      tag, id, textContent: '', className: '', children: [], focused: 0, listeners: {},
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k),
      appendChild(c) { el.children.push(c); }, addEventListener(type, fn) { el.listeners[type] = fn; }, focus() { el.focused += 1; }, scrollIntoView() { el.scrolled = true; },
    };
    Object.defineProperty(el, 'textContent', { get: () => el.text ?? '', set: (v) => { el.text = v; el.children.length = 0; } });
    all.push(el);
    return el;
  };
  const doc = { createElement: (tag) => make(tag), querySelectorAll: (sel) => (sel === '[aria-invalid]' ? all.filter((el) => el.getAttribute('aria-invalid') !== null) : []) };
  return { doc, make };
}

test('a problem marks its input, or the whole group for radio buttons, and ties the message to it', () => {
  const { doc, make } = fakePage();
  const box = make('div', 'errors');
  const email = make('input', 'f-email');
  const password = make('input', 'f-password');
  password.setAttribute('aria-describedby', 'f-password-hint');
  const group = make('fieldset', 'g-world');
  const firstRadio = make('input', 'f-world-0');
  const targetOf = (field) => ({ email: { input: email }, password: { input: password }, world: { input: firstRadio, group } })[field] ?? null;

  Account.showProblems(doc, box, [{ field: 'password', message: 'Too short.' }, { field: 'world', message: 'Pick one.' }, { field: '', message: 'Something else.' }, { field: 'nowhere', message: 'Lost.' }], targetOf);
  assert.equal(box.className, 'on');
  const [lead, list] = box.children;
  assert.equal(lead.textContent, '4 things to fix:');
  assert.deepEqual(list.children.map((li) => li.id), ['err-0', 'err-1', 'err-2', 'err-3']);
  assert.equal(list.children[0].children[0].href, '#f-password');
  assert.equal(list.children[0].children[0].textContent, 'Too short.');
  assert.equal(list.children[2].textContent, 'Something else.');
  assert.equal(list.children[3].textContent, 'Lost.');
  // the input is invalid and described by its hint and its message
  assert.equal(password.getAttribute('aria-invalid'), 'true');
  assert.equal(password.getAttribute('aria-describedby'), 'f-password-hint err-0');
  // for radio buttons the group carries both, and the first answer takes the focus
  assert.equal(group.getAttribute('aria-invalid'), 'true');
  assert.equal(group.getAttribute('aria-describedby'), 'err-1');
  assert.equal(firstRadio.getAttribute('aria-invalid'), null);
  assert.equal(password.focused, 1); // the first problem
  assert.equal(firstRadio.focused, 0);
  list.children[1].children[0].listeners.click({ preventDefault() {} });
  assert.equal(firstRadio.focused, 1);

  // the next round starts clean: marks gone, the hint back as it was
  Account.showProblems(doc, box, [{ field: 'email', message: 'Not an email.' }], targetOf);
  assert.equal(password.getAttribute('aria-invalid'), null);
  assert.equal(password.getAttribute('aria-describedby'), 'f-password-hint');
  assert.equal(group.getAttribute('aria-invalid'), null);
  assert.equal(group.getAttribute('aria-describedby'), null);
  assert.equal(email.getAttribute('aria-describedby'), 'err-0');
  assert.equal(box.children[0].textContent, 'One thing to fix:');
  Account.showProblems(doc, box, [], targetOf);
  assert.equal(box.className, '');
  assert.equal(box.children.length, 0);
  assert.equal(email.getAttribute('aria-invalid'), null);
  // a problem with nowhere to point: the box itself is brought into view
  Account.showProblems(doc, box, [{ field: '', message: 'Try again.' }], targetOf);
  assert.equal(box.scrolled, true);

  // both pages use the one helper, and the sign-up page points a group's problem at its fieldset
  for (const file of ['account/index.html', 'account/signup.html']) assert.match(read(file), /Account\.showProblems\(document, \$\('errors'\), problems, targetOf\)/, file);
  assert.match(read('account/signup.html'), /group: \$\('g-' \+ field\)/);
});

test('the pages show the server\'s own words for a 429, which say how long to wait', () => {
  for (const file of ['account/index.html', 'account/signup.html']) {
    const page = read(file);
    assert.match(page, /message: b\.message \|\|/, file);
    // the one place a page has words of its own for it: a LinkedIn sign-in sent back here as #error=rate_limited
    assert.ok(!/rate_limited/.test(page.replace(/^\s*rate_limited: 'Too many tries\. Wait 15 minutes, then try again\.'\s*$/m, '')), `${file}: no wait of its own`);
  }
});

test('Low 7: the account pages are sent with a strict content policy and no referrer, and they keep to it: no script or style in the page itself, and nothing loaded from anywhere but this site', async () => {
  const s = await startServer({ OWNER_EMAIL: 'owner@example.com' });
  try {
    // M5: no 'unsafe-inline' for styles, and no font service (the account pages use the device's own fonts)
    const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    for (const p of ['/account/', '/account/index.html', '/account/signup.html', '/account/legal.html', '/account/account.css', '/account/account.js', '/account/profile.html', '/account/profile.page.js', '/account/upload.js', '/account/admin.html', '/account/admin.page.js', '/account/reset.html', '/account/reset.page.js', '/account/index.page.js', '/account/signup.page.js', '/account/legal.page.js']) {
      const r = await fetch(s.base + p);
      await r.arrayBuffer();
      assert.deepEqual([r.status, r.headers.get('content-security-policy'), r.headers.get('referrer-policy'), r.headers.get('x-content-type-options'), r.headers.get('cache-control')], [200, CSP, 'no-referrer', 'nosniff', 'no-store, no-transform'], p);
    }
    assert.equal((await fetch(`${s.base}/account/index.page.js`)).headers.get('content-type'), 'text/javascript; charset=utf-8');
    // the rest of the site is as it was: the policy is the account pages' own
    assert.equal((await fetch(`${s.base}/index.html`)).headers.get('content-security-policy'), null);
  } finally {
    await s.stop();
  }
  // what the pages are made of, so the policy is not broken by the pages it protects
  const EXTRA_SCRIPTS = { signup: ['upload.js'], profile: ['upload.js'] };
  for (const name of ['index', 'signup', 'legal', 'profile', 'admin']) {
    const html = fs.readFileSync(`account/${name}.html`, 'utf8');
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    assert.deepEqual(scripts.map((m) => [m[1].trim(), m[2].trim()]), [['src="../app.js"', ''], ['src="account.js"', ''], ...(EXTRA_SCRIPTS[name] ?? []).map((f) => [`src="${f}"`, '']), [`src="${name}.page.js"`, '']], `${name}.html: every script is a file of this site`);
    assert.ok(!/<style\b|\sstyle="/.test(html), `${name}.html: its styles are files too (../app.css and account.css), none written in the page`);
    assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]), ['../app.css', 'account.css'], name);
    assert.ok(!/\son[a-z]+\s*=/i.test(html.replace(/<style[\s\S]*?<\/style>/g, '')), `${name}.html: no inline handlers`);
    assert.ok(!/javascript:/i.test(html));
    const loaded = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => /^(https?:)?\/\//.test(u));
    assert.deepEqual([...new Set(loaded)], [], `${name}.html: nothing from outside`);
    assert.ok(!/url\(|@import|data:/.test(html), `${name}.html: no picture or style pulled in from a style rule`);
    const js = fs.readFileSync(`account/${name}.page.js`, 'utf8');
    assert.ok(!/\beval\(|new Function\(|document\.write|setTimeout\(\s*['"`]/.test(js), `${name}.page.js: nothing the policy would stop`);
    assert.ok(js.length > 100);
  }
});
