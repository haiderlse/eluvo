// The script of the sign-up page (account/signup.html). It is a file of its own, not written in the page, so the
// account pages can be served with a content policy that runs no script but this site's own files.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('signupForm');
  var fields = [];
  var versions = {};
  var search = location.search;
  var next = Account.nextUrl(search);
  var hasNext = Boolean(new URLSearchParams(search).get('next'));
  $('toSignin').href = 'index.html' + (hasNext ? '?next=' + encodeURIComponent(next) : '');
  var startPath = '/api/auth/linkedin/start?next=' + encodeURIComponent(next);
  $('liBtn').href = startPath;

  // A sign-up that began with LinkedIn comes here as #li=<id>. The id is read, taken out of the address bar at once,
  // and kept only in this variable: never stored, never logged.
  var liPending = Account.takeHash(window).li || '';
  var viaLinkedIn = null; // { email } once the server has said whose sign-up is waiting

  function picked(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }
  function pickedAll(name) {
    return Array.prototype.map.call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (el) { return el.value; });
  }
  function ticked(id) {
    var el = $(id);
    return Boolean(el && el.checked);
  }
  function value(id) {
    var el = $(id);
    return el ? el.value : '';
  }
  function read() {
    var data = {
      first_name: value('f-first_name').trim(), age_band: picked('age_band'),
      start_option: picked('start_option'), situation: picked('situation'), experience_level: picked('experience_level'), world: picked('world'),
      pace_preference: picked('pace_preference'), accessibility_prefs: pickedAll('accessibility_prefs'), referral_source: picked('referral_source'),
      consents: { terms: ticked('f-consent_terms'), privacy: ticked('f-consent_privacy'), ai: ticked('f-consent_ai'), parts_work: picked('consent_parts_work') },
      versions: versions
    };
    if (viaLinkedIn) data.linkedinPending = liPending; // the email is the one LinkedIn gave: nothing typed here can change it
    else { data.email = value('f-email').trim(); data.password = value('f-password'); }
    if (data.age_band === '17 and under') data.guardian = { name: value('f-guardian_name').trim(), agreed: ticked('f-guardian_consent') };
    if ($('f-setup_token')) data.setup_token = value('f-setup_token').trim();
    return data;
  }
  // Where a field's problem points: its own box, or the first answer of its group and the group itself.
  function targetOf(field) {
    if (field === 'guardian_consent') return { input: $('f-guardian_name') };
    if (field === 'accessCode') return { input: $('accessCode') };
    if ($('f-' + field)) return { input: $('f-' + field) };
    var first = form.querySelector('input[name="' + field + '"]');
    return first ? { input: first, group: $('g-' + field) || undefined } : null;
  }
  var show = function (problems) { Account.showProblems(document, $('errors'), problems, targetOf); };
  function showGuardian() {
    var box = $('guardian');
    if (box) box.hidden = picked('age_band') !== '17 and under';
  }
  // The LinkedIn sign-up is no longer waiting (15 minutes have gone, or it was used): say so, and offer to begin again.
  function expired() {
    viaLinkedIn = null;
    var box = $('notice');
    Account.say(box, 'warn', 'That LinkedIn sign-up is no longer waiting: it only waits 15 minutes. You can start again, or make an account with an email and password below.');
    box.appendChild(document.createElement('br'));
    box.appendChild(Account.el(document, 'a', { 'class': 'app-btn app-btn-line', href: startPath, text: 'Start again with LinkedIn' }));
  }

  function build() {
    var box = $('fields');
    box.textContent = '';
    // Built with DOM methods from the server's own field list: every label and value goes in as text.
    Account.signupForm(document, fields, { setup: new URLSearchParams(search).get('setup') === '1', linkedin: viaLinkedIn }).forEach(function (part) { box.appendChild(part); });
    if (viaLinkedIn && viaLinkedIn.firstName && $('f-first_name')) $('f-first_name').value = viaLinkedIn.firstName;
    $('go').disabled = false;
    showGuardian();
  }

  var waiting = liPending ? Account.api('/api/auth/linkedin/pending?id=' + encodeURIComponent(liPending)) : Promise.resolve(null);
  Promise.all([Account.api('/api/schema/stage1'), Account.api('/api/legal/terms'), Account.api('/api/legal/privacy'), waiting, Account.api('/api/health')]).then(function (r) {
    if (!r[0].ok || !r[1].ok || !r[2].ok) {
      $('loading').textContent = 'Sign-up is not switched on for this site yet.';
      return;
    }
    fields = r[0].body.fields;
    versions = { terms: r[1].body.version, privacy: r[2].body.version };
    if (r[3] && r[3].ok && typeof r[3].body.email === 'string') {
      viaLinkedIn = { email: r[3].body.email, firstName: typeof r[3].body.firstName === 'string' ? r[3].body.firstName : '' };
      Account.say($('notice'), 'ok', 'LinkedIn has confirmed your email. A few questions, and your account is ready.');
    } else if (r[3]) expired();
    if (!viaLinkedIn && r[4].ok && r[4].body.linkedin === true) $('liBox').hidden = false;
    build();
    form.addEventListener('change', showGuardian);
  });

  // Sign up with LinkedIn: a plain link in this tab, or (when an access code is in play) asked for with the code first.
  $('liBtn').addEventListener('click', function (e) {
    var typing = !$('codeBox').hidden && $('accessCode').value.trim() !== '';
    if (!Account.code() && !typing) return;
    e.preventDefault();
    Account.sendWithCode(document, function () { return Account.api(startPath + '&json=1'); }).then(function (r) {
      var url = r.ok && r.body && typeof r.body.url === 'string' ? r.body.url : '';
      if (/^https?:\/\//.test(url)) { location.assign(url); return; }
      show([Account.codeProblem(r.body || {}) || { field: '', message: Account.problemText(r, 'LinkedIn could not be reached. Try again.') }]);
    });
  });

  // The account is made and signed in. One optional step before the call page: a CV, now or later.
  function stepTwo(user) {
    $('step1').hidden = true;
    $('step2').hidden = false;
    $('step2Go').href = next;
    if (user && user.firstName) $('step2Lead').textContent = 'Welcome, ' + user.firstName + '. Your account is ready.';
    $('uploads').appendChild(AccountUpload.box(document, Account, { kind: 'cv', onDone: function (o) { if (o.saved) $('step2Go').textContent = 'Continue'; } }));
    document.title = "You're in · Eluvo";
    $('step2H').focus();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = read();
    var problems = Account.signupProblems(data, fields, { linkedin: Boolean(viaLinkedIn) });
    show(problems);
    if (problems.length) return;
    $('go').disabled = true;
    Account.sendWithCode(document, function () {
      return Account.api('/api/auth/signup', { body: data });
    }).then(function (r) {
      if (r.ok) {
        stepTwo(r.body && r.body.user);
        return;
      }
      $('go').disabled = false;
      var b = r.body || {};
      var code = Account.codeProblem(b); // need_code: the code box is showing now
      if (code) show([code]);
      else if (b.field === 'linkedinPending') { show([]); expired(); build(); $('notice').focus(); }
      else if (b.error === 'consent_outdated') show([{ field: 'consent_terms', message: 'The terms have changed. Load this page again to read the new ones.' }]);
      else if (b.error === 'email_taken') show([{ field: 'email', message: 'There is already an account for that email. Sign in instead.' }]);
      else show([{ field: b.field || '', message: b.message || 'That did not work. Check your answers and try again.' }]); // a 429 says how long to wait
    });
  });
})();
