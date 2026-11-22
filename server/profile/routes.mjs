// Your profile: what a signed-in person can see, change, download and delete of their own data.
// Every write goes through the one validator (validate.mjs) and is saved with the source `person`.
// Every query is for the signed-in person's own id, taken from their sign-in, never from the page.
// The support notes (support_flags, out_of_scope_flag) are never sent to these pages; the download
// holds them, in a part of their own with a plain label. Nothing here logs anything.
import fs from 'node:fs';
import path from 'node:path';
import { loadSchema, fieldOf, recordOf } from './schema.mjs';
import { validateField, validateRecord, PARTS_GATED, SAFETY } from './validate.mjs';
import { CONSENT_VERSIONS, noticeHash } from './legal.mjs';
import { recordKey, RECORD_KEY_VERSION } from './record-key.mjs';
import { clearCookie, isHttps } from '../auth/http.mjs';
import { verifyPassword } from '../auth/password.mjs';

const BODY_LIMIT = 20_000;
const UNDER_18 = '17 and under';
const DAY_ZONE = 'Australia/Sydney';
const MAX_RECORDS_PER_TYPE = 200;
const RECORD_ID = /^[0-9a-f-]{36}$/;
const USER_ID = /^[A-Za-z0-9_-]{1,64}$/;
// Asked on the sign-up form and needed from then on: they can be changed, not emptied.
const REQUIRED = new Set(['first_name', 'age_band', 'start_option', 'situation', 'experience_level', 'world']);
// Each needs an explicit consent of its own, and no screen asks for that yet: not saved from anywhere.
const OWN_CONSENT = new Set(['support_needs', 'demographics']);
// Never set through the field route: the account's own details, consents (they have their own
// route), files (uploads) and what only the system writes.
const FIXED_TYPES = new Set(['email', 'consent', 'file', 'system', 'id']);
const CONSENT_FIELDS = { ai: 'consent_ai', parts_work: 'consent_parts_work', share_with_coach: 'share_with_coach' };
const SUPPORT_ABOUT = 'Notes kept so that the person who runs this site can check in with you when a conversation suggested you may need support. '
  + 'They say when it happened and the kind of reason, never what you said. They are not shown in Your profile.';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// A field of the person's own profile: not a key inside a record, not a record, not a safety note.
const isOwnField = (def) => Boolean(def) && !def.record && def.type !== 'record' && !SAFETY.has(def.name);
const editable = (def) => isOwnField(def) && def.requirement !== 'System' && !FIXED_TYPES.has(def.type) && !OWN_CONSENT.has(def.name);
const describe = (def) => ({
  name: def.name, label: def.label, type: def.type, requirement: def.requirement,
  ...(def.values ? { values: def.values } : {}), ...(def.allowOther ? { allowOther: true } : {}), ...(def.maxLength ? { maxLength: def.maxLength } : {}),
  ...(def.maxItems ? { maxItems: def.maxItems } : {}), ...(def.keys ? { keys: def.keys } : {}),
});
// The record types a person has of their own (every one but the safety notes).
const ownRecordTypes = () => Object.keys(loadSchema().records).filter((type) => !SAFETY.has(type));

export function createProfileRoutes({
  store, HttpError, readJson, send, limit, requireUser, requireOrigin, dataDir, legalFacts = {}, endLiveFor = () => 0, textSessions = null,
  files = null, now = Date.now, verifyPassword: verify = verifyPassword,
}) {
  const iso = () => new Date(now()).toISOString();
  const refuse = (field, reason, message = 'Check this answer and try again.') => Object.assign(new HttpError(400, 'bad_request', message), { extra: { field, reason } });
  const notFound = () => new HttpError(404, 'not_found', 'That was not found.');
  // A record the person removed is remembered by a key (record-key.mjs), made with the version in
  // use now and stored with that version. When they add it again, the mark goes whichever version made it.
  const markRemoved = (userId, type, data) => {
    const key = recordKey(type, data);
    if (key) store.suppress(userId, 'record', type, key, RECORD_KEY_VERSION);
  };
  const unmarkRemoved = (userId, type, data) => {
    for (const version of store.suppressedVersions(userId, type)) {
      const key = recordKey(type, data, version);
      if (key) store.unsuppress(userId, 'record', type, key, version);
    }
  };

  // "from sign-up", "from your session on 20 Nov", "you changed this", "from your CV".
  function sourceText(row) {
    if (!row) return null;
    if (row.source === 'form') return 'from sign-up';
    if (row.source === 'person') return 'you changed this';
    if (row.source === 'upload') return 'from your CV';
    if (row.source === 'system') return 'kept by the system';
    const session = row.sessionId ? store.sessionById(row.sessionId) : null;
    const when = session?.startedAt ?? row.updatedAt;
    const day = when ? new Date(when).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: DAY_ZONE }) : '';
    return day ? `from your session on ${day}` : 'from a session';
  }
  const shownField = (def, row) => ({ ...describe(def), value: row ? row.value : null, source: row ? row.source : null, sourceText: sourceText(row), updatedAt: row ? row.updatedAt : null, editable: editable(def) });
  const shownRecord = (r) => ({ id: r.id, type: r.type, data: r.data, source: r.source, sourceText: sourceText(r), updatedAt: r.updatedAt });
  function shownConsents(userId) {
    const out = {};
    for (const [kind, c] of Object.entries(store.consentsOf(userId))) {
      out[kind] = { value: c.value, version: c.version, at: c.at, ...(kind === 'guardian' && c.detail?.name ? { name: c.detail.name } : {}) };
    }
    return out;
  }
  const shownFiles = (userId) => store.filesOf(userId).map(({ id, kind, name, mime, size, createdAt }) => ({ id, kind, name, mime, size, createdAt }));

  function profile(user) {
    const schema = loadSchema();
    const fields = store.getFields(user.id);
    const stages = schema.stages.map((stage) => ({ id: stage.id, name: stage.name, fields: [] }));
    for (const def of schema.fields) {
      if (!isOwnField(def) || def.type === 'consent') continue; // consents have their own part
      const row = def.name === 'email' ? { value: user.email, source: 'form', sessionId: null, updatedAt: user.createdAt } : fields[def.name] ?? null;
      if (!row && (def.requirement === 'System' || def.requirement === 'Built in the game' || FIXED_TYPES.has(def.type))) continue;
      stages.find((s) => s.id === def.stage)?.fields.push(shownField(def, row));
    }
    const records = {};
    const mine = store.recordsOf(user.id);
    for (const type of ownRecordTypes()) {
      const def = fieldOf(type);
      const keys = recordOf(type);
      records[type] = {
        label: def?.label ?? type, stage: def?.stage ?? 0,
        fields: Object.values(keys.fields).filter((k) => k.type !== 'id').map(describe),
        ...(keys.required ? { required: keys.required } : {}), ...(keys.requiredAny ? { requiredAny: keys.requiredAny } : {}),
        items: mine.filter((r) => r.type === type).map(shownRecord),
      };
    }
    // The consents a person can change here, with the sheet's own label and choices, so the page never retypes them.
    const consentChoices = Object.entries(CONSENT_FIELDS).map(([kind, name]) => ({ kind, label: fieldOf(name).label, values: fieldOf(name).values }));
    return { stages, records, consents: shownConsents(user.id), consentChoices, files: shownFiles(user.id) };
  }

  async function bodyOf(req) {
    const data = await readJson(req, BODY_LIMIT);
    if (!isObject(data)) throw new HttpError(400, 'bad_request', 'Send one JSON object.');
    return data;
  }
  const partsOk = (userId) => store.consentsOf(userId).parts_work?.value === 'Yes';

  async function putField(req, res, user) {
    const data = await bodyOf(req);
    const name = typeof data.name === 'string' ? data.name : '';
    const def = fieldOf(name);
    if (!isOwnField(def)) throw refuse(name, 'unknown_field');
    if (data.value === null) { // clear it
      if (def.requirement === 'System' || FIXED_TYPES.has(def.type)) throw refuse(name, 'not_editable');
      if (REQUIRED.has(name)) throw refuse(name, 'required', 'This one is needed. You can change it, but not leave it empty.');
      store.transaction(() => {
        store.clearField(user.id, name);
        store.suppress(user.id, 'field', name); // it stays gone: no summary and no upload fills it in again
      });
      return send(res, 200, { ok: true, field: shownField(def, null) });
    }
    if (OWN_CONSENT.has(name)) throw refuse(name, 'needs_consent', 'This cannot be saved yet.');
    if (!editable(def)) throw refuse(name, 'not_editable');
    if (PARTS_GATED.has(name) && !partsOk(user.id)) throw refuse(name, 'needs_consent', 'Turn on "look at what holds me back" first.');
    const checked = validateField(name, data.value);
    if (!checked.ok) throw refuse(name, checked.reason);
    let guardian = null;
    if (name === 'age_band' && checked.value === UNDER_18 && store.consentsOf(user.id).guardian?.value !== 'Yes') {
      const given = isObject(data.guardian) ? data.guardian : {};
      const named = given.agreed === true && typeof given.name === 'string' ? validateField('guardian_consent', { value: 'Yes', name: given.name }) : { ok: false };
      if (!named.ok || !named.value.name) throw Object.assign(new HttpError(400, 'need_guardian', 'A parent or guardian needs to give their name and agree.'), { extra: { field: 'guardian_consent' } });
      guardian = { name: named.value.name };
    }
    store.transaction(() => {
      if (guardian) store.setConsent(user.id, { kind: 'guardian', value: 'Yes', detail: guardian });
      store.setField(user.id, name, checked.value, { source: 'person' });
      store.unsuppress(user.id, 'field', name); // set again by the person: no longer "cleared"
      if (name === 'linkedin_url') store.setField(user.id, 'has_linkedin', 'Yes', { source: 'person' });
    });
    return send(res, 200, { ok: true, field: shownField(def, store.getFields(user.id)[name]) });
  }

  // A record's data, checked. A link to a task (task_id) must be to a task of this same person.
  function checkedRecord(user, type, data) {
    if (typeof type !== 'string' || SAFETY.has(type) || !recordOf(type)) throw refuse('type', 'unknown_field');
    if (PARTS_GATED.has(type) && !partsOk(user.id)) throw refuse(type, 'needs_consent', 'Turn on "look at what holds me back" first.');
    const checked = validateRecord(type, data);
    if (!checked.ok) throw refuse(type, checked.reason);
    if (Object.hasOwn(checked.value, 'task_id') && !store.recordsOf(user.id, 'tasks').some((r) => r.id === checked.value.task_id)) throw refuse(type, 'unknown_task');
    return checked.value;
  }
  // The person's own record with this id (never a safety note), or a 404.
  function ownRecord(user, id) {
    const found = RECORD_ID.test(id) ? store.recordsOf(user.id).find((r) => r.id === id) : null;
    if (!found || SAFETY.has(found.type)) throw notFound();
    return found;
  }
  async function addRecord(req, res, user) {
    const data = await bodyOf(req);
    const value = checkedRecord(user, data.type, data.data);
    if (store.recordsOf(user.id, data.type).length >= MAX_RECORDS_PER_TYPE) throw new HttpError(409, 'too_many', 'There are too many of these already. Remove one first.');
    const id = store.transaction(() => {
      unmarkRemoved(user.id, data.type, value); // added again by the person
      return store.addRecord(user.id, data.type, value, { source: 'person' });
    });
    return send(res, 201, { ok: true, record: shownRecord(store.recordsOf(user.id, data.type).find((r) => r.id === id)) });
  }
  async function putRecord(req, res, user, id) {
    const found = ownRecord(user, id);
    const data = await bodyOf(req);
    const value = checkedRecord(user, found.type, data.data);
    const saved = store.transaction(() => {
      unmarkRemoved(user.id, found.type, value);
      return store.updateRecord(user.id, id, value, { source: 'person' });
    });
    if (!saved) throw notFound();
    return send(res, 200, { ok: true, record: shownRecord(store.recordsOf(user.id, found.type).find((r) => r.id === id)) });
  }
  function deleteRecord(req, res, user, id) {
    const found = ownRecord(user, id);
    const removed = store.transaction(() => {
      if (!store.deleteRecord(user.id, id)) return false;
      markRemoved(user.id, found.type, found.data); // it stays gone
      return true;
    });
    if (!removed) throw notFound();
    return send(res, 200, { ok: true });
  }

  async function putConsent(req, res, user) {
    const data = await bodyOf(req);
    const field = typeof data.kind === 'string' && Object.hasOwn(CONSENT_FIELDS, data.kind) ? CONSENT_FIELDS[data.kind] : null;
    if (!field) throw refuse('kind', 'not_allowed_value');
    const checked = typeof data.value === 'string' ? validateField(field, data.value) : { ok: false, reason: 'bad_type' };
    if (!checked.ok) throw refuse(field, checked.reason);
    const value = typeof checked.value === 'string' ? checked.value : checked.value.value;
    // What AI replies mean is said in the privacy notice: a yes records which notice it was.
    const notice = data.kind === 'ai' && value === 'Yes' ? { version: CONSENT_VERSIONS.privacy, textSha256: noticeHash('privacy', legalFacts) } : {};
    store.transaction(() => {
      store.setConsent(user.id, { kind: data.kind, value, ...notice });
      // Choosing that part again: what was cleared of it may be filled in by a session again.
      if (data.kind === 'parts_work' && value === 'Yes') for (const name of PARTS_GATED) { store.unsuppress(user.id, 'field', name); store.unsuppress(user.id, 'record', name); }
    });
    if (data.kind === 'ai' && value !== 'Yes') { // no more AI sessions from now: what is open ends
      endLiveFor(user.id, 'consent_withdrawn');
      try { textSessions?.endFor(user.id, 'consent_withdrawn'); } catch { /* the idle sweep ends it */ }
    }
    const offer = data.kind === 'parts_work' && value !== 'Yes' ? { offerDelete: true } : {};
    return send(res, 200, { ok: true, consents: shownConsents(user.id), ...offer });
  }

  // Every stage 3 and stage 4 value and record, and the inner log of a task. Nothing else.
  function deletePartsData(req, res, user) {
    const deleted = store.transaction(() => {
      let fields = 0;
      let records = 0;
      for (const name of Object.keys(store.getFields(user.id))) {
        if (!PARTS_GATED.has(name) || SAFETY.has(name)) continue;
        store.clearField(user.id, name);
        store.suppress(user.id, 'field', name);
        fields += 1;
      }
      for (const r of store.recordsOf(user.id)) {
        if (!PARTS_GATED.has(r.type) || SAFETY.has(r.type)) continue;
        if (!store.deleteRecord(user.id, r.id)) continue;
        markRemoved(user.id, r.type, r.data);
        records += 1;
      }
      return { fields, records };
    });
    return send(res, 200, { ok: true, deleted });
  }

  function exportData(req, res, user) {
    limit(req, 'export', { daily: false });
    const at = validateField('data_export_requested_at', iso());
    if (at.ok) store.setField(user.id, 'data_export_requested_at', at.value, { source: 'system' });
    const all = store.exportUser(user.id);
    if (!all) throw new HttpError(401, 'need_signin', 'Sign in first.');
    const { out_of_scope_flag: outOfScope = null, ...fields } = all.fields;
    const body = {
      about: 'Everything C-Quest holds that is linked to you. Uploaded files are listed here; download each one from Your profile.',
      exportedAt: iso(),
      user: all.user,
      consents: all.consents,
      fields,
      records: all.records.filter((r) => !SAFETY.has(r.type)),
      supportNotes: { about: SUPPORT_ABOUT, notes: all.records.filter((r) => SAFETY.has(r.type)), outOfScope },
      stories: all.stories,
      sessions: all.sessions,
      files: all.files,
      cleared: all.cleared, // what you cleared or removed, so that it is not filled in again: names and times, never the values
    };
    return send(res, 200, `${JSON.stringify(body, null, 2)}\n`, { 'content-disposition': 'attachment; filename="c-quest-data.json"' });
  }

  // The files folder of one person, removed whole. The id is the store's own, and is checked again.
  function removeFiles(userId) {
    if (files) return files.removeUser(userId);
    if (!dataDir || !USER_ID.test(userId)) return undefined;
    return fs.rmSync(path.join(dataDir, 'files', userId), { recursive: true, force: true });
  }

  async function deleteAccount(req, res, user) {
    const data = await bodyOf(req);
    // The owner account stays: it is the one that runs the site and can read the access log.
    if (user.role === 'owner') throw new HttpError(409, 'owner_cannot_delete', 'The owner account cannot be deleted from here. It is the account that runs this site.');
    if (data.confirm !== 'DELETE') throw refuse('confirm', 'required', 'Type DELETE to confirm.');
    // An account with a password is deleted only with that password: a sign-in left open is not
    // enough. Wrong ones are counted, and lock the account, exactly as wrong sign-ins do; a locked
    // account gets the same answer as a wrong password. An account with no password (made through
    // LinkedIn) has nothing to give: the typed word confirms it.
    const hash = store.passwordHashOf(user.id);
    if (hash !== null) {
      if (typeof data.password !== 'string' || data.password === '') throw refuse('password', 'required', 'Enter your password to delete your account.');
      limit(req, 'login', { daily: false });
      let right;
      try {
        right = await verify(data.password, hash);
      } catch (error) {
        if (error?.code === 'busy') throw new HttpError(503, 'busy', 'The server is busy. Try again in a moment.');
        throw error;
      }
      const locked = store.loginLock(user.id, now()) !== null;
      if (!right || locked) {
        if (!locked) store.recordLoginFailure(user.id, now());
        throw new HttpError(403, 'bad_password', "That password didn't work. If you've tried several times, wait 15 minutes and try again.");
      }
      store.clearLoginFailures(user.id);
    }
    // The rows go first, in one transaction. Then whatever that person had open is closed: with the
    // account gone, nothing of the call can be saved again and no summary of it is ever started.
    store.deleteUser(user.id);
    endLiveFor(user.id, 'account_deleted');
    try { textSessions?.endFor(user.id, 'account_deleted'); } catch { /* nothing of theirs is left to end */ }
    try { removeFiles(user.id); } catch { /* the rows are gone; a file left behind is unreadable without them */ }
    res.writeHead(204, { 'cache-control': 'no-store', 'set-cookie': clearCookie({ secure: isHttps(req) }) });
    return res.end();
  }

  const exact = {
    'GET /api/profile': (req, res, user) => send(res, 200, profile(user)),
    'PUT /api/profile/field': putField,
    'POST /api/profile/record': addRecord,
    'PUT /api/consents': putConsent,
    'POST /api/profile/delete-parts-data': deletePartsData,
    'POST /api/export': exportData, // a POST: it writes down that the download was asked for
    'POST /api/account/delete': deleteAccount,
  };
  const PATHS = new Set(Object.keys(exact).map((k) => k.split(' ')[1]));
  const owns = (pathname) => PATHS.has(pathname) || pathname.startsWith('/api/profile/');

  async function handle(req, res, pathname) {
    const user = requireUser(req);
    if (req.method !== 'GET') requireOrigin(req);
    limit(req, 'profile', { daily: false });
    const record = /^\/api\/profile\/record\/([^/]{1,80})$/.exec(pathname);
    if (record) {
      if (req.method === 'PUT') return putRecord(req, res, user, record[1]);
      if (req.method === 'DELETE') return deleteRecord(req, res, user, record[1]);
      return send(res, 405, { error: 'method_not_allowed' });
    }
    const route = exact[`${req.method} ${pathname}`];
    if (route) return route(req, res, user);
    return send(res, PATHS.has(pathname) ? 405 : 404, { error: PATHS.has(pathname) ? 'method_not_allowed' : 'not_found' });
  }

  // True when the path is one of ours (and it has been answered); false for every other path.
  async function route(req, res, pathname) {
    if (!owns(pathname)) return false;
    try {
      await handle(req, res, pathname);
    } catch (error) {
      if (!(error instanceof HttpError) || !error.extra) throw error;
      send(res, error.status, { error: error.code, message: error.message, ...error.extra });
    }
    return true;
  }

  return { route, profile };
}
