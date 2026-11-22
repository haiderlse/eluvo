// The script of the owner's page (account/admin.html): the people, one person's profile, records and sessions, a
// transcript, and the access log. The server lets only the owner in, whatever this page shows, and writes down every
// look. Every list is asked for a page at a time (page and limit, never more than 100). Every value from the server
// goes onto the page as text. A reset link is shown once, here only: it is never stored and never logged.
(function () {
  'use strict';
  var A = Account;
  var $ = function (id) { return document.getElementById(id); };
  var E = function (tag, attrs, kids) { return A.el(document, tag, attrs, kids); };
  var PEOPLE = 25, ROWS = 25, TURNS = 50, LOG = 50; // page sizes: all well under the server's 100
  var person = null; // the person being looked at: GET /api/admin/users/:id

  // ---------- plain words for what the server keeps as short codes ----------
  var ENDED = { ended: 'The person ended it', dropped: 'The connection dropped', heartbeat: 'The connection went quiet', cap: 'It reached the time limit for a call', mode_switch: 'They switched between C-Quest and free chat',
    signed_out: 'They signed out', server_restart: 'The server restarted', idle: 'Nothing was typed for 30 minutes', page_closed: 'The page was closed', imported: 'Brought in from their browser', consent_withdrawn: 'They turned AI replies off',
    account_deleted: 'The account was deleted', error: 'Saving stopped after a problem', story_reset: 'They started the story over', refused: 'The call was refused' };
  var SUMMARY = { pending: 'Waiting for its summary', done: 'Summary done', failed: 'Summary failed' };
  var ERRORS = { bad_output: "The model's answer could not be read", refused: 'The model declined to answer', not_configured: 'No model is set up for this person (they need the API key)', timeout: 'The model took too long', busy: 'The server was busy' };
  var ACTIONS = { list_users: 'Looked at the list of people', view_profile: "Opened a person's profile", view_sessions: "Looked at a person's sessions", view_records: "Looked at a person's records", view_transcript: 'Read a transcript',
    rerun_summary: 'Ran a summary again', update_flag: 'Changed a support note', make_reset_link: 'Made a reset link', view_file_text: "Read the words of a person's file" };
  var SOURCES = { form: 'sign-up', person: 'the person', session: "Kim's summary", upload: 'an uploaded file', system: 'the system' };
  var MODES = { quest: 'C-Quest', free: 'Free chat' }, CHANNELS = { live: 'video call', text: 'typed chat', 'import': 'brought in' };
  var worded = function (map, code, other) { return code ? (map[code] || other + ' (' + code + ')') : ''; };
  var when = function (iso) {
    var t = Date.parse(iso);
    if (!iso || isNaN(t)) return 'never';
    try { return new Date(t).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return String(iso); }
  };
  var short = function (id) { return id ? String(id).slice(0, 8) : ''; };
  function words(value) {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map(words).join(', ');
    if (typeof value === 'object') return Object.keys(value).map(function (k) { return k + ': ' + words(value[k]); }).join('; ');
    return String(value);
  }
  var q = function (page, limit) { return '?page=' + page + '&limit=' + limit; }; // every list says which page and how many

  // ---------- the page's parts ----------
  var VIEWS = ['people', 'person', 'turns', 'log'];
  function show(view, heading) {
    VIEWS.forEach(function (v) { $(v).hidden = v !== view; });
    say('', '');
    var h = $(heading);
    if (h) h.focus();
    $('main').scrollTop = 0;
  }
  function say(kind, text) { A.say($('notice'), kind, text); if (text) $('notice').focus(); }
  function status(text) { $('saveState').textContent = text || ''; }
  function failed(r, what) {
    if (r.status === 401) { location.assign('index.html?next=/account/admin.html'); return; }
    say('warn', A.problemText(r, what + ' could not be loaded. Try again in a moment.'));
  }
  // Earlier / Later buttons under a list: go(page) loads that page.
  function pager(box, data, go) {
    box.textContent = '';
    var pages = Math.max(1, Math.ceil((Number(data.total) || 0) / data.limit));
    var prev = E('button', { type: 'button', 'class': 'mini', text: 'Earlier page' });
    var next = E('button', { type: 'button', 'class': 'mini', text: 'Next page' });
    prev.disabled = data.page <= 1; next.disabled = data.page >= pages;
    prev.addEventListener('click', function () { go(data.page - 1); });
    next.addEventListener('click', function () { go(data.page + 1); });
    box.appendChild(prev);
    box.appendChild(E('span', { text: 'Page ' + data.page + ' of ' + pages + ' (' + data.total + ' in all)' }));
    box.appendChild(next);
  }
  var pair = function (dl, k, v) { if (v !== '' && v !== null && v !== undefined) { dl.appendChild(E('dt', { text: k })); dl.appendChild(E('dd', { text: String(v) })); } };

  // ---------- people ----------
  var openedFrom = null; // the Open button of the row a person was opened from
  // Back to the list: the heading first (show), then the control the owner left it by, when it is still there.
  function backToPeople(from) {
    show('people', 'peopleH');
    if (from && document.contains(from)) from.focus();
  }
  function loadPeople(page) {
    status('Loading…');
    return A.api('/api/admin/users' + q(page, PEOPLE)).then(function (r) {
      status('');
      if (!r.ok) { failed(r, 'The list of people'); return; }
      var list = $('peopleList');
      list.textContent = '';
      if (!r.body.users.length) list.appendChild(E('p', { 'class': 'hint', text: 'Nobody on this page.' }));
      r.body.users.forEach(function (u) {
        var open = E('button', { type: 'button', 'class': 'mini', text: 'Open', 'aria-label': 'Open ' + (u.firstName || 'this person') });
        open.addEventListener('click', function () { openedFrom = open; loadPerson(u.id); });
        var top = E('div', { 'class': 'rowb' }, [E('span', { 'class': 'v grow', text: u.firstName || '(no name yet)' }), u.openFlags > 0 ? E('span', { 'class': 'badge warn', text: u.openFlags + (u.openFlags === 1 ? ' open support note' : ' open support notes') }) : null]);
        list.appendChild(E('div', { 'class': 'rec' }, [top, E('span', { 'class': 'src', text: [u.ageBand, 'stage ' + u.stage, 'last here ' + when(u.lastActiveAt)].filter(Boolean).join(' · ') }), E('div', { 'class': 'rowb' }, [open])]));
      });
      pager($('peoplePager'), r.body, loadPeople);
    });
  }

  // ---------- one person ----------
  function drawRecords(data) {
    var box = $('pRecords');
    box.textContent = '';
    if (!data.items.length) box.appendChild(E('p', { 'class': 'hint', text: 'No records.' }));
    data.items.forEach(function (rec) {
      var dl = E('dl');
      Object.keys(rec.data || {}).forEach(function (k) { pair(dl, k.replace(/_/g, ' '), words(rec.data[k])); });
      var card = E('div', { 'class': 'rec' }, [E('span', { 'class': 'badge' + (rec.type === 'support_flags' ? ' warn' : ''), text: rec.type === 'support_flags' ? 'support note' : rec.type.replace(/_/g, ' ') }), dl,
        E('span', { 'class': 'src', text: 'From ' + (SOURCES[rec.source] || 'somewhere else') + ' · ' + when(rec.updatedAt) })]);
      if (rec.type === 'support_flags') { // the one thing the owner changes: where a support note is up to
        var id = 'flag-' + rec.id;
        var pick = E('select', { id: id }, ['open', 'contacted', 'closed'].map(function (s) { return E('option', { value: s, text: s.charAt(0).toUpperCase() + s.slice(1) }); }));
        pick.value = rec.data.status || 'open';
        pick.addEventListener('change', function () {
          status('Saving…');
          A.api('/api/admin/records/' + encodeURIComponent(rec.id) + '/status', { method: 'PUT', body: { status: pick.value } }).then(function (r) {
            if (!r.ok) { status(''); pick.value = rec.data.status || 'open'; say('warn', A.problemText(r, 'That could not be saved.')); return; }
            rec.data = r.body.record.data; status('Saved.');
          });
        });
        card.appendChild(E('div', { 'class': 'row' }, [E('label', { 'for': id, text: 'Where this note is up to' }), pick]));
      }
      box.appendChild(card);
    });
    pager($('pRecordsPager'), data, function (page) {
      A.api('/api/admin/users/' + encodeURIComponent(person.user.id) + '/records' + q(page, ROWS)).then(function (r) { if (r.ok) drawRecords(r.body); else failed(r, 'The records'); });
    });
  }
  function drawSessions(data) {
    var box = $('pSessions');
    box.textContent = '';
    if (!data.items.length) box.appendChild(E('p', { 'class': 'hint', text: 'No sessions yet.' }));
    data.items.forEach(function (s) {
      var dl = E('dl');
      pair(dl, 'Started', when(s.startedAt));
      pair(dl, 'Ended', s.endedAt ? when(s.endedAt) + '. ' + worded(ENDED, s.endReason, 'Another reason') : 'Still open');
      pair(dl, 'Summary', worded(SUMMARY, s.summaryStatus, 'Unknown') + (s.attempts ? ', after ' + s.attempts + (s.attempts === 1 ? ' try' : ' tries') : ''));
      if (s.lastError) pair(dl, 'Last problem', worded(ERRORS, s.lastError, 'A problem'));
      var read = E('button', { type: 'button', 'class': 'mini', text: 'Read transcript' });
      var again = E('button', { type: 'button', 'class': 'mini', text: 'Run summary again' });
      again.disabled = !s.endedAt;
      read.addEventListener('click', function () { loadTurns(s.id, 1); });
      again.addEventListener('click', function () {
        again.disabled = true; status('Asking for the summary again…');
        A.api('/api/admin/sessions/' + encodeURIComponent(s.id) + '/resummarize', { body: {} }).then(function (r) {
          again.disabled = false;
          if (!r.ok) { status(''); say('warn', A.problemText(r, 'The summary could not be run again.')); return; }
          status('The summary is in the line to run again. Open this person again in a minute to see it.');
        });
      });
      box.appendChild(E('div', { 'class': 'rec' }, [E('span', { 'class': 'badge' + (s.summaryStatus === 'failed' ? ' warn' : s.summaryStatus === 'done' ? ' ok' : ''), text: (MODES[s.mode] || 'A session') + ', ' + (CHANNELS[s.channel] || 'another way') }), dl, E('div', { 'class': 'rowb' }, [read, again])]));
    });
    pager($('pSessionsPager'), data, function (page) {
      A.api('/api/admin/users/' + encodeURIComponent(person.user.id) + '/sessions' + q(page, ROWS)).then(function (r) { if (r.ok) drawSessions(r.body); else failed(r, 'The sessions'); });
    });
  }
  function loadPerson(id) {
    status('Loading…');
    return A.api('/api/admin/users/' + encodeURIComponent(id)).then(function (r) {
      status('');
      if (!r.ok) { failed(r, 'That person'); return; }
      person = r.body;
      var u = person.user, f = person.fields || {};
      $('personH').textContent = (f.first_name && f.first_name.value) || 'A person';
      var about = $('pAbout'); about.textContent = '';
      var dl = E('dl');
      pair(dl, 'Email', u.email); pair(dl, 'Role', u.role === 'owner' ? 'Owner' : 'Person'); pair(dl, 'Stage', u.stage); pair(dl, 'Joined', when(u.createdAt)); pair(dl, 'Last here', when(u.lastActiveAt));
      Object.keys(person.consents || {}).forEach(function (k) { var c = person.consents[k]; pair(dl, 'Consent: ' + k.replace(/_/g, ' '), c.value + (c.version ? ' (' + c.version + ')' : '') + ', ' + when(c.at) + (c.detail && c.detail.name ? ', by ' + c.detail.name : '')); });
      about.appendChild(dl);

      var missing = $('pMissing'); missing.textContent = '';
      var stages = Object.keys(person.missingEssential || {});
      if (!stages.length) missing.appendChild(E('p', { 'class': 'hint', text: 'Nothing essential is missing.' }));
      stages.forEach(function (st) { missing.appendChild(E('p', { text: 'Stage ' + st + ': ' + person.missingEssential[st].map(function (n) { return n.replace(/_/g, ' '); }).join(', ') })); });

      var fields = $('pFields'); fields.textContent = '';
      var names = Object.keys(f);
      if (!names.length) fields.appendChild(E('p', { 'class': 'hint', text: 'No values yet.' }));
      names.forEach(function (name) {
        var row = f[name];
        fields.appendChild(E('div', { 'class': 'item' }, [E('span', { 'class': 'k', text: name.replace(/_/g, ' ') }), E('span', { 'class': 'v', text: words(row.value) }),
          E('span', { 'class': 'src', text: 'From ' + (SOURCES[row.source] || 'somewhere else') + (row.sessionId ? ' (session ' + short(row.sessionId) + ')' : '') + ' · ' + when(row.updatedAt) })]));
      });

      var files = $('pFiles'); files.textContent = '';
      if (!person.files.length) files.appendChild(E('p', { 'class': 'hint', text: 'No files.' }));
      person.files.forEach(function (file) {
        // never the file itself: its words as plain text, as a download (and the look is written in the access log)
        var link = E('a', { 'class': 'mini', href: '/api/admin/files/' + encodeURIComponent(file.id) + '/text', download: true, text: 'Read text of upload' });
        files.appendChild(E('div', { 'class': 'rec' }, [E('span', { 'class': 'v', text: (file.kind === 'linkedin' ? 'LinkedIn PDF' : 'CV') + ', ' + Math.max(1, Math.round((Number(file.size) || 0) / 1024)) + ' KB' }), E('span', { 'class': 'src', text: 'Uploaded ' + when(file.createdAt) }), E('div', { 'class': 'rowb' }, [link])]));
      });
      drawRecords(person.records);
      drawSessions(person.sessions);
      $('resetOut').hidden = true; $('resetUrl').value = '';
      show('person', 'personH');
    });
  }
  $('toPeople').addEventListener('click', function () { $('resetUrl').value = ''; backToPeople(openedFrom); });

  // A reset link: shown once, in this box only. It is not kept anywhere on this page after the person view closes.
  $('resetBtn').addEventListener('click', function () {
    if (!person) return;
    $('resetBtn').disabled = true;
    A.api('/api/admin/users/' + encodeURIComponent(person.user.id) + '/reset-link', { body: {} }).then(function (r) {
      $('resetBtn').disabled = false;
      if (!r.ok) { say('warn', A.problemText(r, 'A reset link could not be made.')); return; }
      $('resetUrl').value = r.body.url;
      $('resetNote').textContent = 'This link is shown once. Send it to the person yourself. It works one time, until ' + when(r.body.expiresAt) + ', and it replaces any link made before.';
      $('resetOut').hidden = false;
      $('resetUrl').focus(); $('resetUrl').select();
    });
  });
  $('resetCopy').addEventListener('click', function () {
    var done = function () { status('The reset link is copied.'); };
    var byHand = function () { $('resetUrl').focus(); $('resetUrl').select(); status('Press Ctrl+C or Cmd+C to copy the link.'); };
    try { navigator.clipboard.writeText($('resetUrl').value).then(done, byHand); } catch (e) { byHand(); }
  });

  // ---------- a transcript ----------
  function loadTurns(sessionId, page) {
    status('Loading…');
    return A.api('/api/admin/sessions/' + encodeURIComponent(sessionId) + '/turns' + q(page, TURNS)).then(function (r) {
      status('');
      if (!r.ok) { failed(r, 'The transcript'); return; }
      var s = r.body.session;
      $('turnsAbout').textContent = (MODES[s.mode] || 'A session') + ', ' + (CHANNELS[s.channel] || 'another way') + ', started ' + when(s.startedAt) + '. Your look at this transcript is written in the access log.';
      var list = $('turnsList'); list.textContent = '';
      if (!r.body.turns.length) list.appendChild(E('p', { 'class': 'hint', text: 'Nothing was said on this page of the transcript.' }));
      r.body.turns.forEach(function (t) {
        list.appendChild(E('div', { 'class': 'turn' + (t.role === 'user' ? ' me' : '') }, [E('b', { text: (t.role === 'user' ? 'The person' : 'Kim') + (t.typed ? ' (typed)' : '') }), t.text]));
      });
      pager($('turnsPager'), r.body, function (p) { loadTurns(sessionId, p); });
      show('turns', 'turnsH');
    });
  }
  $('toPerson').addEventListener('click', function () { show('person', 'personH'); });

  // ---------- the access log ----------
  function loadLog(page) {
    status('Loading…');
    return A.api('/api/admin/access-log' + q(page, LOG)).then(function (r) {
      status('');
      if (!r.ok) { failed(r, 'The access log'); return; }
      var list = $('logList'); list.textContent = '';
      if (!r.body.entries.length) list.appendChild(E('p', { 'class': 'hint', text: 'Nothing here yet.' }));
      r.body.entries.forEach(function (e) {
        list.appendChild(E('div', { 'class': 'item' }, [E('span', { 'class': 'v', text: worded(ACTIONS, e.action, 'Something else') }),
          E('span', { 'class': 'src', text: when(e.at) + (e.targetUserId ? ' · person ' + short(e.targetUserId) : '') + (e.sessionId ? ' · session ' + short(e.sessionId) : '') })]));
      });
      pager($('logPager'), r.body, loadLog);
      show('log', 'logH');
    });
  }
  $('toLog').addEventListener('click', function () { loadLog(1); });
  $('logBack').addEventListener('click', function () { backToPeople($('toLog')); });

  // ---------- who is this? ----------
  A.api('/api/me').then(function (r) {
    if (r.status === 401) { location.replace('index.html?next=/account/admin.html'); return; }
    if (!r.ok || !r.body.user || r.body.user.owner !== true) { // the server refuses anyone else on every route as well
      $('gate').hidden = false;
      return;
    }
    $('body').hidden = false;
    loadPeople(1);
  });
})();
