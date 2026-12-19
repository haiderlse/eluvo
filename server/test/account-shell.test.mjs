// The account pages (account/*.html) sit in the app shell like every other page, keep to their strict content policy,
// and never build markup from anything the server sends. Run from the repo root, as the other page tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadSchema, fieldOf } from '../profile/schema.mjs';
import { fakeDocument, toHtml } from './helpers/fake-dom.mjs';
import { KIM_CALLS, CALL_HTML } from './helpers/kim-calls.mjs';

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
const EXPECTED_PAGES = ['admin.html', 'index.html', 'legal.html', 'profile.html', 'reset.html', 'signup.html'];

test('every account page is in the app shell: the identical top bar and tab bar from tools/shell.html, with the site\'s addresses one folder up', () => {
  const snippet = read('tools/shell.html');
  // while calls with Kim are paused (KIM_CALLS) the build writes hidden on the Kim tab
  const top = up(part(snippet, 'top')), tabs = up(part(snippet, 'tabs')).replace(' data-kim-call>', KIM_CALLS ? ' data-kim-call>' : ' data-kim-call hidden>');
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
  assert.match(html, /<p class="msg" id="notice" role="status"><\/p>/);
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

// ---------- the upload control ----------
const Upload = createRequire(import.meta.url)('../../account/upload.js');

test('upload: the quick look before sending is about size and type only, and never stands in for the server', () => {
  const file = (name, size) => ({ name, size });
  assert.equal(Upload.hint(file('cv.pdf', 2000), 'cv'), null);
  assert.equal(Upload.hint(file('My CV.DOCX', 2000), 'cv'), null);
  assert.match(Upload.hint(file('cv.pages', 2000), 'cv'), /PDF or a Word/);
  assert.match(Upload.hint(file('profile.docx', 2000), 'linkedin'), /Save to PDF/);
  assert.match(Upload.hint(file('cv.pdf', Upload.MAX_BYTES + 1), 'cv'), /bigger than 5 MB/);
  assert.match(Upload.hint(file('cv.pdf', 0), 'cv'), /empty/);
  assert.match(Upload.hint(null, 'cv'), /Choose a file/);
  const js = read('account/upload.js');
  assert.match(js, /raw\('\/api\/files\?kind=' \+ encodeURIComponent\(kind\), \{ method: 'POST', headers: \{ 'content-type': type, accept: 'application\/json' \}, body: file \}\)/, 'the file\'s own bytes are the body');
  assert.ok(!/FormData/.test(js));
});

test('upload: every answer the server can give has plain words, and the server\'s own message is shown when it sent one', () => {
  const said = (status, body) => Upload.outcome({ status, body });
  assert.deepEqual(said(201, { fileId: 'f', saved: 3 }), { kind: 'ok', saved: true, text: 'Your file is saved. We added 3 things to your profile from it. Have a look and fix anything that is not right.' });
  assert.match(said(201, { fileId: 'f', saved: 1 }).text, /added 1 thing to/);
  assert.match(said(201, { fileId: 'f', saved: 0 }).text, /did not find anything new/);
  assert.deepEqual(said(201, { fileId: 'f', saved: 0, unreadable: true, message: "We couldn't read this file. You can still add your work history by hand." }), { kind: 'info', saved: true, text: "We couldn't read this file. You can still add your work history by hand." });
  assert.deepEqual(said(201, { fileId: 'f', saved: 0, extracted: false, reason: 'daily_limit', message: 'Your file is saved. We have read as many files as we can for you today.' }), { kind: 'info', saved: true, text: 'Your file is saved. We have read as many files as we can for you today.' });
  const noWords = said(201, { fileId: 'f', saved: 0, extracted: false, reason: 'not_configured' });
  assert.ok(noWords.saved && /saved, but we could not read it into your profile/.test(noWords.text) && !/not_configured/.test(noWords.text), 'a reason with no message still gets a sentence, never the code');
  assert.match(said(201, { fileId: 'f', saved: null, pending: true }).text, /still reading it/);
  for (const [status, error, message] of [[409, 'already_processing', 'We are still reading the file you sent a moment ago.'], [413, 'too_large', 'That file is too big. The limit is 5 MB.'], [415, 'bad_file', 'Upload a PDF or a Word (.docx) file.'], [429, 'rate_limited', 'Too many requests. Wait a few minutes.'], [503, 'busy', 'The server is busy reading other files. Try again in a moment.']]) {
    assert.deepEqual(said(status, { error, message }), { kind: 'warn', saved: false, text: message }, String(status));
    const own = said(status, { error });
    assert.ok(own.text.length > 20 && !own.text.includes(error), `${status}: a sentence of the page's own, never the code`);
  }
  assert.match(said(0, {}).text, /Could not reach the server/);
});

// ---------- Your profile ----------
test('Your profile: built from GET /api/profile, changed through the routes the server has, and it never shows a support note', () => {
  const html = read('account/profile.html'), js = read('account/profile.page.js');
  for (const call of ["A.api('/api/profile')", "A.api('/api/profile/field', { method: 'PUT', body: body })", "A.api('/api/profile/record', { body: { type: type, data: data } })",
    "A.api('/api/profile/record/' + encodeURIComponent(record.id), { method: 'PUT', body: { data: data } })", "A.api('/api/profile/record/' + encodeURIComponent(rec.id), { method: 'DELETE' })",
    "A.api('/api/consents', { method: 'PUT', body: { kind: c.kind, value: v } })", "A.api('/api/profile/delete-parts-data', { body: {} })",
    "A.api('/api/files/' + encodeURIComponent(fileToRemove.id), { method: 'DELETE', body: { removeValues: also } })", "A.raw('/api/export', { method: 'POST'",
    "A.api('/api/account/delete', { body: body })", "A.api('/api/auth/linkedin/disconnect', { body: {} })", "href: '/api/auth/linkedin/connect'", "href: '/api/files/' + encodeURIComponent(f.id), download: true"]) {
    assert.ok(js.includes(call), call);
  }
  assert.match(js, /var body = \{ name: def\.name, value: value \};/, 'clearing sends value: null');
  assert.match(js, /save\(null, null, clear\)/);
  assert.match(js, /if \(r\.body\.offerDelete\) \{[^}]*\$\('partsDlg'\)\.showModal\(\)/, 'turning that part off offers to remove what is saved');
  // the support notes are never asked for, named or drawn (the server does not send them to this page either)
  assert.ok(!/support_flags|out_of_scope|supportNotes/.test(js + html));
  // where a value came from, in plain words
  for (const words of ['You told us at sign-up', 'You wrote or changed this', 'Read from your CV or LinkedIn PDF', "From Kim's summary of your call"]) assert.ok(js.includes(words), words);
  // messages after coming back from LinkedIn
  for (const key of ['linkedin=connected', 'error=linkedin_email', 'error=linkedin_in_use', 'error=linkedin_owner', 'error=linkedin', 'error=rate_limited']) assert.ok(js.includes(`'${key}': [`), key);
  assert.match(js, /var hash = A\.takeHash\(window\);/);
  // deleting: the word, and the password unless the account has none (made with LinkedIn); then the sign-in page
  assert.match(js, /\$\('delPassRow'\)\.hidden = !\(ME && ME\.signIn && ME\.signIn\.password\);/);
  assert.match(js, /var body = \{ confirm: 'DELETE' \};/);
  assert.match(js, /var go = function \(\) \{ location\.assign\('index\.html'\); \};/);
  // the owner's page is linked only for the owner
  assert.match(html, /<a class="[^"]*" id="adminLink" href="admin\.html" hidden>/);
  assert.match(js, /\$\('adminLink'\)\.hidden = ME\.user\.owner !== true;/);
  // save states are announced, problems are alerts tied to their control, dialogs are real dialogs
  assert.match(html, /<p class="state" id="saveState" role="status" aria-live="polite"><\/p>/);
  assert.match(js, /target\.setAttribute\('aria-invalid', 'true'\); target\.setAttribute\('aria-describedby', box\.id\)/);
  assert.equal((html.match(/<dialog class="acct-dlg" id="[a-zA-Z]+" aria-labelledby="[a-zA-Z]+">/g) ?? []).length, 3);
  assert.ok(html.includes("LinkedIn doesn't let apps read your work history. Paste your profile link, or upload LinkedIn's Save to PDF of your profile."));
  // reasons are words, never codes
  assert.match(js, /if \(reason\.indexOf\('denied:'\) === 0\) return NO_IDS;/);
});

test('Your profile is linked from the More tab (only where the server has accounts on) and from the call page\'s top bar', () => {
  const more = read('more.html');
  assert.match(more, /<li id="profileRow" hidden><a class="app-row" id="profileLink" href="account\/profile\.html">/);
  assert.match(more, /h\.accounts!==true\)return;[\s\S]*getElementById\('profileRow'\)\.hidden=false/);
  // (quest.html: the call page as built with calls with Kim on, whichever way KIM_CALLS in tools/build-site.mjs is)
  for (const [f, h] of [['artifact/c-quest.html', read('artifact/c-quest.html')], ['quest.html', CALL_HTML]]) assert.match(h, /EluvoApp\.action\('Your profile',/, f);
});

test('sign-up offers the CV upload as an optional step once the account is made', () => {
  const html = read('account/signup.html'), js = read('account/signup.page.js');
  assert.match(html, /<section class="stack" id="step2" aria-labelledby="step2H" hidden>/);
  assert.match(html, /Add your CV <span class="opt">\(optional\)<\/span>/);
  assert.match(html, /<a class="[^"]*" id="step2Go" href="\.\.\/index\.html">Skip for now<\/a>/, 'with no script, to the map (the script sends them on to where they were going)');
  assert.match(js, /stepTwo\(r\.body && r\.body\.user\);/);
  assert.match(js, /AccountUpload\.box\(document, Account, \{ kind: 'cv'/);
  assert.match(js, /\$\('step2Go'\)\.href = next;/, 'the way on keeps where the person was going');
});

// ---------- the reset page ----------
test('the reset page takes the token out of the address bar at once, sends it once, and loads nothing from any other site', () => {
  const html = read('account/reset.html'), js = read('account/reset.page.js');
  assert.match(js, /var token = Account\.takeHash\(window\)\.raw;/, 'read from # and removed with history.replaceState (takeHash)');
  assert.match(read('account/account.js'), /win\.history\.replaceState\(null, '', win\.location\.pathname \+ win\.location\.search\)/);
  assert.match(js, /Account\.api\('\/api\/auth\/reset', \{ body: \{ token: token, password: password \} \}\)/);
  assert.ok(!/Storage|cookie|console\./.test(js), 'the token is never stored or logged');
  // no third-party resource of any kind: no font service, no address with a scheme, the device's own fonts
  assert.ok(!/https?:|\/\/[a-z]/i.test(html.replace(/<!--[\s\S]*?-->/g, '').replace(/xmlns="[^"]*"/g, '')), 'no address of another site in the page');
  assert.match(html, /<body class="app sysfont" /);
  assert.match(read('account/account.css'), /body\.sysfont\{--app-display:system-ui,[^}]*--app-text:system-ui,/);
  assert.match(html, /<input type="password" id="password" name="password" autocomplete="new-password" aria-describedby="password-hint problem" required>/);
  assert.match(html, /<label for="password">New password<\/label>/);
  assert.match(js, /b\.error === 'bad_token'/);
});

// ---------- the owner's page ----------
test('the owner\'s page: every list is asked for by page and limit (100 at most), a reset link is shown once and never kept, and codes are given words', () => {
  const html = read('account/admin.html'), js = read('account/admin.page.js');
  const sizes = /var PEOPLE = (\d+), ROWS = (\d+), TURNS = (\d+), LOG = (\d+);/.exec(js);
  assert.ok(sizes && sizes.slice(1).every((n) => Number(n) >= 1 && Number(n) <= 100), 'page sizes are 100 at most');
  // each list route is only ever called with q(page, limit)
  for (const list of ["'/api/admin/users' + q(page, PEOPLE)", "'/records' + q(page, ROWS)", "'/sessions' + q(page, ROWS)", "'/turns' + q(page, TURNS)", "'/api/admin/access-log' + q(page, LOG)"]) assert.ok(js.includes(list), list);
  assert.match(js, /var q = function \(page, limit\) \{ return '\?page=' \+ page \+ '&limit=' \+ limit; \};/);
  for (const call of ["'/resummarize', { body: {} }", "'/status', { method: 'PUT', body: { status: pick.value } }", "'/reset-link', { body: {} }", "href: '/api/admin/files/' + encodeURIComponent(file.id) + '/text', download: true, text: 'Read text of upload'"]) assert.ok(js.includes(call), call);
  // the reset link lives in one read-only box, with a Copy button; it is cleared when the person view is left
  assert.match(html, /<input type="text" id="resetUrl" readonly aria-describedby="resetNote"><button class="mini" type="button" id="resetCopy">Copy<\/button>/);
  assert.match(js, /\$\('toPeople'\)\.addEventListener\('click', function \(\) \{ \$\('resetUrl'\)\.value = '';/);
  assert.match(js, /navigator\.clipboard\.writeText\(\$\('resetUrl'\)\.value\)/);
  assert.equal((js.match(/r\.body\.url/g) ?? []).length, 1, 'the link goes to that box and nowhere else');
  // shown only to the owner (the server refuses everyone else on every route as well)
  assert.match(js, /r\.body\.user\.owner !== true\) \{[^}]*\$\('gate'\)\.hidden = false;/);
  assert.match(html, /<div class="stack" id="body" hidden>/);
  // short codes never stand alone: each has words, and one with none is "Another reason (code)"
  for (const map of ['ENDED', 'SUMMARY', 'ERRORS', 'ACTIONS']) assert.match(js, new RegExp(`worded\\(${map}, `), map);
  for (const action of ['list_users', 'view_profile', 'view_sessions', 'view_records', 'view_transcript', 'rerun_summary', 'update_flag', 'make_reset_link', 'view_file_text']) assert.match(js, new RegExp(`\\b${action}: ['"]`), action);
});

// ---------- M4: what a screen reader and a keyboard get ----------
test('M4: a message box (role status or alert) stays in the page and only its words change: never hidden, never display:none', () => {
  // in the pages
  for (const f of PAGES) {
    const h = read(`account/${f}`);
    const regions = [...h.matchAll(/<[a-z]+\b[^>]*\brole="(?:status|alert)"[^>]*>/g)].map((m) => m[0]);
    assert.ok(regions.length > 0 || f === 'legal.html', `${f}: has its message boxes`);
    for (const tag of regions) assert.ok(!/\shidden\b/.test(tag), `${f}: ${tag}`);
  }
  // made by the scripts
  for (const f of SCRIPTS) {
    const js = read(`account/${f}`);
    for (const m of js.matchAll(/\{[^{}]*role: '(?:alert|status)'[^{}]*\}/g)) assert.ok(!/hidden/.test(m[0]), `${f}: ${m[0]}`);
    assert.doesNotMatch(js, /(Problem|problem|notice|state)'?\)?\.hidden = /, `${f}: a message box is emptied, not hidden`);
  }
  assert.match(read('account/profile.page.js'), /function editorProblem\(box, c, text\) \{\s*box\.textContent = text;\n/, 'an editor\'s own alert too');
  // Account.say: the words and the kind change, the box stays
  const box = fakeDocument().createElement('p');
  box.setAttribute('role', 'alert');
  Account.say(box, 'warn', 'That did not work.');
  assert.deepEqual([box.textContent, box.className, box.hidden], ['That did not work.', 'msg msg-warn', false]);
  Account.say(box, '', '');
  assert.deepEqual([box.textContent, box.className, box.hidden], ['', 'msg', false]);
  // an empty one takes no room, and is still there for a screen reader to hear it change
  const empty = /\.msg:empty\{([^}]*)\}/.exec(read('account/account.css'))[1];
  assert.doesNotMatch(empty, /display:none|visibility:hidden/);
  assert.match(empty, /position:absolute;width:1px;height:1px;[^}]*overflow:hidden;clip:rect\(0 0 0 0\)/);
});

test('M4: an armed Clear button says so in its name, and focus goes back to the control that was used', () => {
  const profile = read('account/profile.page.js'), admin = read('account/admin.page.js');
  // Clear: its accessible name is its aria-label, so that changes with the words on it
  assert.match(profile, /clear\.setAttribute\('data-armed', '1'\); clear\.textContent = 'Tap again to clear'; clear\.setAttribute\('aria-label', 'Tap again to clear: ' \+ labelOf\(def\)\); return;/);
  // "Remove it" (what is saved from the parts work): the page is drawn again, then focus is put back on the choice that asked
  assert.match(profile, /if \(r\.body\.offerDelete\) \{ partsFrom = radio\.id; /);
  assert.match(profile, /load\(\)\.then\(function \(\) \{\s*A\.say\(\$\('notice'\), 'ok', [^;]*;\s*var back = partsFrom && document\.getElementById\(partsFrom\);\s*if \(back\) back\.focus\(\); else \$\('notice'\)\.focus\(\);/);
  // "Back to people": to the row that was opened (its Open button), or to the button that opened the log
  assert.match(admin, /open\.addEventListener\('click', function \(\) \{ openedFrom = open; loadPerson\(u\.id\); \}\);/);
  assert.match(admin, /function backToPeople\(from\) \{\s*show\('people', 'peopleH'\);\s*if \(from && document\.contains\(from\)\) from\.focus\(\);\s*\}/);
  assert.match(admin, /\$\('toPeople'\)\.addEventListener\('click', function \(\) \{ \$\('resetUrl'\)\.value = ''; backToPeople\(openedFrom\); \}\);/);
  assert.match(admin, /\$\('logBack'\)\.addEventListener\('click', function \(\) \{ backToPeople\(\$\('toLog'\)\); \}\);/);
});

// ---------- M5: every account page uses the device's own fonts ----------
test('M5: no account page loads a font or anything else from another site: the system font stack on all of them', () => {
  for (const f of PAGES) {
    const h = read(`account/${f}`);
    assert.match(h, /<body class="app sysfont" /, f);
    assert.ok(!/fonts\.googleapis|fonts\.gstatic|<link[^>]+href="https?:/.test(h), `${f}: no font service`);
    assert.deepEqual([...h.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]), ['../app.css', 'account.css'], f);
  }
  assert.match(read('account/account.css'), /body\.sysfont\{--app-display:system-ui,[^}]*--app-text:system-ui,/);
  assert.ok(fs.readdirSync('account').every((f) => !/\.(woff2?|ttf|otf)$/.test(f)), 'and no font file of our own either');
});
