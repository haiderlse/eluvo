// The coach waitlist (coaches.html) and the pilot request (providers.html): sends the form to this site's server
// (server/signups.mjs), which keeps it and tells the owner. Both forms stay hidden until the owner says to show them.
(function () {
  var form = document.querySelector('form[data-kind]');
  if (!form) return;
  var note = document.getElementById('sent');
  var button = form.querySelector('button[type="submit"]');
  var THANKS = { coach: 'Thanks. You’re on the coach waitlist, and we’ll be in touch when setup opens.', pilot: 'Thanks. We’ll reply to set up a short call.' };
  function say(text) { note.textContent = text; note.hidden = false; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { kind: form.getAttribute('data-kind') };
    new FormData(form).forEach(function (v, k) { body[k] = String(v); });
    button.disabled = true;
    say('Sending…');
    fetch((window.ELUVO_API || '') + 'api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.ok) { form.reset(); say(THANKS[body.kind]); return; }
          say(data && data.message ? data.message : 'That didn’t send. Please try again in a minute.');
        });
      })
      .catch(function () { say('That didn’t send. Check your connection and try again.'); })
      .then(function () { button.disabled = false; });
  });
})();
