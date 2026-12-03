// Her eight AI tasks, asked for by the journey's pages (the server plan, part 3).
//   POST /api/guide { task, data } -> 200 { text }
//     401 signed out · 403 another site, or no_ai_consent · 400 a task or answers it does not take
//     503 not_configured (nothing may answer this person) or busy · 429 guide_limit (their day's worth) · 502 guide_failed
// Who answers is the rule for every reply (profile/backend.mjs): the owner's subscription for the owner only, the API
// key for everyone else. Nothing asked or answered is kept or logged: it is made, sent and forgotten. A day's count
// per person is held in memory only (it starts again with the server; the day is the server's, by UTC). One person is
// answered one at a time, and a try counts from the moment the model is started for them.
import { TASKS, checkData, wording, tidy } from './tasks.mjs';

const BODY_LIMIT = 40_000;
const SCHEMA = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createGuideRoutes({ HttpError, readJson, send, limit, requireUser, requireOrigin, mayTalk, modelFor, gate, perDay = 40, now = Date.now }) {
  const used = new Map();     // user id -> { day, n }
  const asking = new Set();   // the people being answered now: one at a time each, so nobody holds every place in the queue
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const countOf = (id) => { const row = used.get(id); return row && row.day === today() ? row.n : 0; };
  const count = (id, by) => { const n = Math.max(0, countOf(id) + by); if (n) used.set(id, { day: today(), n }); else used.delete(id); };
  // yesterday's counts are let go, so the table is never more than a day's people
  const sweep = setInterval(() => { for (const [id, row] of used) if (row.day !== today()) used.delete(id); }, 60 * 60 * 1000);
  sweep.unref?.();

  async function answer(res, user, body) {
    const refusal = mayTalk(user);
    if (refusal) throw new HttpError(refusal.code === 'no_ai_consent' ? 403 : 503, refusal.code, refusal.code === 'no_ai_consent' ? 'You turned off AI replies. Turn them back on in Your profile to use this.' : 'The AI guide is not available for this account yet.');
    if (!isObject(body) || !checkData(body.task, body.data)) throw new HttpError(400, 'bad_request', 'That could not be asked.');
    if (asking.has(user.id)) throw new HttpError(503, 'busy', 'The AI guide is busy. Try again in a moment.');
    if (countOf(user.id) >= perDay) throw new HttpError(429, 'guide_limit', 'That’s today’s AI help used up. It comes back tomorrow.');
    count(user.id, 1);   // taken before the model runs, so two at once cannot both be the last
    asking.add(user.id);
    const stop = new AbortController();
    const gone = () => { if (!res.writableEnded) stop.abort(); };   // they left before the answer: the model is stopped
    res.once('close', gone);
    if (res.destroyed || res.socket?.destroyed) stop.abort();   // they had gone before we listened
    let ran = false;   // the model was started for them: from then on the try is one of their day's, whatever came of it
    try {
      const { system, user: message } = wording(body.task, body.data);
      const out = await gate.run(() => {
        if (stop.signal.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
        const model = modelFor(user);   // not_configured is thrown here, before anything runs
        ran = true;
        return model.json({ system, user: message, schema: SCHEMA, signal: stop.signal });
      });
      const text = tidy(out?.text);
      if (!text) throw Object.assign(new Error('empty'), { code: 'bad_output' });
      return text;
    } catch (error) {
      if (!ran) count(user.id, -1);   // it never ran for them (the queue was full, they had gone, nothing may answer them)
      if (error?.code === 'busy') throw new HttpError(503, 'busy', 'The AI guide is busy. Try again in a moment.');
      if (error?.code === 'not_configured') throw new HttpError(503, 'not_configured', 'The AI guide is not available for this account yet.');
      throw new HttpError(502, 'guide_failed', 'The AI guide could not help just now. You can carry on without it.');
    } finally {
      asking.delete(user.id);
      res.off('close', gone);
    }
  }

  // True when the path is ours (and it has been answered).
  async function route(req, res, pathname) {
    if (pathname !== '/api/guide') return false;
    const user = requireUser(req);
    if (req.method !== 'POST') { send(res, 405, { error: 'method_not_allowed' }); return true; }
    requireOrigin(req);
    limit(req, 'guide', { daily: false });
    const body = await readJson(req, BODY_LIMIT);
    send(res, 200, { text: await answer(res, user, body) });
    return true;
  }
  return { route, tasks: Object.keys(TASKS) };
}
