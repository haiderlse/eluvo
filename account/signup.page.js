// The script of the sign-up page (account/signup.html). It is a file of its own, not written in the page, so the
// account pages can be served with a content policy that runs no script but this site's own files.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('signupForm');
  var fields = [];
  var versions = {};
  var search = location.search;
  $('toSignin').href = 'index.html' + (new URLSearchParams(search).get('next') ? '?next=' + encodeURIComponent(Account.nextUrl(search)) : '');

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
      email: value('f-email').trim(), password: value('f-password'), first_name: value('f-first_name').trim(), age_band: picked('age_band'),
      start_option: picked('start_option'), situation: picked('situation'), experience_level: picked('experience_level'), world: picked('world'),
      pace_preference: picked('pace_preference'), accessibility_prefs: pickedAll('accessibility_prefs'), referral_source: picked('referral_source'),
      consents: { terms: ticked('f-consent_terms'), privacy: ticked('f-consent_privacy'), ai: ticked('f-consent_ai'), parts_work: picked('consent_parts_work') },
      versions: versions
    };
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

  Promise.all([Account.api('/api/schema/stage1'), Account.api('/api/legal/terms'), Account.api('/api/legal/privacy')]).then(function (r) {
    if (!r[0].ok || !r[1].ok || !r[2].ok) {
      $('loading').textContent = 'Sign-up is not switched on for this site yet.';
      return;
    }
    fields = r[0].body.fields;
    versions = { terms: r[1].body.version, privacy: r[2].body.version };
    // Built from the server's own field list; every label and value is escaped by signupFormHtml.
    $('fields').innerHTML = Account.signupFormHtml(fields, { setup: new URLSearchParams(search).get('setup') === '1' });
    $('go').disabled = false;
    form.addEventListener('change', showGuardian);
    showGuardian();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = read();
    var problems = Account.signupProblems(data, fields);
    show(problems);
    if (problems.length) return;
    $('go').disabled = true;
    Account.sendWithCode(document, function () {
      return Account.api('/api/auth/signup', { body: data });
    }).then(function (r) {
      if (r.ok) {
        location.assign(Account.nextUrl(search));
        return;
      }
      $('go').disabled = false;
      var b = r.body || {};
      var code = Account.codeProblem(b); // need_code: the code box is showing now
      if (code) show([code]);
      else if (b.error === 'consent_outdated') show([{ field: 'consent_terms', message: 'The terms have changed. Load this page again to read the new ones.' }]);
      else if (b.error === 'email_taken') show([{ field: 'email', message: 'There is already an account for that email. Sign in instead.' }]);
      else show([{ field: b.field || '', message: b.message || 'That did not work. Check your answers and try again.' }]); // a 429 says how long to wait
    });
  });
})();
