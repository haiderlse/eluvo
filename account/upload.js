// Sending a CV or a LinkedIn "Save to PDF" to the server (POST /api/files?kind=cv|linkedin, the file's own bytes as
// the body), and saying in plain words what happened. Used by Your profile and by the optional step after sign-up.
// In the browser this is window.AccountUpload; in tests it is loaded with require. The size and type checks here are
// only a quick hint before sending: the server decides.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AccountUpload = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MAX_BYTES = 5 * 1024 * 1024;
  var TYPES = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  var KINDS = {
    cv: { label: 'Upload your CV', hint: 'A PDF or a Word (.docx) file, up to 5 MB.', accept: '.pdf,.docx,' + TYPES.pdf + ',' + TYPES.docx, wrong: 'Choose a PDF or a Word (.docx) file.' },
    linkedin: { label: "Upload LinkedIn's Save to PDF", hint: 'The PDF LinkedIn makes of your profile, up to 5 MB.', accept: '.pdf,' + TYPES.pdf, wrong: "Choose the PDF that LinkedIn's Save to PDF made." }
  };
  var extOf = function (name) { var m = /\.([A-Za-z0-9]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };

  // A quick look before sending: null when it looks fine, or a sentence saying what to change.
  function hint(file, kind) {
    var k = KINDS[kind] || KINDS.cv;
    if (!file) return 'Choose a file first.';
    var ext = extOf(file.name);
    if (ext !== 'pdf' && !(kind !== 'linkedin' && ext === 'docx')) return k.wrong;
    if (file.size > MAX_BYTES) return 'That file is bigger than 5 MB. Try a smaller one.';
    if (file.size === 0) return 'That file is empty. Choose another one.';
    return null;
  }
  // What to say for the server's answer { status, body }: { kind: 'ok' | 'info' | 'warn', text, saved }.
  // The server's own sentence (body.message) is used whenever it sent one. saved: the file was kept.
  function outcome(r) {
    var b = (r && r.body) || {};
    var said = typeof b.message === 'string' && b.message ? b.message : '';
    if (r && r.status === 201) {
      if (b.unreadable) return { kind: 'info', saved: true, text: said || "We couldn't read this file. You can still add your work history by hand." };
      if (b.pending) return { kind: 'info', saved: true, text: 'Your file is saved. We are still reading it, so your profile will fill in a little later. Come back to this page in a minute.' };
      if (b.extracted === false) return { kind: 'info', saved: true, text: said || 'Your file is saved, but we could not read it into your profile this time. You can add your work history by hand, or upload it again later.' };
      var n = typeof b.saved === 'number' ? b.saved : 0;
      return { kind: 'ok', saved: true, text: n > 0 ? 'Your file is saved. We added ' + n + (n === 1 ? ' thing' : ' things') + ' to your profile from it. Have a look and fix anything that is not right.' : 'Your file is saved. We did not find anything new to add to your profile.' };
    }
    var fallback = {
      0: 'Could not reach the server. Check your connection and try again.',
      401: 'You are signed out. Sign in again, then upload your file.',
      409: 'We cannot take that file right now. If you sent one a moment ago, wait for it to finish.',
      413: 'That file is too big. The limit is 5 MB.',
      415: 'We cannot read that kind of file. Upload a PDF or a Word (.docx) file.',
      429: 'That was a lot of uploads. Wait a few minutes, then try again.',
      503: 'Uploads are not available right now. Try again in a little while.'
    };
    return { kind: 'warn', saved: false, text: said || fallback[r ? r.status : 0] || 'That did not work. Try again in a moment.' };
  }
  // Sends the file's bytes. Gives { ok, status, body }; never throws.
  function send(file, kind, raw) {
    var type = TYPES[extOf(file.name)] || file.type || 'application/octet-stream';
    return raw('/api/files?kind=' + encodeURIComponent(kind), { method: 'POST', headers: { 'content-type': type, accept: 'application/json' }, body: file })
      .then(function (res) { return res.json().catch(function () { return {}; }).then(function (body) { return { ok: res.ok, status: res.status, body: body }; }); },
        function () { return { ok: false, status: 0, body: {} }; });
  }

  // The upload control: a labelled file input, a button, and a line that says what is happening (aria-live).
  // options: { kind: 'cv' | 'linkedin', id, onDone(outcome) }. Account is window.Account (el, raw).
  function box(doc, Account, options) {
    var k = KINDS[options.kind] || KINDS.cv;
    var id = options.id || 'up-' + options.kind;
    var input = Account.el(doc, 'input', { type: 'file', id: id, name: id, accept: k.accept, 'aria-describedby': id + '-hint ' + id + '-state' });
    var button = Account.el(doc, 'button', { type: 'button', 'class': 'app-btn app-btn-plum', text: 'Upload' });
    var state = Account.el(doc, 'p', { 'class': 'msg', id: id + '-state', role: 'status', 'aria-live': 'polite', hidden: true });
    var wrap = Account.el(doc, 'div', { 'class': 'drop' }, [
      Account.el(doc, 'label', { 'for': id, 'class': 'lbl', text: k.label }),
      Account.el(doc, 'p', { 'class': 'hint', id: id + '-hint', text: k.hint }),
      input, Account.el(doc, 'div', { 'class': 'rowb' }, [button]), state
    ]);
    button.addEventListener('click', function () {
      var file = input.files && input.files[0];
      var problem = hint(file, options.kind);
      if (problem) { Account.say(state, 'warn', problem); input.focus(); return; }
      button.disabled = true;
      Account.say(state, 'info', 'Sending your file and reading it. This can take a minute…');
      send(file, options.kind, Account.raw).then(function (r) {
        var o = outcome(r);
        button.disabled = false;
        Account.say(state, o.kind, o.text);
        if (o.saved) input.value = '';
        if (options.onDone) options.onDone(o, r);
      });
    });
    return wrap;
  }

  return { hint: hint, outcome: outcome, send: send, box: box, MAX_BYTES: MAX_BYTES };
});
