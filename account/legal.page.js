// The script of the terms and privacy page (account/legal.html). It is a file of its own, not written in the page, so the
// account pages can be served with a content policy that runs no script but this site's own files.
(function () {
  'use strict';
  ['terms', 'privacy'].forEach(function (kind) {
    Account.api('/api/legal/' + kind).then(function (r) {
      var box = document.getElementById(kind + 'Text');
      if (!r.ok) {
        box.textContent = 'This text could not be loaded. Try again in a moment.';
        return;
      }
      box.textContent = r.body.text;
      document.getElementById(kind + 'Version').textContent = '(' + r.body.version + ')';
      if (location.hash === '#' + kind) document.getElementById(kind).scrollIntoView();
    });
  });
})();
