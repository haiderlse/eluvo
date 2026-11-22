// The script of the sign-in page (account/index.html). It is a file of its own, not written in the page, so the
// account pages can be served with a content policy that runs no script but this site's own files.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var BAD_LOGIN = "That email or password didn't work. If you've tried several times, wait 15 minutes and try again.";
  var search = location.search;
  if (new URLSearchParams(search).get('next')) $('toSignup').href = 'signup.html?next=' + encodeURIComponent(Account.nextUrl(search));
  var targetOf = function (field) { return $(field) ? { input: $(field) } : null; };
  var show = function (problems) { Account.showProblems(document, $('errors'), problems, targetOf); };

  // Already signed in: go straight on.
  Account.api('/api/me').then(function (r) { if (r.ok) location.replace(Account.nextUrl(search)); });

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
        location.assign(Account.nextUrl(search));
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
