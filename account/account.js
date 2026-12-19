// Helpers for the account pages (sign in, sign up, your profile, the owner's page, reset). In the browser this is window.Account; in tests
// it is loaded with require. The checks here only give quick feedback: the server decides.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Account = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // After signing in: the call page, or the map while calls with Kim are paused (<html data-kim-calls="off", written by
  // tools/build-site.mjs from KIM_CALLS).
  var PAUSED = typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute('data-kim-calls') === 'off';
  var HOME = PAUSED ? '/index.html' : '/quest.html';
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

  // One element, made with DOM methods only: nothing the server sends is ever parsed as markup.
  // attrs: { name: value } set as attributes in the order given (true: an empty attribute; null or false: left out);
  // `text` is the element's text. children: elements, or strings (which become text).
  function el(doc, tag, attrs, children) {
    var node = doc.createElement(tag);
    var a = attrs || {};
    Object.keys(a).forEach(function (key) {
      var v = a[key];
      if (v === null || v === undefined || v === false) return;
      if (key === 'text') node.textContent = String(v);
      else node.setAttribute(key, v === true ? '' : String(v));
    });
    (children || []).forEach(function (child) {
      if (child === null || child === undefined || child === false) return;
      node.appendChild(typeof child === 'string' ? doc.createTextNode(child) : child);
    });
    return node;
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
  function signupProblems(form, fields, options) {
    var f = form && typeof form === 'object' ? form : {};
    var defs = byName(fields);
    var problems = [];
    var add = function (field, message) { problems.push({ field: field, message: message }); };
    var label = function (name) { return defs[name] ? defs[name].label : name; };

    var viaLinkedIn = Boolean(options && options.linkedin); // the email is LinkedIn's, and there is no password
    var email = typeof f.email === 'string' ? f.email.trim() : '';
    if (viaLinkedIn) email = '';
    else if (!EMAIL.test(email) || email.length > 254) add('email', 'Enter your email address, like name@example.com.');
    var pw = typeof f.password === 'string' ? f.password : '';
    if (viaLinkedIn) pw = '';
    else if (count(pw) < MIN_PASSWORD || pw.trim() === '') add('password', 'Choose a password of at least ' + MIN_PASSWORD + ' characters.');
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
  // Every label, value and name comes from the server's field list and goes in as text or as an attribute's value.

  function textInput(doc, def, type, autocomplete, hint, more) {
    var id = 'f-' + def.name;
    var m = more || {};
    return el(doc, 'div', { 'class': 'row' }, [
      el(doc, 'label', { 'for': id, text: def.label }),
      hint ? el(doc, 'p', { 'class': 'hint', id: id + '-hint', text: hint }) : null,
      el(doc, 'input', { type: type, id: id, name: def.name, autocomplete: autocomplete, maxlength: def.maxLength ? Number(def.maxLength) : null, 'aria-describedby': hint ? id + '-hint' : null, required: m.required !== false, readonly: m.readonly === true, value: m.value || null })
    ]);
  }
  // One question with fixed answers: a group of radio buttons, or of tick boxes when several may be picked.
  function choiceGroup(doc, def, extra) {
    var many = def.type === 'multi';
    var optional = def.requirement !== 'Essential';
    var legend = el(doc, 'legend', { id: 'g-' + def.name + '-legend', text: def.label });
    if (optional) { legend.appendChild(doc.createTextNode(' ')); legend.appendChild(el(doc, 'span', { 'class': 'opt', text: '(optional)' })); }
    var set = el(doc, 'fieldset', { id: 'g-' + def.name, role: many ? 'group' : 'radiogroup', 'aria-labelledby': 'g-' + def.name + '-legend' }, [legend, extra || null]);
    (def.values || []).forEach(function (value, i) {
      var id = 'f-' + def.name + '-' + i;
      set.appendChild(el(doc, 'div', { 'class': 'pick' }, [
        el(doc, 'input', { type: many ? 'checkbox' : 'radio', id: id, name: def.name, value: value }),
        el(doc, 'label', { 'for': id, text: value })
      ]));
    });
    return set;
  }
  function consentBox(doc, def) {
    var id = 'f-' + def.name;
    var link = LEGAL[def.name];
    return el(doc, 'div', { 'class': 'pick' }, [
      el(doc, 'input', { type: 'checkbox', id: id, name: def.name, value: 'Yes', required: true }),
      el(doc, 'label', { 'for': id, text: def.label }),
      link ? el(doc, 'a', { href: 'legal.html#' + link[0], target: '_blank', rel: 'noopener noreferrer', text: link[1] }) : null
    ]);
  }

  // The questions of the sign-up form, as a list of elements for the page to put in its form.
  // options.setup: also ask for the owner's setup code (the page passes it only for ?setup=1).
  // options.linkedin: { email }: the sign-up began with LinkedIn, so the email is shown and cannot be changed, and no password is asked.
  function signupForm(doc, fields, options) {
    var o = options || {};
    var defs = byName(fields);
    var has = function (name) { return Boolean(defs[name]); };
    var out = [];

    var account = el(doc, 'fieldset', { id: 'g-account' }, [el(doc, 'legend', { text: 'Your account' })]);
    if (o.linkedin) {
      account.appendChild(textInput(doc, { name: 'email', label: has('email') ? defs.email.label : 'Email' }, 'email', 'off', 'From LinkedIn. You will sign in with LinkedIn, so there is no password to choose.', { readonly: true, required: false, value: o.linkedin.email }));
    } else {
      if (has('email')) account.appendChild(textInput(doc, defs.email, 'email', 'email'));
      account.appendChild(textInput(doc, { name: 'password', label: 'Password' }, 'password', 'new-password', 'At least ' + MIN_PASSWORD + ' characters. A few words in a row works well.'));
    }
    if (o.setup) {
      account.appendChild(el(doc, 'div', { 'class': 'row' }, [
        el(doc, 'label', { 'for': 'f-setup_token', text: 'Setup code' }),
        el(doc, 'p', { 'class': 'hint', id: 'f-setup_token-hint', text: 'Only for the person who runs this site. It is in the server settings.' }),
        el(doc, 'input', { type: 'password', id: 'f-setup_token', name: 'setup_token', autocomplete: 'off', 'aria-describedby': 'f-setup_token-hint' })
      ]));
    }
    out.push(account);

    var about = el(doc, 'fieldset', { id: 'g-about' }, [el(doc, 'legend', { text: 'About you' })]);
    if (has('first_name')) about.appendChild(textInput(doc, defs.first_name, 'text', 'given-name', 'First name only.'));
    if (has('age_band')) about.appendChild(choiceGroup(doc, defs.age_band));
    out.push(about);

    var consents = el(doc, 'fieldset', { id: 'g-consents' }, [el(doc, 'legend', { text: 'Before you start' })]);
    CONSENTS.forEach(function (name) { if (has(name)) consents.appendChild(consentBox(doc, defs[name])); });
    if (has('consent_parts_work')) consents.appendChild(choiceGroup(doc, defs.consent_parts_work, el(doc, 'p', { 'class': 'hint', text: PARTS_LINE })));
    out.push(consents);

    var guardian = defs.guardian_consent || { label: 'A parent or guardian agrees' };
    out.push(el(doc, 'fieldset', { id: 'guardian', hidden: true }, [
      el(doc, 'legend', { text: 'Parent or guardian' }),
      el(doc, 'p', { 'class': 'hint', text: 'Because you are 17 or under, a parent or guardian needs to agree.' }),
      el(doc, 'div', { 'class': 'row' }, [el(doc, 'label', { 'for': 'f-guardian_name', text: 'Their name' }), el(doc, 'input', { type: 'text', id: 'f-guardian_name', name: 'guardian_name', maxlength: MAX_GUARDIAN_NAME, autocomplete: 'off' })]),
      el(doc, 'div', { 'class': 'pick' }, [el(doc, 'input', { type: 'checkbox', id: 'f-guardian_consent', name: 'guardian_consent', value: 'Yes' }), el(doc, 'label', { 'for': 'f-guardian_consent', text: guardian.label })])
    ]));

    var start = el(doc, 'fieldset', { id: 'g-start' }, [el(doc, 'legend', { text: 'Getting started' })]);
    CHOICES.forEach(function (name) { if (has(name)) start.appendChild(choiceGroup(doc, defs[name])); });
    out.push(start);
    return out;
  }

  // ---------- talking to the server ----------

  // fetch with the sign-in cookie and JSON in and out. Gives { ok, status, body }; never throws.
  // The access code this tab holds (a pilot may sit behind one), or ''.
  function code() {
    try { return sessionStorage.getItem('eluvo-code') || ''; } catch (e) { return ''; }
  }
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

  // fetch with the sign-in cookie and this tab's access code, for what is not JSON both ways (a file going up, a
  // download coming back). Gives the browser's own Response; it can reject when the server cannot be reached.
  function raw(path, opts) {
    var o = opts || {};
    var headers = {};
    Object.keys(o.headers || {}).forEach(function (k) { headers[k] = o.headers[k]; });
    if (code()) headers['x-eluvo-code'] = code();
    return fetch(path, { method: o.method || 'GET', credentials: 'same-origin', headers: headers, body: o.body });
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

  // ---------- small things every account page uses ----------

  // What came after # in the address ("error=linkedin", "li=abc"), as { name: value }. It is taken out of the address
  // bar at once (and out of this tab's history), so an id or a token there is never left to be copied, kept or sent on.
  function takeHash(win) {
    var raw = String(win.location.hash || '').replace(/^#/, '');
    if (raw) { try { win.history.replaceState(null, '', win.location.pathname + win.location.search); } catch (e) { /* the address stays; nothing else depends on it */ } }
    var out = { raw: raw };
    raw.split('&').forEach(function (pair) {
      var at = pair.indexOf('=');
      if (at > 0) { try { out[pair.slice(0, at)] = decodeURIComponent(pair.slice(at + 1)); } catch (e) { /* not ours */ } }
    });
    return out;
  }
  // A message in a box of the page (role="status" or "alert"): kind is ok, warn or info; empty text empties it. Text only.
  // The box itself is never hidden: it stays in the page and only its words change, which is what a screen reader
  // announces. An empty one takes no room (account.css, .msg:empty).
  function say(box, kind, text) {
    if (!box) return;
    box.textContent = text || '';
    box.className = text ? 'msg msg-' + (kind || 'info') : 'msg';
  }
  // The words to show for an answer that was not ok: the server's own sentence, or a plain one of ours. Never a bare code.
  function problemText(r, fallback) {
    var b = (r && r.body) || {};
    if (typeof b.message === 'string' && b.message) return b.message;
    if (r && r.status === 401) return 'You are signed out. Sign in again to carry on.';
    if (r && r.status === 429) return 'That was a lot of tries. Wait a few minutes, then try again.';
    return fallback || 'That did not work. Try again in a moment.';
  }
  // Signs out, drops the kept copy of the app's pages, and goes to the sign-in page.
  function signOut(win) {
    var go = function () { win.location.assign('index.html'); };
    var forget = function () { return win.EluvoApp && win.EluvoApp.forgetShell ? win.EluvoApp.forgetShell() : 0; };
    return api('/api/auth/logout', { body: {} }).then(forget, forget).then(go, go);
  }
  // A day as people write it here: "20 Nov 2026". Empty for something that is not a date.
  function day(iso) {
    var t = Date.parse(iso);
    if (!iso || isNaN(t)) return '';
    try { return new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return String(iso).slice(0, 10); }
  }

  return { el: el, code: code, raw: raw, takeHash: takeHash, say: say, problemText: problemText, signOut: signOut, day: day, unlock: unlock, sendWithCode: sendWithCode, codeProblem: codeProblem, showProblems: showProblems, nextUrl: nextUrl, signupProblems: signupProblems, signupForm: signupForm, api: api, PARTS_LINE: PARTS_LINE };
});
