// The owner's page, server side. Every route here is for the owner only: the account whose stored
// role is `owner` AND whose email is OWNER_EMAIL (backend.mjs isOwner). Every look at a person's
// data writes one access-log row first: who, what, whose, when, and never any content. Every list
// is paged; there is no route that hands out other people's data in bulk. Nothing here logs content.
import { loadSchema, fieldOf } from './schema.mjs';
import { validateRecord } from './validate.mjs';
import { isOwner } from './backend.mjs';
import { newToken } from '../auth/tokens.mjs';
import { sniff, extractText } from './files.mjs';
import { createWorkGate } from '../auth/limits.mjs';

const BODY_LIMIT = 4000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_PAGE = 1_000_000;
const RESET_TTL_MS = 24 * 60 * 60 * 1000;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FILE_ID = /^[0-9a-f-]{36}$/;
const FILE_TEXT_CHARS = 200_000; // the most of a file's words the owner is sent
const CONSENT_KIND = { consent_terms: 'terms', consent_privacy: 'privacy', consent_ai: 'ai', consent_parts_work: 'parts_work' };

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const whole = (text, { def, min, max }) => {
  const n = /^\d{1,9}$/.test(String(text ?? '')) ? Number(text) : def;
  return Math.min(max, Math.max(min, n));
};

export function createAdminRoutes({
  store, HttpError, readJson, send, limit, requireUser, requireOrigin, ownerEmail, worker, now = Date.now,
  files = null, extract = extractText, sandbox = null, reads = createWorkGate({ max: 2, queue: 4 }), // for a file's words: the same bounded reader as an upload (file-routes.mjs)
}) {
  const notFound = () => new HttpError(404, 'not_found', 'That was not found.');
  const badRequest = (message = 'That was not understood.') => new HttpError(400, 'bad_request', message);

  // { page, limit, offset } from the query: always in range, whatever was sent.
  function paging(query) {
    const size = whole(query.get('limit'), { def: DEFAULT_LIMIT, min: 1, max: MAX_LIMIT });
    const page = whole(query.get('page'), { def: 1, min: 1, max: MAX_PAGE });
    return { page, limit: size, offset: (page - 1) * size };
  }
  const personOf = (id) => (ID.test(id) ? store.userById(id) : null) ?? (() => { throw notFound(); })();
  const sessionOf = (id) => (ID.test(id) ? store.sessionById(id) : null) ?? (() => { throw notFound(); })();
  const looked = (owner, action, targetUserId = null, sessionId = null) => store.logAccess({ actorId: owner.id, action, targetUserId, sessionId });
  const shownSession = (s) => ({ id: s.id, mode: s.mode, channel: s.channel, startedAt: s.startedAt, endedAt: s.endedAt, endReason: s.endReason, summaryStatus: s.summaryStatus, attempts: s.attempts, lastError: s.lastError });
  const shownRecord = (r) => ({ id: r.id, type: r.type, data: r.data, source: r.source, sessionId: r.sessionId, updatedAt: r.updatedAt });

  function users(owner, query) {
    const p = paging(query);
    looked(owner, 'list_users');
    const list = store.usersPage(p).map((u) => {
      const fields = store.getFields(u.id);
      return { id: u.id, firstName: fields.first_name?.value ?? '', ageBand: fields.age_band?.value ?? '', stage: u.stage, lastActiveAt: u.lastActiveAt, openFlags: store.openFlagsOf(u.id) };
    });
    return { users: list, page: p.page, limit: p.limit, total: store.countUsers() };
  }

  // The Essential fields with no value yet, by stage: { "2": ["know_values", ...] }.
  function missingEssential(user) {
    const fields = store.getFields(user.id);
    const consents = store.consentsOf(user.id);
    const types = new Set(store.recordsOf(user.id).map((r) => r.type));
    const out = {};
    for (const def of loadSchema().fields) {
      if (def.requirement !== 'Essential' || def.record) continue;
      const has = def.name === 'email' ? true
        : def.type === 'consent' ? Boolean(consents[CONSENT_KIND[def.name]])
        : def.type === 'record' ? types.has(def.name)
        : Object.hasOwn(fields, def.name);
      if (!has) (out[def.stage] ??= []).push(def.name);
    }
    return out;
  }
  const recordsPageOf = (user, p) => ({ items: store.recordsPage(user.id, p).map(shownRecord), page: p.page, limit: p.limit, total: store.countRecords(user.id) });
  const sessionsPageOf = (user, p) => ({ items: store.sessionsPage(user.id, p).map(shownSession), page: p.page, limit: p.limit, total: store.countSessions(user.id) });

  function person(owner, id) {
    const user = personOf(id);
    looked(owner, 'view_profile', user.id);
    const first = { page: 1, limit: DEFAULT_LIMIT, offset: 0 };
    return {
      user: { id: user.id, email: user.email, role: user.role, stage: user.stage, createdAt: user.createdAt, lastActiveAt: user.lastActiveAt },
      fields: store.getFields(user.id),
      missingEssential: missingEssential(user),
      consents: Object.fromEntries(Object.entries(store.consentsOf(user.id)).map(([kind, c]) => [kind, { value: c.value, version: c.version, at: c.at, ...(c.detail ? { detail: c.detail } : {}) }])),
      files: store.filesOf(user.id).map(({ id: fileId, kind, name, mime, size, createdAt }) => ({ id: fileId, kind, name, mime, size, createdAt })),
      records: recordsPageOf(user, first),
      sessions: sessionsPageOf(user, first),
    };
  }
  function personSessions(owner, id, query) {
    const user = personOf(id);
    looked(owner, 'view_sessions', user.id);
    return sessionsPageOf(user, paging(query));
  }
  function personRecords(owner, id, query) {
    const user = personOf(id);
    looked(owner, 'view_records', user.id);
    return recordsPageOf(user, paging(query));
  }

  function turns(owner, id, query) {
    const session = sessionOf(id);
    const p = paging(query);
    looked(owner, 'view_transcript', session.userId, session.id); // written before anything is read out
    return { session: { ...shownSession(session), userId: session.userId }, turns: store.turnsPage(session.id, p), page: p.page, limit: p.limit, total: store.countTurns(session.id) };
  }

  // The owner's "run again". Only a session that has ended. Its tries start again from nothing, and it
  // goes into the same line as every summary: the model is chosen there for the person whose session
  // it is (summary.mjs modelFor(user)), never for whoever pressed the button.
  function resummarize(owner, id) {
    const session = sessionOf(id);
    if (session.endedAt === null) throw new HttpError(409, 'not_ended', 'That session has not ended yet.');
    looked(owner, 'rerun_summary', session.userId, session.id);
    store.markSummary(session.id, 'pending', { attempts: 0 });
    worker.enqueue(session.id, { force: true });
    return { ok: true, summaryStatus: 'pending' };
  }

  async function flagStatus(owner, id, req) {
    const found = ID.test(id) ? store.recordById(id) : null;
    if (!found || found.type !== 'support_flags') throw notFound();
    const body = await readJson(req, BODY_LIMIT);
    if (!isObject(body) || typeof body.status !== 'string' || Object.keys(body).some((k) => k !== 'status' && k !== 'responder')) throw badRequest();
    const checked = validateRecord('support_flags', { ...found.data, status: body.status, ...(body.responder === undefined ? {} : { responder: body.responder }) });
    if (!checked.ok) throw badRequest('That status is not one of the choices.');
    looked(owner, 'update_flag', found.userId);
    store.updateRecord(found.userId, found.id, checked.value, { source: found.source });
    return { ok: true, record: shownRecord(store.recordById(found.id)) };
  }

  // A one-time link the owner hands to the person. The token is in the fragment (after #), which a
  // browser never sends to a server, so it reaches no log. Only its hash is stored. A new link
  // replaces any older one.
  function resetLink(owner, id, req) {
    const user = personOf(id);
    looked(owner, 'make_reset_link', user.id);
    const { token, hash } = newToken();
    const expiresAt = new Date(now() + RESET_TTL_MS).toISOString();
    store.transaction(() => {
      store.deleteTokensOf(user.id, 'reset');
      store.addToken({ userId: user.id, hash, kind: 'reset', expiresAt });
    });
    const origin = new URL(req.headers.origin).origin; // this site's own: requireOrigin has checked it
    return { url: `${origin}/account/reset.html#${token}`, expiresAt };
  }

  // The words of a person's uploaded file, as plain text. The owner is never given the file itself
  // (not here, not anywhere): a Word file or a PDF made to do something when it is opened is then
  // only ever opened by the person who made it. The text is read out again each time, by the same
  // bounded reader as an upload; no model is asked. The look is logged first.
  async function fileText(owner, id, res) {
    const file = FILE_ID.test(id) ? store.fileById(id) : null;
    if (!file) throw notFound();
    if (!files) throw new HttpError(503, 'not_configured', 'File upload is not set up on this server yet.');
    looked(owner, 'view_file_text', file.userId);
    let read;
    try {
      const bytes = files.read(file.path);
      const type = sniff(bytes);
      if (!type) throw notFound();
      read = await reads.run(() => extract(bytes, type, { sandbox }));
    } catch (error) {
      if (error?.code === 'busy') throw new HttpError(503, 'busy', 'The server is busy reading other files. Try again in a moment.');
      throw error instanceof HttpError ? error : notFound();
    }
    if (!Array.isArray(read?.paragraphs)) throw new HttpError(422, 'unreadable', 'No text could be read from this file.');
    // Plain text and nothing else: control characters and the marks that reorder or hide text are dropped.
    const text = read.paragraphs.join('\n\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').slice(0, FILE_TEXT_CHARS);
    const body = Buffer.from(`${text}\n`, 'utf8');
    res.writeHead(200, {
      'content-type': 'text/plain; charset=utf-8', 'content-length': body.length, 'content-disposition': `attachment; filename="${file.kind === 'linkedin' ? 'linkedin' : 'cv'}.txt"`,
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox",
    });
    return res.end(body);
  }

  function accessLog(query) {
    const p = paging(query);
    return { entries: store.accessLogPage(p), page: p.page, limit: p.limit, total: store.countAccessLog() };
  }

  async function handle(req, res, pathname, query) {
    const user = requireUser(req);
    if (!isOwner(user, ownerEmail)) throw new HttpError(403, 'not_owner', 'Only the person who runs this site can see this.');
    if (req.method !== 'GET') requireOrigin(req);
    limit(req, 'admin', { daily: false });
    const at = (pattern) => pattern.exec(pathname);
    const get = req.method === 'GET';
    let m;
    if (get && pathname === '/api/admin/users') return send(res, 200, users(user, query));
    if (get && pathname === '/api/admin/access-log') return send(res, 200, accessLog(query));
    if (get && (m = at(/^\/api\/admin\/users\/([^/]{1,80})$/))) return send(res, 200, person(user, m[1]));
    if (get && (m = at(/^\/api\/admin\/users\/([^/]{1,80})\/sessions$/))) return send(res, 200, personSessions(user, m[1], query));
    if (get && (m = at(/^\/api\/admin\/users\/([^/]{1,80})\/records$/))) return send(res, 200, personRecords(user, m[1], query));
    if (get && (m = at(/^\/api\/admin\/files\/([^/]{1,80})\/text$/))) return fileText(user, m[1], res);
    if (get && (m = at(/^\/api\/admin\/sessions\/([^/]{1,80})\/turns$/))) return send(res, 200, turns(user, m[1], query));
    if (req.method === 'POST' && (m = at(/^\/api\/admin\/sessions\/([^/]{1,80})\/resummarize$/))) return send(res, 200, resummarize(user, m[1]));
    if (req.method === 'PUT' && (m = at(/^\/api\/admin\/records\/([^/]{1,80})\/status$/))) return send(res, 200, await flagStatus(user, m[1], req));
    if (req.method === 'POST' && (m = at(/^\/api\/admin\/users\/([^/]{1,80})\/reset-link$/))) return send(res, 200, resetLink(user, m[1], req));
    return send(res, 404, { error: 'not_found' });
  }

  // True when the path is one of ours (and it has been answered); false for every other path.
  async function route(req, res, pathname, query = new URLSearchParams()) {
    if (!pathname.startsWith('/api/admin/')) return false;
    await handle(req, res, pathname, query);
    return true;
  }

  return { route };
}
