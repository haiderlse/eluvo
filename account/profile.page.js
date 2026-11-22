// The script of Your profile (account/profile.html): everything kept about the signed-in person, where each value came
// from, and the ways to change it, download it and delete it. A file of its own (the page's content policy runs no
// script written in a page). Every value from the server goes onto the page as text or through an attribute setter.
(function () {
  'use strict';
  var A = Account;
  var $ = function (id) { return document.getElementById(id); };
  var E = function (tag, attrs, kids) { return A.el(document, tag, attrs, kids); };
  var P = null; // GET /api/profile
  var ME = null; // GET /api/me
  var LINKEDIN_ON = false;
  var UNDER_18 = '17 and under';
  var seq = 0;

  // ---------- plain words ----------
  var CAME_BACK = {
    'linkedin=connected': ['ok', 'LinkedIn is connected. You can sign in with it from now on.'],
    'error=linkedin_email': ['warn', 'LinkedIn gave a different email from the one on this account, so it was not connected.'],
    'error=linkedin_in_use': ['warn', 'That LinkedIn account is already connected to another account here.'],
    'error=linkedin_owner': ['warn', "The owner's account cannot be connected to LinkedIn."],
    'error=linkedin': ['warn', 'Connecting LinkedIn did not work this time. Try again.'],
    'error=rate_limited': ['warn', 'Too many tries. Wait 15 minutes, then try again.']
  };
  var NO_IDS = "Please leave out personal details like a phone number, an email, an address, a date of birth or an ID number. We don't keep those here.";
  var REASONS = {
    too_long: 'That is too long. Try a shorter answer.', too_many: 'That is too many. Take one out and try again.',
    bad_type: "That answer isn't one we can save. Check it and try again.", not_allowed_value: "That answer can't be saved as it is. Check it and try again.",
    not_editable: "This one can't be changed here.", unknown_field: "This one can't be changed here.", unknown_key: "That answer isn't one we can save.",
    unknown_task: 'That task could not be found. Pick another one.'
  };
  // Why the server said no, as a sentence: its own words when they say more than "check this", else ours for the reason.
  function why(r) {
    var b = (r && r.body) || {};
    var reason = typeof b.reason === 'string' ? b.reason : '';
    if (reason.indexOf('denied:') === 0) return NO_IDS;
    if (REASONS[reason]) return REASONS[reason];
    return A.problemText(r, 'That could not be saved. Check it and try again.');
  }
  // Where a value came from, in plain words.
  function sourceWords(row) {
    if (!row || !row.source) return '';
    var when = /on (.+)$/.exec(row.sourceText || '');
    if (row.source === 'form') return 'You told us at sign-up';
    if (row.source === 'person') return 'You wrote or changed this';
    if (row.source === 'upload') return 'Read from your CV or LinkedIn PDF';
    if (row.source === 'session') return "From Kim's summary of your call" + (when ? ' on ' + when[1] : '');
    return 'Kept by the system';
  }
  var pretty = function (name) { var t = String(name).replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
  var labelOf = function (def) { return def.label && def.label.charAt(0) !== '(' ? def.label : pretty(def.name); };
  function valueWords(def, value) {
    if (value === null || value === undefined || value === '') return '';
    if (Array.isArray(value)) return value.map(function (v) { return v && typeof v === 'object' ? (v.key + ': ' + v.value) : String(v); }).join(', ');
    if (typeof value === 'object') {
      if (def.type === 'file') return (value.name || 'A file') + (value.uploadedAt ? ', uploaded ' + A.day(value.uploadedAt) : '');
      return Object.keys(value).map(function (k) { return k + ': ' + valueWords({}, value[k]); }).join('; ');
    }
    if (def.type === 'datetime') return A.day(value) || String(value);
    return String(value);
  }
  function status(text) { $('saveState').textContent = text || ''; }

  // ---------- one question, as form controls: gives { nodes, read(), first } ----------
  // def: { name, label, type, values, allowOther, maxLength, maxItems, keys }; current: the value now, or null.
  function controls(def, current, idBase) {
    var id = idBase;
    var type = def.type;
    var list = Array.isArray(current) ? current : [];
    if (type === 'choice' || ((type === 'multi' || type === 'list') && def.values)) {
      var many = type !== 'choice';
      var set = E('fieldset', { role: many ? 'group' : 'radiogroup' }, [E('legend', { text: labelOf(def) })]);
      var boxes = (def.values || []).map(function (v, i) {
        var box = E('input', { type: many ? 'checkbox' : 'radio', id: id + '-' + i, name: id, value: v });
        box.checked = many ? list.indexOf(v) !== -1 : current === v;
        set.appendChild(E('div', { 'class': 'pick' }, [box, E('label', { 'for': id + '-' + i, text: v })]));
        return box;
      });
      var other = null;
      if (def.allowOther) {
        var known = def.values || [];
        var mine = many ? list.filter(function (v) { return known.indexOf(v) === -1; }).join(', ') : (typeof current === 'string' && known.indexOf(current) === -1 ? current : '');
        other = E('input', { type: 'text', id: id + '-other', maxlength: def.maxLength || 120 });
        other.value = mine;
        set.appendChild(E('div', { 'class': 'row' }, [E('label', { 'for': id + '-other', text: many ? 'Something else (separate with commas)' : 'Something else' }), other]));
      }
      return { nodes: [set], first: boxes[0] || other, group: set, read: function () {
        var picked = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
        var typed = other ? other.value.split(many ? ',' : '\u0000').map(function (t) { return t.trim(); }).filter(Boolean) : [];
        if (many) return picked.concat(typed);
        return typed.length ? typed[0] : (picked[0] || '');
      } };
    }
    if (type === 'list' || type === 'multi') {
      var n = def.maxItems || 3;
      var wrap = E('fieldset', {}, [E('legend', { text: labelOf(def) + ' (up to ' + n + ')' })]);
      var inputs = [];
      for (var i = 0; i < n; i += 1) {
        var inp = E('input', { type: 'text', id: id + '-' + i, maxlength: def.maxLength || 120 });
        inp.value = typeof list[i] === 'string' ? list[i] : '';
        wrap.appendChild(E('div', { 'class': 'row' }, [E('label', { 'for': id + '-' + i, 'class': 'vh', text: labelOf(def) + ' ' + (i + 1) }), inp]));
        inputs.push(inp);
      }
      return { nodes: [wrap], first: inputs[0], group: wrap, read: function () { return inputs.map(function (x) { return x.value.trim(); }).filter(Boolean); } };
    }
    if (type === 'map') {
      var mapSet = E('fieldset', {}, [E('legend', { text: labelOf(def) })]);
      var now = current && typeof current === 'object' && !Array.isArray(current) ? current : {};
      var rows = (def.keys || []).map(function (key, j) {
        var c;
        if (def.values) {
          c = E('select', { id: id + '-' + j }, [E('option', { value: '', text: 'Not set' })].concat(def.values.map(function (v) { return E('option', { value: v, text: v }); })));
          c.value = typeof now[key] === 'string' ? now[key] : '';
        } else {
          c = E('input', { type: 'text', id: id + '-' + j, maxlength: 120 });
          c.value = now[key] === undefined || now[key] === null ? '' : String(now[key]);
        }
        mapSet.appendChild(E('div', { 'class': 'row' }, [E('label', { 'for': id + '-' + j, text: key }), c]));
        return [key, c];
      });
      return { nodes: [mapSet], first: rows[0] && rows[0][1], group: mapSet, read: function () {
        var out = {};
        rows.forEach(function (r) { var v = r[1].value.trim(); if (v !== '') out[r[0]] = !def.values && /^\d{1,9}$/.test(v) ? Number(v) : v; });
        return out;
      } };
    }
    var kinds = { number: 'number', datetime: 'date', url: 'url', phone: 'tel' };
    var long = type === 'text' && def.maxLength > 120;
    var one = long ? E('textarea', { id: id, maxlength: def.maxLength, rows: 3 }) : E('input', { type: kinds[type] || 'text', id: id, maxlength: def.maxLength || null, min: type === 'number' ? 0 : null, inputmode: type === 'number' ? 'numeric' : null });
    one.value = current === null || current === undefined ? '' : (type === 'datetime' ? String(current).slice(0, 10) : String(current));
    return { nodes: [E('div', { 'class': 'row' }, [E('label', { 'for': id, text: labelOf(def) }), one])], first: one, read: function () {
      var v = one.value.trim();
      return type === 'number' && /^\d{1,9}$/.test(v) ? Number(v) : v;
    } };
  }
  var CAN_EDIT = { text: 1, choice: 1, multi: 1, list: 1, map: 1, number: 1, url: 1, postcode: 1, phone: 1, datetime: 1 };
  var isEmpty = function (v) { return v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length); };

  // A problem in an editor: said in its own alert, and tied to the control (or the group) it is about.
  function editorProblem(box, c, text) {
    box.textContent = text;
    var target = c.group || c.first;
    if (!target) return;
    if (text) { target.setAttribute('aria-invalid', 'true'); target.setAttribute('aria-describedby', box.id); if (c.first) c.first.focus(); }
    else { target.removeAttribute('aria-invalid'); target.removeAttribute('aria-describedby'); }
  }

  // ---------- the values, stage by stage ----------
  function fieldItem(def) {
    var item = E('div', { 'class': 'item', id: 'fi-' + def.name });
    function draw(focus) {
      item.textContent = '';
      var words = valueWords(def, def.value);
      item.appendChild(E('span', { 'class': 'k', text: labelOf(def) }));
      item.appendChild(E('span', { 'class': 'v' + (words ? '' : ' empty'), text: words || 'Not yet' }));
      if (words) item.appendChild(E('span', { 'class': 'src', text: sourceWords(def) }));
      var row = E('div', { 'class': 'rowb' });
      var edit = null;
      if (def.editable && CAN_EDIT[def.type]) {
        edit = E('button', { type: 'button', 'class': 'mini', text: words ? 'Change' : 'Add', 'aria-label': (words ? 'Change: ' : 'Add: ') + labelOf(def) });
        edit.addEventListener('click', open);
        row.appendChild(edit);
      }
      if (def.editable && words && def.requirement !== 'Essential') {
        var clear = E('button', { type: 'button', 'class': 'mini', text: 'Clear', 'aria-label': 'Clear: ' + labelOf(def) });
        clear.addEventListener('click', function () {
          if (clear.getAttribute('data-armed') !== '1') { clear.setAttribute('data-armed', '1'); clear.textContent = 'Tap again to clear'; clear.setAttribute('aria-label', 'Tap again to clear: ' + labelOf(def)); return; }
          save(null, null, clear);
        });
        row.appendChild(clear);
      }
      if (row.childNodes.length) item.appendChild(row);
      if (focus && edit) edit.focus();
    }
    function save(value, extra, button, onProblem) {
      if (button) button.disabled = true;
      status('Saving…');
      var body = { name: def.name, value: value };
      if (extra) Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
      A.api('/api/profile/field', { method: 'PUT', body: body }).then(function (r) {
        if (button) button.disabled = false;
        if (!r.ok) { status(''); if (onProblem) onProblem(r); else say('warn', why(r)); return; }
        Object.keys(r.body.field).forEach(function (k) { def[k] = r.body.field[k]; });
        status(value === null ? 'Cleared.' : 'Saved.');
        draw(true);
      });
    }
    function open() {
      item.textContent = '';
      var id = 'ed-' + def.name;
      var c = controls(def, def.value, id);
      var problem = E('p', { 'class': 'msg msg-warn', id: id + '-problem', role: 'alert' });
      var guardian = null;
      var form = E('form', { 'class': 'editor', novalidate: true }, c.nodes);
      if (def.name === 'age_band') { // 17 and under needs a parent or guardian's name and agreement
        var gName = E('input', { type: 'text', id: id + '-gname', maxlength: 60, autocomplete: 'off' });
        var gOk = E('input', { type: 'checkbox', id: id + '-gok' });
        guardian = E('fieldset', { hidden: true }, [E('legend', { text: 'Parent or guardian' }), E('p', { 'class': 'hint', text: 'Because you are 17 or under, a parent or guardian needs to agree.' }),
          E('div', { 'class': 'row' }, [E('label', { 'for': id + '-gname', text: 'Their name' }), gName]), E('div', { 'class': 'pick' }, [gOk, E('label', { 'for': id + '-gok', text: 'A parent or guardian agrees' })])]);
        guardian.read = function () { return { name: gName.value.trim(), agreed: gOk.checked }; };
        form.appendChild(guardian);
        form.addEventListener('change', function () { guardian.hidden = c.read() !== UNDER_18 || Boolean(P.consents.guardian); });
      }
      var go = E('button', { type: 'submit', 'class': 'app-btn app-btn-gold', text: 'Save' });
      var cancel = E('button', { type: 'button', 'class': 'app-btn app-btn-line', text: 'Cancel' });
      form.appendChild(problem);
      form.appendChild(E('div', { 'class': 'rowb' }, [go, cancel]));
      cancel.addEventListener('click', function () { draw(true); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var value = c.read();
        if (isEmpty(value)) { editorProblem(problem, c, def.requirement === 'Essential' ? 'This one is needed. Choose or type an answer.' : 'Type or choose an answer, or use Cancel.'); return; }
        editorProblem(problem, c, '');
        var extra = guardian && !guardian.hidden ? { guardian: guardian.read() } : null;
        save(value, extra, go, function (r) {
          if (r.body && r.body.error === 'need_guardian' && guardian) guardian.hidden = false;
          editorProblem(problem, c, why(r));
        });
      });
      item.appendChild(E('span', { 'class': 'k', text: labelOf(def) }));
      item.appendChild(form);
      if (c.first) c.first.focus();
    }
    draw(false);
    return item;
  }
  function drawStages() {
    var box = $('stages');
    box.textContent = '';
    P.stages.forEach(function (stage) {
      if (!stage.fields.length) return;
      var card = E('section', { 'class': 'app-card', 'aria-labelledby': 'st-' + stage.id }, [E('h2', { 'class': 'app-h2', id: 'st-' + stage.id, text: stage.name })]);
      stage.fields.forEach(function (def) { card.appendChild(fieldItem(def)); });
      box.appendChild(card);
    });
  }

  // ---------- the lists (work history, tasks, ...): add, change, remove ----------
  function recordCard(type, group) {
    var title = group.label && group.label.charAt(0) !== '(' ? group.label : pretty(type);
    var card = E('section', { 'class': 'app-card stack', 'aria-labelledby': 'rc-' + type }, [E('h3', { id: 'rc-' + type, text: title })]);
    var list = E('div', { 'class': 'stack' });
    var add = E('button', { type: 'button', 'class': 'mini', text: 'Add', 'aria-label': 'Add to ' + title });
    function editor(record, back) {
      seq += 1;
      var id = 're-' + type + '-' + seq;
      var parts = group.fields.map(function (f) { return [f, controls(f, record ? record.data[f.name] : null, id + '-' + f.name)]; });
      var problem = E('p', { 'class': 'msg msg-warn', id: id + '-problem', role: 'alert' });
      var go = E('button', { type: 'submit', 'class': 'app-btn app-btn-gold', text: 'Save' });
      var cancel = E('button', { type: 'button', 'class': 'app-btn app-btn-line', text: 'Cancel' });
      var form = E('form', { 'class': 'rec', novalidate: true, 'aria-label': (record ? 'Change in ' : 'Add to ') + title });
      parts.forEach(function (p) { p[1].nodes.forEach(function (n) { form.appendChild(n); }); });
      form.appendChild(problem);
      form.appendChild(E('div', { 'class': 'rowb' }, [go, cancel]));
      cancel.addEventListener('click', function () { form.remove(); back.hidden = false; back.focus(); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var data = {};
        parts.forEach(function (p) { var v = p[1].read(); if (!isEmpty(v)) data[p[0].name] = p[0].type === 'datetime' ? String(v) : v; });
        var c = parts[0] ? parts[0][1] : {};
        if (!Object.keys(data).length) { editorProblem(problem, c, 'Fill in at least one of these, or use Cancel.'); return; }
        editorProblem(problem, c, '');
        go.disabled = true; status('Saving…');
        var call = record ? A.api('/api/profile/record/' + encodeURIComponent(record.id), { method: 'PUT', body: { data: data } }) : A.api('/api/profile/record', { body: { type: type, data: data } });
        call.then(function (r) {
          go.disabled = false;
          if (!r.ok) { status(''); editorProblem(problem, c, why(r)); return; }
          if (record) group.items = group.items.map(function (x) { return x.id === record.id ? r.body.record : x; }); else group.items.push(r.body.record);
          form.remove(); back.hidden = false;
          status('Saved.'); draw(); add.focus();
        });
      });
      back.hidden = true;
      back.parentNode.insertBefore(form, back.nextSibling);
      var first = parts[0] && parts[0][1].first;
      if (first) first.focus();
    }
    function draw() {
      list.textContent = '';
      if (!group.items.length) list.appendChild(E('p', { 'class': 'hint', text: 'Nothing here yet.' }));
      group.items.forEach(function (rec) {
        var dl = E('dl');
        group.fields.forEach(function (f) {
          var words = valueWords(f, rec.data[f.name]);
          if (words) { dl.appendChild(E('dt', { text: labelOf(f) })); dl.appendChild(E('dd', { text: words })); }
        });
        var change = E('button', { type: 'button', 'class': 'mini', text: 'Change' });
        var remove = E('button', { type: 'button', 'class': 'mini danger', text: 'Remove' });
        var box = E('div', { 'class': 'rec' }, [dl, E('span', { 'class': 'src', text: sourceWords(rec) }), E('div', { 'class': 'rowb' }, [change, remove])]);
        change.addEventListener('click', function () { editor(rec, box); });
        remove.addEventListener('click', function () {
          if (remove.getAttribute('data-armed') !== '1') { remove.setAttribute('data-armed', '1'); remove.textContent = 'Tap again to remove'; return; }
          remove.disabled = true; status('Removing…');
          A.api('/api/profile/record/' + encodeURIComponent(rec.id), { method: 'DELETE' }).then(function (r) {
            if (!r.ok) { remove.disabled = false; status(''); say('warn', why(r)); return; }
            group.items = group.items.filter(function (x) { return x.id !== rec.id; });
            status('Removed.'); draw(); add.focus();
          });
        });
        list.appendChild(box);
      });
    }
    add.addEventListener('click', function () { editor(null, add); });
    card.appendChild(list);
    card.appendChild(add);
    draw();
    return card;
  }
  function drawRecords() {
    var box = $('records');
    box.textContent = '';
    Object.keys(P.records).forEach(function (type) { box.appendChild(recordCard(type, P.records[type])); });
  }

  // ---------- consents ----------
  var CONSENT_LINES = {
    ai: "Kim can't reply while this is off. Turning it off ends a call that is open.",
    parts_work: A.PARTS_LINE,
    share_with_coach: "Coaches can't see profiles yet. Your choice is kept for when they can."
  };
  var partsFrom = null; // the choice that opened "Remove what is saved from that part?": focus goes back to it
  function drawConsents() {
    var box = $('consents');
    box.textContent = '';
    (P.consentChoices || []).forEach(function (c) {
      var now = P.consents[c.kind] ? P.consents[c.kind].value : '';
      var set = E('fieldset', { role: 'radiogroup', 'aria-describedby': 'cs-' + c.kind + '-line' }, [E('legend', { text: c.label }), E('p', { 'class': 'hint', id: 'cs-' + c.kind + '-line', text: CONSENT_LINES[c.kind] || '' })]);
      c.values.forEach(function (v, i) {
        var radio = E('input', { type: 'radio', id: 'cs-' + c.kind + '-' + i, name: 'cs-' + c.kind, value: v });
        radio.checked = v === now;
        radio.addEventListener('change', function () {
          status('Saving…');
          A.api('/api/consents', { method: 'PUT', body: { kind: c.kind, value: v } }).then(function (r) {
            if (!r.ok) { status(''); say('warn', why(r)); drawConsents(); return; }
            P.consents = r.body.consents;
            status('Saved.');
            if (r.body.offerDelete) { partsFrom = radio.id; A.say($('partsProblem'), '', ''); $('partsDlg').showModal(); }
          });
        });
        set.appendChild(E('div', { 'class': 'pick' }, [radio, E('label', { 'for': 'cs-' + c.kind + '-' + i, text: v })]));
      });
      box.appendChild(set);
    });
    var agreed = [];
    ['terms', 'privacy'].forEach(function (k) { var c = P.consents[k]; if (c) agreed.push((k === 'terms' ? 'the terms' : 'the privacy notice') + ' (' + c.version + ') on ' + A.day(c.at)); });
    if (agreed.length) box.appendChild(E('p', { 'class': 'hint', text: 'You agreed to ' + agreed.join(' and ') + '.' }));
    if (P.consents.guardian && P.consents.guardian.name) box.appendChild(E('p', { 'class': 'hint', text: 'A parent or guardian agreed: ' + P.consents.guardian.name + '.' }));
  }
  $('partsKeep').addEventListener('click', function () { $('partsDlg').close(); });
  $('partsRemove').addEventListener('click', function () {
    var b = $('partsRemove');
    b.disabled = true;
    A.api('/api/profile/delete-parts-data', { body: {} }).then(function (r) {
      b.disabled = false;
      if (!r.ok) { A.say($('partsProblem'), 'warn', why(r)); return; }
      $('partsDlg').close();
      var d = r.body.deleted || {};
      // the page is drawn again: the message is said (the notice is a status), and focus goes back to the choice that asked
      load().then(function () {
        A.say($('notice'), 'ok', 'Removed from that part: ' + ((d.fields || 0) + (d.records || 0)) + ' saved ' + ((d.fields || 0) + (d.records || 0) === 1 ? 'thing' : 'things') + '. Nothing else was touched.');
        var back = partsFrom && document.getElementById(partsFrom);
        if (back) back.focus(); else $('notice').focus();
      });
    });
  });

  // ---------- files ----------
  var KIND_WORDS = { cv: 'Your CV', linkedin: 'Your LinkedIn PDF' };
  var fileToRemove = null;
  function drawFiles() {
    var box = $('fileList');
    box.textContent = '';
    if (!P.files.length) box.appendChild(E('p', { 'class': 'hint', text: 'No files yet.' }));
    P.files.forEach(function (f) {
      var name = KIND_WORDS[f.kind] || 'A file';
      var kb = Math.max(1, Math.round((Number(f.size) || 0) / 1024));
      var get = E('a', { 'class': 'mini', href: '/api/files/' + encodeURIComponent(f.id), download: true, text: 'Download', 'aria-label': 'Download ' + name });
      var remove = E('button', { type: 'button', 'class': 'mini danger', text: 'Remove', 'aria-label': 'Remove ' + name });
      remove.addEventListener('click', function () { fileToRemove = f; $('fileAlso').checked = false; A.say($('fileProblem'), '', ''); $('fileDlgName').textContent = name + ', uploaded ' + A.day(f.createdAt); $('fileDlg').showModal(); });
      box.appendChild(E('div', { 'class': 'rec' }, [E('span', { 'class': 'v', text: name + ' (' + (/pdf/.test(f.mime) ? 'PDF' : 'Word') + ', ' + kb + ' KB)' }), E('span', { 'class': 'src', text: 'Uploaded ' + A.day(f.createdAt) }), E('div', { 'class': 'rowb' }, [get, remove])]));
    });
  }
  $('fileCancel').addEventListener('click', function () { $('fileDlg').close(); });
  $('fileForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!fileToRemove) return;
    var also = $('fileAlso').checked;
    $('fileGo').disabled = true;
    A.api('/api/files/' + encodeURIComponent(fileToRemove.id), { method: 'DELETE', body: { removeValues: also } }).then(function (r) {
      $('fileGo').disabled = false;
      if (!r.ok) { A.say($('fileProblem'), 'warn', why(r)); return; }
      $('fileDlg').close();
      load().then(function () { say('ok', also ? 'The file is removed, and so is what we read from it.' : 'The file is removed. What we read from it is still in your profile; you can clear any of it above.'); });
    });
  });
  var afterUpload = function (o) { if (o.saved) load(); };
  $('uploads').appendChild(AccountUpload.box(document, A, { kind: 'cv', onDone: afterUpload }));
  $('uploads').appendChild(AccountUpload.box(document, A, { kind: 'linkedin', onDone: afterUpload }));

  // ---------- ways to sign in ----------
  function drawWays() {
    var box = $('ways');
    box.textContent = '';
    var ways = (ME && ME.signIn) || {};
    box.appendChild(E('p', { text: ways.password ? 'You sign in with your email and password.' : 'This account has no password: you sign in with LinkedIn.' }));
    if (ways.linkedin) {
      var off = E('button', { type: 'button', 'class': 'mini', text: 'Disconnect LinkedIn' });
      off.addEventListener('click', function () {
        off.disabled = true;
        A.api('/api/auth/linkedin/disconnect', { body: {} }).then(function (r) {
          off.disabled = false;
          if (!r.ok) { say('warn', why(r)); return; }
          ME.signIn = r.body.signIn; drawWays(); say('ok', 'LinkedIn is disconnected. It can no longer sign in to this account.');
        });
      });
      box.appendChild(E('p', { text: 'LinkedIn is connected.' }));
      box.appendChild(E('div', { 'class': 'rowb' }, [off]));
    } else if (LINKEDIN_ON && !(ME.user && ME.user.owner)) {
      box.appendChild(E('p', { 'class': 'hint', text: 'Connect LinkedIn to sign in with it as well. It must use the same email as this account.' }));
      box.appendChild(E('div', { 'class': 'rowb' }, [E('a', { 'class': 'mini', href: '/api/auth/linkedin/connect', text: 'Connect LinkedIn' })]));
    }
  }

  // ---------- download, delete, sign out ----------
  $('exportBtn').addEventListener('click', function () {
    var b = $('exportBtn');
    b.disabled = true; status('Getting your data ready…');
    A.raw('/api/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(function (res) {
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (body) { throw { status: res.status, body: body }; });
      return res.blob();
    }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = E('a', { href: url, download: 'c-quest-data.json', hidden: true });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      b.disabled = false; status('Your data is downloading: c-quest-data.json.');
    }).catch(function (r) { b.disabled = false; status(''); say('warn', A.problemText(r && r.status !== undefined ? r : { status: 0, body: {} }, 'Your data could not be downloaded. Try again in a moment.')); });
  });
  $('deleteBtn').addEventListener('click', function () {
    $('delWord').value = ''; $('delPass').value = ''; A.say($('delProblem'), '', '');
    $('delPassRow').hidden = !(ME && ME.signIn && ME.signIn.password); // an account made with LinkedIn has no password to give
    $('delDlg').showModal();
  });
  $('delCancel').addEventListener('click', function () { $('delDlg').close(); });
  $('delForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var problem = function (input, text) { A.say($('delProblem'), 'warn', text); input.setAttribute('aria-invalid', 'true'); input.focus(); };
    $('delWord').removeAttribute('aria-invalid'); $('delPass').removeAttribute('aria-invalid');
    if ($('delWord').value.trim() !== 'DELETE') { problem($('delWord'), 'Type DELETE in capital letters to confirm.'); return; }
    var body = { confirm: 'DELETE' };
    if (!$('delPassRow').hidden) {
      if (!$('delPass').value) { problem($('delPass'), 'Enter your password to delete your account.'); return; }
      body.password = $('delPass').value;
    }
    $('delGo').disabled = true;
    A.api('/api/account/delete', { body: body }).then(function (r) {
      $('delGo').disabled = false;
      if (!r.ok) { problem(r.body && r.body.field === 'confirm' ? $('delWord') : $('delPass').offsetParent ? $('delPass') : $('delWord'), why(r)); return; }
      var go = function () { location.assign('index.html'); };
      var forget = function () { return window.EluvoApp && window.EluvoApp.forgetShell ? window.EluvoApp.forgetShell() : 0; };
      Promise.resolve().then(forget).then(go, go);
    });
  });
  $('signOutBtn').addEventListener('click', function () { $('signOutBtn').disabled = true; A.signOut(window); });

  // ---------- load ----------
  function say(kind, text) { var n = $('notice'); A.say(n, kind, text); if (text) { n.scrollIntoView({ block: 'nearest' }); n.focus(); } }
  function gate(text) { $('body').hidden = true; $('gate').hidden = false; $('gateText').textContent = text; }
  function load() {
    return A.api('/api/profile').then(function (r) {
      if (r.status === 401) { gate('Sign in to see your profile.'); return; }
      if (!r.ok) { gate(r.status === 404 ? 'Profiles are not switched on for this site yet.' : A.problemText(r, 'Your profile could not be loaded. Try again in a moment.')); $('gateLink').hidden = r.status === 404; return; }
      P = r.body;
      $('gate').hidden = true; $('body').hidden = false;
      drawStages(); drawRecords(); drawConsents(); drawFiles(); drawWays();
    });
  }
  var hash = A.takeHash(window);
  Promise.all([A.api('/api/me'), A.api('/api/health')]).then(function (r) {
    ME = r[0].ok ? r[0].body : { user: {}, signIn: {} };
    LINKEDIN_ON = r[1].ok && r[1].body.linkedin === true;
    if (r[0].ok) {
      $('hello').textContent = (ME.user.firstName ? ME.user.firstName + ', this' : 'This') + ' is everything Eluvo keeps about you. You can change it, download it or delete it at any time.';
      $('adminLink').hidden = ME.user.owner !== true; // the owner's page; the server checks again whatever this shows
    }
    return load();
  }).then(function () {
    var came = CAME_BACK[hash.raw];
    if (came) say(came[0], came[1]);
    else if (hash.error) say('warn', CAME_BACK['error=linkedin'][1]);
  });
})();
