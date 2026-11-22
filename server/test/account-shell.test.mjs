// The account pages (account/*.html) sit in the app shell like every other page, keep to their strict content policy,
// and never build markup from anything the server sends. Run from the repo root, as the other page tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadSchema, fieldOf } from '../profile/schema.mjs';
import { fakeDocument, toHtml } from './helpers/fake-dom.mjs';

const Account = createRequire(import.meta.url)('../../account/account.js');
const read = (f) => fs.readFileSync(f, 'utf8');
const PAGES = fs.readdirSync('account').filter((f) => f.endsWith('.html')).sort();
const SCRIPTS = fs.readdirSync('account').filter((f) => f.endsWith('.js')).sort();
const part = (h, name) => new RegExp(`<!-- shell:${name} -->[\\s\\S]*?<!-- /shell:${name} -->`).exec(h)?.[0];
// what tools/build-site.mjs does for a page one folder down: the site's own addresses go one level up
const up = (html) => html.replace(/\b(href|src)="(?![a-z]+:|#|\/|\.\.\/)([^"]+)"/g, '$1="../$2"');

test('the account pages are the ones this test knows', () => {
  assert.deepEqual(PAGES, EXPECTED_PAGES);
});
const EXPECTED_PAGES = ['index.html', 'legal.html', 'signup.html'];

test('every account page is in the app shell: the identical top bar and tab bar from tools/shell.html, with the site\'s addresses one folder up', () => {
  const snippet = read('tools/shell.html');
  const top = up(part(snippet, 'top')), tabs = up(part(snippet, 'tabs'));
  assert.ok(top.includes('href="../index.html"') && top.includes('href="#main"') && tabs.includes('href="../quest.html"') && tabs.includes('href="../more.html"'));
  const build = read('tools/build-site.mjs');
  for (const f of PAGES) {
    const h = read(`account/${f}`);
    assert.ok(build.includes(`"account/${f}"`), `${f}: tools/build-site.mjs puts the shell in`);
    assert.equal(part(h, 'top'), top, `${f}: the top bar`);
    assert.equal(part(h, 'tabs'), tabs, `${f}: the tab bar`);
    assert.equal(h.split('<!-- shell:top -->').length, 2, `${f}: once`);
    assert.equal(h.split('<!-- shell:tabs -->').length, 2, `${f}: once`);
    assert.match(h, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/, f);
    assert.match(h, /<link rel="stylesheet" href="\.\.\/app\.css">\s*<link rel="stylesheet" href="account\.css">/, f);
    assert.match(h, /<body class="app[^"]*" data-page="more" data-title="[^"]+" data-subpage>\s*<!-- shell:top -->[\s\S]*?<!-- \/shell:top -->\s*<script src="\.\.\/app\.js"><\/script>\s*<main class="app-main" id="main" tabindex="-1">/, `${f}: the top bar, app.js, then the page`);
    assert.match(h.slice(h.indexOf('</main>'), h.indexOf('<!-- shell:tabs -->') + 19), /^<\/main>\s*<!-- shell:tabs -->$/, `${f}: the tabs come straight after <main>`);
    assert.match(h, /<meta name="robots" content="noindex">/, f);
    assert.ok(!/—/.test(h), `${f}: no em dashes in what people read`);
    assert.ok(!/manifest/.test(h), `${f}: no manifest link (the policy has no manifest-src; the app is installed from the public pages)`);
  }
  // app.js finds sw.js beside itself, so a page one folder down registers the same worker with the whole site as its scope
  assert.match(read('app.js'), /new URL\('sw\.js', d\.currentScript\.src\)\.href/);
});

test('safety: no account script or page ever builds markup from text, and nothing comes from another site', () => {
  const MARKUP = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|srcdoc|\.html\(/;
  const RUNS_TEXT = /\beval\(|new Function\(|setTimeout\(\s*['"`]|setInterval\(\s*['"`]|javascript:/;
  for (const f of SCRIPTS) {
    const js = read(`account/${f}`);
    assert.ok(!MARKUP.test(js), `${f}: every server value goes in with textContent or an attribute setter`);
    assert.ok(!RUNS_TEXT.test(js), `${f}: nothing the content policy would stop`);
    assert.ok(!/window\.open\(/.test(js), `${f}: never a pop-up`);
    assert.ok(!/console\.(log|info|debug|warn|error)\(/.test(js), `${f}: nothing is logged in the browser (a token or an id could end up there)`);
    assert.ok(!/localStorage/.test(js), `${f}: nothing about a person is kept in the browser`);
    assert.deepEqual((js.match(/sessionStorage\.setItem\('([^']+)'/g) ?? []), f === 'account.js' ? ["sessionStorage.setItem('eluvo-code'"] : [], `${f}: the access code for this tab is the only thing kept`);
    assert.ok(!/https?:\/\/(?!site\.invalid)[a-z0-9.-]+\.[a-z]{2,}/i.test(js.replace(/\/\/[^\n]*/g, '')), `${f}: no address of another site`);
  }
  for (const f of PAGES) {
    const h = read(`account/${f}`);
    assert.ok(!/<script\b(?![^>]*\bsrc=")/.test(h), `${f}: every script is a file`);
    for (const m of h.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) assert.match(m[1], /^(\.\.\/app\.js|[a-z.]+\.js)$/, `${f}: ${m[1]} is this site's own`);
    assert.ok(!/<style\b|\sstyle="|\son[a-z]+\s*=/i.test(h), `${f}: no style or handler written in the page`);
    for (const m of h.matchAll(/<a\b[^>]*\bhref="https?:[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/, `${f}: a link to another site`);
    for (const m of h.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/, `${f}: a link in a new tab`);
  }
  for (const m of read('account/account.js').matchAll(/target: '_blank'[^}]*/g)) assert.match(m[0], /rel: 'noopener noreferrer'/);
  // the styles are files of this site, with nothing pulled in from a rule
  assert.ok(!/url\(|@import/.test(read('account/account.css')));
});

test('takeHash reads what came after # and takes it out of the address bar at once', () => {
  const calls = [];
  const win = { location: { hash: '#li=abc123&x=1', pathname: '/account/signup.html', search: '?next=%2Fquest.html' }, history: { replaceState: (...a) => calls.push(a) } };
  assert.deepEqual(Account.takeHash(win), { raw: 'li=abc123&x=1', li: 'abc123', x: '1' });
  assert.deepEqual(calls, [[null, '', '/account/signup.html?next=%2Fquest.html']]);
  const none = { location: { hash: '', pathname: '/account/index.html', search: '' }, history: { replaceState: () => assert.fail('nothing to remove') } };
  assert.deepEqual(Account.takeHash(none), { raw: '' });
  // a browser that will not rewrite the address still gives the value
  assert.equal(Account.takeHash({ location: { hash: '#error=linkedin', pathname: '/', search: '' }, history: { replaceState: () => { throw new Error('no'); } } }).error, 'linkedin');
});

test('the sign-in page says what happened when LinkedIn sends someone back, and shows its button only when the server has LinkedIn on', () => {
  const html = read('account/index.html'), js = read('account/index.page.js');
  assert.match(html, /<div class="stack" id="liBox" hidden>/, 'hidden until /api/health says linkedin: true');
  assert.match(js, /r\.body\.linkedin === true\) \$\('liBox'\)\.hidden = false/);
  assert.match(html, /<a class="[^"]*" id="liBtn" href="\/api\/auth\/linkedin\/start">/, 'a plain link in this tab');
  assert.ok(!/target=/.test(html.slice(html.indexOf('id="liBtn"') - 80, html.indexOf('id="liBtn"') + 80)));
  assert.match(js, /if \(!Account\.code\(\) && !typing\) return;/, 'with no access code in play the link itself is followed');
  assert.match(js, /Account\.sendWithCode\(document, function \(\) \{ return Account\.api\(startPath \+ '&json=1'\); \}\)/, 'with a code: asked for with the code in the header');
  assert.match(js, /\/\^https\?:\\\/\\\/\/\.test\(url\)\) \{ location\.assign\(url\)/, 'then a plain navigation');
  assert.ok(js.includes("linkedin_has_account: 'An account with this email already exists. Sign in with your password, then connect LinkedIn in Your profile.'"));
  for (const code of ['linkedin', 'linkedin_has_account', 'need_code', 'rate_limited']) assert.match(js, new RegExp(`^    ${code}: '[A-Z][^']{20,}\\.'`, 'm'), code);
  assert.match(js, /Account\.takeHash\(window\)/);
  assert.match(js, /hash\.error === 'need_code'\) \{ \$\('codeBox'\)\.hidden = false/);
  assert.match(html, /<p class="msg" id="notice" role="status" hidden><\/p>/);
});

test('a sign-up begun with LinkedIn: the id is read from # and removed, the email is shown and cannot be changed, and no password is asked', () => {
  const js = read('account/signup.page.js');
  assert.match(js, /var liPending = Account\.takeHash\(window\)\.li \|\| '';/);
  assert.match(js, /Account\.api\('\/api\/auth\/linkedin\/pending\?id=' \+ encodeURIComponent\(liPending\)\)/);
  assert.match(js, /if \(viaLinkedIn\) data\.linkedinPending = liPending;/);
  assert.match(js, /else \{ data\.email = value\('f-email'\)\.trim\(\); data\.password = value\('f-password'\); \}/);
  assert.match(js, /Start again with LinkedIn/);
  assert.match(js, /b\.field === 'linkedinPending'/, 'the server said it is no longer waiting');
  assert.match(js, /get\('setup'\) === '1'/, 'the owner\'s setup code is still asked for only with ?setup=1');

  const fields = [...loadSchema().fields.filter((f) => f.stage === 1), fieldOf('consent_parts_work')];
  const built = toHtml(Account.signupForm(fakeDocument(), fields, { linkedin: { email: 'sam@example.com' } }));
  assert.match(built, /<input type="email" id="f-email" name="email" autocomplete="off" aria-describedby="f-email-hint" readonly value="sam@example\.com">/);
  assert.ok(!built.includes('type="password"') && !built.includes('f-password'), 'no password fields');
  const answers = { first_name: 'Sam', age_band: '18 to 25', start_option: 'I want to grow my confidence', situation: 'Studying', experience_level: 'None yet', world: 'Retail', consents: { terms: true, privacy: true, ai: true, parts_work: 'Yes' } };
  assert.deepEqual(Account.signupProblems({ ...answers, linkedinPending: 'x' }, fields, { linkedin: true }), []);
  assert.deepEqual(Account.signupProblems(answers, fields).map((p) => p.field), ['email', 'password']);
});

test('problemText never shows a bare code: the server\'s sentence, or a plain one', () => {
  assert.equal(Account.problemText({ status: 409, body: { error: 'too_many', message: 'Remove one first.' } }), 'Remove one first.');
  assert.equal(Account.problemText({ status: 401, body: { error: 'need_signin' } }), 'You are signed out. Sign in again to carry on.');
  assert.equal(Account.problemText({ status: 500, body: { error: 'server_error' } }, 'Could not save that.'), 'Could not save that.');
  assert.ok(!/[a-z]_[a-z]/.test(Account.problemText({ status: 429, body: { error: 'rate_limited' } })));
});
