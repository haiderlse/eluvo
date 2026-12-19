// The script of the reset page (account/reset.html): a one-time link from the person who runs the site sets a new
// password. The link's code comes after # (so it never reaches a server log). It is read, taken out of the address bar
// at once, kept only in this variable, and sent once to /api/auth/reset. Never stored, never logged.
// This page loads nothing from any other site.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var token = Account.takeHash(window).raw;
  var problem = function (text) {
    Account.say($('problem'), 'warn', text);
    if (text) { $('password').setAttribute('aria-invalid', 'true'); $('password').focus(); } else $('password').removeAttribute('aria-invalid');
  };
  function over(text) { // the link cannot be used: say so, and take the form away
    $('resetForm').hidden = true;
    Account.say($('notice'), 'warn', text);
    $('notice').focus();
  }
  if (!token || token.length > 128) over('This reset link is not complete. Ask the person who runs this site for a new one.');

  $('show').addEventListener('change', function () { $('password').type = $('show').checked ? 'text' : 'password'; });
  $('resetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var password = $('password').value;
    if (Array.from(password).length < 10) { problem('Choose a password of at least 10 characters.'); return; }
    problem('');
    $('go').disabled = true;
    Account.api('/api/auth/reset', { body: { token: token, password: password } }).then(function (r) {
      if (r.ok) { token = ''; location.replace(Account.nextUrl('')); return; }   // the call page, or the map while calls with Kim are paused
      $('go').disabled = false;
      var b = r.body || {};
      if (b.error === 'bad_token') { token = ''; over(b.message || 'That reset link is not valid any more. Ask for a new one.'); return; }
      problem(Account.problemText(r, 'That did not work. Try again in a moment.'));
    });
  });
})();
