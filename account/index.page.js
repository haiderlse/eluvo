// The script of the sign-in page (account/index.html). It is a file of its own, not written in the page, so the
// account pages can be served with a content policy that runs no script but this site's own files.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var BAD_LOGIN = "That email or password didn't work. If you've tried several times, wait 15 minutes and try again.";
  // What a LinkedIn sign-in that did not finish says when it sends the person back here (#error=...). Plain words, never the code.
  var CAME_BACK = {
    linkedin: 'Signing in with LinkedIn did not work this time. Try again, or sign in with your email and password.',
    linkedin_has_account: 'An account with this email already exists. Sign in with your password, then connect LinkedIn in Your profile.',
    need_code: 'This preview is by invitation. Enter your access code below, then choose Sign in with LinkedIn again.',
    rate_limited: 'Too many tries. Wait 15 minutes, then try again.'
  };
  var search = location.search;
  var next = Account.nextUrl(search);
  if (new URLSearchParams(search).get('next')) $('toSignup').href = 'signup.html?next=' + encodeURIComponent(next);
  var targetOf = function (field) { return $(field) ? { input: $(field) } : null; };
  var show = function (problems) { Account.showProblems(document, $('errors'), problems, targetOf); };

  var hash = Account.takeHash(window);
  if (hash.error) {
    Account.say($('notice'), 'warn', CAME_BACK[hash.error] || CAME_BACK.linkedin);
    if (hash.error === 'need_code') { $('codeBox').hidden = false; $('accessCode').focus(); }
  }

  // Already signed in: go straight on.
  Account.api('/api/me').then(function (r) { if (r.ok) location.replace(next); });

  // Sign in with LinkedIn: only when the server has it switched on. It is a plain link, opened in this same tab (never
  // a pop-up). When this tab holds an access code, or one is being typed, a link cannot carry it: the page asks the
  // server for LinkedIn's address with the code in the request, then goes there.
  var startPath = '/api/auth/linkedin/start?next=' + encodeURIComponent(next);
  $('liBtn').href = startPath;
  Account.api('/api/health').then(function (r) { if (r.ok && r.body.linkedin === true) $('liBox').hidden = false; });
  $('liBtn').addEventListener('click', function (e) {
    var typing = !$('codeBox').hidden && $('accessCode').value.trim() !== '';
    if (!Account.code() && !typing) return; // no code in play: the link itself is the way
    e.preventDefault();
    Account.sendWithCode(document, function () { return Account.api(startPath + '&json=1'); }).then(function (r) {
      var url = r.ok && r.body && typeof r.body.url === 'string' ? r.body.url : '';
      if (/^https?:\/\//.test(url)) { location.assign(url); return; }
      var code = Account.codeProblem(r.body || {});
      show([code || { field: '', message: Account.problemText(r, CAME_BACK.linkedin) }]);
    });
  });

  $('signinForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('email').value.trim();
    var password = $('password').value;
    var problems = [];
    if (!email) problems.push({ field: 'email', message: 'Enter your email address.' });
    if (!password) problems.push({ field: 'password', message: 'Enter your password.' });
    show(problems);
    if (problems.length) return;
    $('go').disabled = true;
    Account.sendWithCode(document, function () {
      return Account.api('/api/auth/login', { body: { email: email, password: password } });
    }).then(function (r) {
      if (r.ok) {
        location.assign(next);
        return;
      }
      $('go').disabled = false;
      var b = r.body || {};
      var code = Account.codeProblem(b); // need_code: the code box is showing now
      if (code) show([code]);
      else if (b.error === 'bad_login') show([{ field: 'password', message: b.message || BAD_LOGIN }]);
      else if (r.status === 404 || r.status === 405) show([{ field: '', message: 'Sign-in is not switched on for this site yet.' }]);
      else show([{ field: '', message: b.message || 'That did not work. Try again.' }]); // a 429 says how long to wait
    });
  });
})();
