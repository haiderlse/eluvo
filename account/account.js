// Helpers for the account pages (sign in, sign up). In the browser this is window.Account; in tests
// it is loaded with require. The checks here only give quick feedback: the server decides.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Account = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HOME = '/quest.html';
  var MIN_PASSWORD = 10;
  var MAX_PASSWORD = 200;
  var MAX_GUARDIAN_NAME = 60;
  var UNDER_18 = '17 and under';
  var EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
  // The order the form asks things in (spec 6.3). Names are the sheet's field names.
  var ABOUT = ['first_name', 'age_band'];
  var CONSENTS = ['consent_terms', 'consent_privacy', 'consent_ai'];
  var CHOICES = ['start_option', 'situation', 'experience_level', 'world', 'pace_preference', 'accessibility_prefs', 'referral_source'];
  var LEGAL = { consent_terms: ['terms', 'Read the terms'], consent_privacy: ['privacy', 'Read the privacy notice'], consent_ai: ['privacy', 'What the AI guide sees'] };
  var PARTS_LINE = 'This part looks at the voices that hold you back at work or study. You can change this later.';

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function byName(fields) {
    var map = {};
    (fields || []).forEach(function (f) { map[f.name] = f; });
    return map;
  }
  function blank(v) {
    return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
  }
  function count(text) {
    return Array.from(text).length;
  }

  // Where to go after signing in: only a path on this site. Anything else gives the quest page.
  function nextUrl(search) {
    var next = null;
    try {
      next = new URLSearchParams(typeof search === 'string' ? search : '').get('next');
    } catch (e) {
      next = null;
    }
    if (typeof next !== 'string' || next.length < 2 || next.length > 300) return HOME;
    if (next.charAt(0) !== '/' || next.charAt(1) === '/' || /[\\\u0000-\u001f\u007f]/.test(next)) return HOME;
    try {
      var base = 'https://site.invalid';
      var url = new URL(next, base);
      if (url.origin !== base) return HOME;
      var clean = url.pathname + url.search + url.hash;
      return clean.charAt(1) === '/' || clean.length < 2 ? HOME : clean;
    } catch (e) {
      return HOME;
    }
  }

  // The problems with a sign-up form, in the order of the form: [{ field, message }].
  // `form` has the shape the server takes; `fields` are the stage-1 fields from /api/schema/stage1.
  function signupProblems(form, fields) {
    var f = form && typeof form === 'object' ? form : {};
    var defs = byName(fields);
    var problems = [];
    var add = function (field, message) { problems.push({ field: field, message: message }); };
    var label = function (name) { return defs[name] ? defs[name].label : name; };

    var email = typeof f.email === 'string' ? f.email.trim() : '';
    if (!EMAIL.test(email) || email.length > 254) add('email', 'Enter your email address, like name@example.com.');
    var pw = typeof f.password === 'string' ? f.password : '';
    if (count(pw) < MIN_PASSWORD || pw.trim() === '') add('password', 'Choose a password of at least ' + MIN_PASSWORD + ' characters.');
    else if (count(pw) > MAX_PASSWORD) add('password', 'Choose a password of ' + MAX_PASSWORD + ' characters or fewer.');
    else if (email && (pw.trim().toLowerCase() === email.toLowerCase() || pw.trim().toLowerCase() === email.toLowerCase().split('@')[0])) add('password', 'Choose a password that is not your email address.');

    var answer = function (name) {
      var def = defs[name];
      if (!def) return;
      var value = f[name];
      var required = def.requirement === 'Essential';
      if (blank(value)) {
        if (required) add(name, 'Answer "' + def.label + '"');
        return;
      }
      if (def.type === 'text') {
        if (typeof value !== 'string' || (def.maxLength && count(value.trim()) > def.maxLength)) add(name, '"' + def.label + '" takes up to ' + def.maxLength + ' characters.');
        return;
      }
      var chosen = Array.isArray(value) ? value : [value];
      var known = chosen.every(function (v) { return (def.values || []).indexOf(v) !== -1; });
      if (!known || (def.type !== 'multi' && Array.isArray(value))) add(name, 'Pick one of the answers for "' + def.label + '"');
    };

    ABOUT.forEach(answer);
    var consents = f.consents && typeof f.consents === 'object' ? f.consents : {};
    CONSENTS.forEach(function (name) {
      if (consents[name.replace('consent_', '')] !== true) add(name, 'Tick "' + label(name) + '" to go on.');
    });
    var parts = defs.consent_parts_work;
    if (!parts || (parts.values || []).indexOf(consents.parts_work) === -1) add('consent_parts_work', 'Pick an answer for "' + label('consent_parts_work') + '"');
    if (f.age_band === UNDER_18) {
      var g = f.guardian && typeof f.guardian === 'object' ? f.guardian : {};
      var name = typeof g.name === 'string' ? g.name.trim() : '';
      if (g.agreed !== true || name === '' || count(name) > MAX_GUARDIAN_NAME) add('guardian_consent', 'A parent or guardian needs to give their name and agree.');
    }
    CHOICES.forEach(answer);
    return problems;
  }

  // ---------- the sign-up form, built from the sheet's fields so no label or value is retyped ----------

  // A field's name is used in ids and name attributes. It comes from the server's field list, and is
  // escaped like every label and value.
  function textInput(def, type, autocomplete, hint) {
    var name = escapeHtml(def.name);
    var id = 'f-' + name;
    return '<div class="row"><label for="' + id + '">' + escapeHtml(def.label) + '</label>' +
      (hint ? '<p class="hint" id="' + id + '-hint">' + escapeHtml(hint) + '</p>' : '') +
      '<input type="' + type + '" id="' + id + '" name="' + name + '" autocomplete="' + autocomplete + '"' +
      (def.maxLength ? ' maxlength="' + Number(def.maxLength) + '"' : '') + (hint ? ' aria-describedby="' + id + '-hint"' : '') + ' required></div>';
  }
  // One question with fixed answers: a group of radio buttons, or of tick boxes when several may be picked.
  function choiceGroup(def, extra) {
    var many = def.type === 'multi';
    var optional = def.requirement !== 'Essential';
    var name = escapeHtml(def.name);
    var html = '<fieldset id="g-' + name + '" role="' + (many ? 'group' : 'radiogroup') + '" aria-labelledby="g-' + name + '-legend"><legend id="g-' + name + '-legend">' +
      escapeHtml(def.label) + (optional ? ' <span class="opt">(optional)</span>' : '') + '</legend>' + (extra || '');
    (def.values || []).forEach(function (value, i) {
      var id = 'f-' + name + '-' + i;
      html += '<div class="pick"><input type="' + (many ? 'checkbox' : 'radio') + '" id="' + id + '" name="' + name + '" value="' + escapeHtml(value) + '">' +
        '<label for="' + id + '">' + escapeHtml(value) + '</label></div>';
    });
    return html + '</fieldset>';
  }
  function consentBox(def) {
    var name = escapeHtml(def.name);
    var id = 'f-' + name;
    var link = LEGAL[def.name];
    return '<div class="pick"><input type="checkbox" id="' + id + '" name="' + name + '" value="Yes" required>' +
      '<label for="' + id + '">' + escapeHtml(def.label) + '</label>' +
      (link ? ' <a href="legal.html#' + link[0] + '" target="_blank" rel="noopener">' + link[1] + '</a>' : '') + '</div>';
  }

  // options.setup: also ask for the owner's setup code (the page passes it only for ?setup=1).
  function signupFormHtml(fields, options) {
    var defs = byName(fields);
    var has = function (name) { return Boolean(defs[name]); };
    var html = '';
    html += '<fieldset id="g-account"><legend>Your account</legend>';
    if (has('email')) html += textInput(defs.email, 'email', 'email');
    html += textInput({ name: 'password', label: 'Password' }, 'password', 'new-password', 'At least ' + MIN_PASSWORD + ' characters. A few words in a row works well.');
    if (options && options.setup) {
      html += '<div class="row"><label for="f-setup_token">Setup code</label><p class="hint" id="f-setup_token-hint">Only for the person who runs this site. It is in the server settings.</p>' +
        '<input type="password" id="f-setup_token" name="setup_token" autocomplete="off" aria-describedby="f-setup_token-hint"></div>';
    }
    html += '</fieldset>';

    html += '<fieldset id="g-about"><legend>About you</legend>';
    if (has('first_name')) html += textInput(defs.first_name, 'text', 'given-name', 'First name only.');
    if (has('age_band')) html += choiceGroup(defs.age_band);
    html += '</fieldset>';

    html += '<fieldset id="g-consents"><legend>Before you start</legend>';
    CONSENTS.forEach(function (name) { if (has(name)) html += consentBox(defs[name]); });
    if (has('consent_parts_work')) html += choiceGroup(defs.consent_parts_work, '<p class="hint">' + PARTS_LINE + '</p>');
    html += '</fieldset>';

    var guardian = defs.guardian_consent || { label: 'A parent or guardian agrees' };
    html += '<fieldset id="guardian" hidden><legend>Parent or guardian</legend>' +
      '<p class="hint">Because you are 17 or under, a parent or guardian needs to agree.</p>' +
      '<div class="row"><label for="f-guardian_name">Their name</label><input type="text" id="f-guardian_name" name="guardian_name" maxlength="' + MAX_GUARDIAN_NAME + '" autocomplete="off"></div>' +
      '<div class="pick"><input type="checkbox" id="f-guardian_consent" name="guardian_consent" value="Yes"><label for="f-guardian_consent">' + escapeHtml(guardian.label) + '</label></div>' +
      '</fieldset>';

    html += '<fieldset id="g-start"><legend>Getting started</legend>';
    CHOICES.forEach(function (name) { if (has(name)) html += choiceGroup(defs[name]); });
    html += '</fieldset>';
    return html;
  }

  // ---------- talking to the server ----------

  // fetch with the sign-in cookie and JSON in and out. Gives { ok, status, body }; never throws.
  function api(path, opts) {
    var o = opts || {};
    var headers = { accept: 'application/json' };
    var code = '';
    try { code = sessionStorage.getItem('eluvo-code') || ''; } catch (e) { code = ''; }
    if (code) headers['x-eluvo-code'] = code; // the access code a pilot may need, entered on the quest page
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    return fetch(path, { method: o.method || (o.body !== undefined ? 'POST' : 'GET'), credentials: 'same-origin', headers: headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) { return { ok: r.ok, status: r.status, body: body }; });
      }, function () {
        return { ok: false, status: 0, body: { error: 'offline', message: 'Could not reach the server. Check your connection and try again.' } };
      });
  }

  // A pilot may sit behind an access code. The server says whether it is right; a right one is kept
  // for this tab, and api() then sends it with every request.
  function unlock(code) {
    var value = typeof code === 'string' ? code.trim() : '';
    return api('/api/unlock', { body: { code: value } }).then(function (r) {
      if (r.ok) {
        try { sessionStorage.setItem('eluvo-code', value); } catch (e) { /* this tab cannot keep it */ }
      }
      return r;
    });
  }

  // Runs send() (a request that may answer need_code). The code box (#codeBox, #accessCode) is shown
  // when the server asks for a code; once it is showing, the code is checked before send() runs.
  function sendWithCode(doc, send) {
    var box = doc.getElementById('codeBox');
    var input = doc.getElementById('accessCode');
    var typed = box && !box.hidden && input ? String(input.value || '').trim() : '';
    var first = typed ? unlock(typed) : Promise.resolve({ ok: true });
    return first.then(function (u) {
      if (u.ok) return send();
      var limited = u.body && u.body.error === 'rate_limited';
      return { ok: false, status: u.status, body: { error: limited ? 'rate_limited' : 'bad_code', message: limited ? u.body.message : 'That code is not right. Try again.' } };
    }).then(function (r) {
      if (box && r.body && r.body.error === 'need_code') box.hidden = false;
      return r;
    });
  }
  // The problem to show for an access-code answer, or null when the answer is about something else.
  function codeProblem(body) {
    var error = body && body.error;
    if (error === 'need_code') return { field: 'accessCode', message: 'This preview is by invitation. Enter your access code.' };
    if (error === 'bad_code') return { field: 'accessCode', message: body.message };
    return null;
  }

  // Shows the problems in the live region `box` as a list; each one links to its input. targetOf(field)
  // gives { input, group }: the input to send the person to, and for a group of radio buttons or tick
  // boxes its fieldset. The input (or the fieldset) is marked aria-invalid and described by its own
  // message, so a screen reader says what is wrong when the person lands on it. Text is set as text.
  function showProblems(doc, box, problems, targetOf) {
    box.textContent = '';
    box.className = problems.length ? 'on' : '';
    Array.prototype.forEach.call(doc.querySelectorAll('[aria-invalid]'), function (el) {
      el.removeAttribute('aria-invalid');
      var before = el.getAttribute('data-describedby');
      if (before) el.setAttribute('aria-describedby', before); else el.removeAttribute('aria-describedby');
      el.removeAttribute('data-describedby');
    });
    if (!problems.length) return;
    var lead = doc.createElement('strong');
    lead.textContent = problems.length === 1 ? 'One thing to fix:' : problems.length + ' things to fix:';
    var list = doc.createElement('ul');
    var first = null;
    problems.forEach(function (p, i) {
      var target = p.field ? targetOf(p.field) : null;
      var item = doc.createElement('li');
      item.id = 'err-' + i;
      if (target && target.input) {
        var link = doc.createElement('a');
        link.href = '#' + target.input.id;
        link.textContent = p.message;
        link.addEventListener('click', function (e) { e.preventDefault(); target.input.focus(); });
        item.appendChild(link);
        var marked = target.group || target.input;
        var before = marked.getAttribute('aria-describedby') || '';
        marked.setAttribute('aria-invalid', 'true');
        marked.setAttribute('data-describedby', before);
        marked.setAttribute('aria-describedby', (before + ' ' + item.id).trim());
        first = first || target.input;
      } else item.textContent = p.message;
      list.appendChild(item);
    });
    box.appendChild(lead);
    box.appendChild(list);
    if (first) first.focus(); else box.scrollIntoView();
  }

  return { unlock: unlock, sendWithCode: sendWithCode, codeProblem: codeProblem, showProblems: showProblems, nextUrl: nextUrl, signupProblems: signupProblems, signupFormHtml: signupFormHtml, escapeHtml: escapeHtml, api: api, PARTS_LINE: PARTS_LINE };
});
