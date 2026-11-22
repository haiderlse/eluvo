// The page's story and free chat, kept on the server for the signed-in person (one C-Quest story and one free chat
// each; there is one AI professional, so nothing here depends on who the guide is).
//   GET  /api/story             { quest: { started, turns, state }, free: { turns, state } }: the last 24 turns of each
//   POST /api/story/reset       "Start over": the story is closed and the next call begins a fresh one
//   POST /api/story/clear-free  "Clear free chat": the same for the free chat
//   POST /api/story/import      { turns, state }: a story saved in the browser, brought into the account, once
// One import per account, decided here and not by the page: it is refused (409) once the account is marked as having
// brought one in (users.imported_at), or has any C-Quest session at all. "Start over" opens neither again. It ends as
// a session to be summarised, which costs a model call, so it is one of the person's model reads for the day
// (EXTRACTIONS_PER_DAY, the count an uploaded file uses) and counts toward the day's total.
// Closing a story removes nothing: its sessions and turns stay the person's (their download has them, and their
// profile was built from them); only the page's history starts again. A call that is open when its story is closed
// carries on in the fresh one (recorder.mjs follows the story). Every query is for the signed-in person's own id.
// Nothing here logs anything.
import { spokenText, mergeStoryState } from './story.mjs';

const PAGE_TURNS = 24; // what the page shows and sends back as history
const MAX_IMPORT_TURNS = 60;
const MAX_TURN_CHARS = 2500;
const IMPORT_BODY_LIMIT = 700_000; // 60 turns of 2500 characters, as JSON, with room for the state

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// The turns of a browser's saved story that are worth keeping: the person's and the guide's lines only, each with
// words and not over-long, the guide's without its markers. The last 60.
export function cleanImportTurns(turns) {
  if (!Array.isArray(turns)) return [];
  const out = [];
  for (const t of turns) {
    if (!isObject(t) || (t.role !== 'user' && t.role !== 'assistant') || typeof t.content !== 'string' || t.content.length > MAX_TURN_CHARS) continue;
    const text = (t.role === 'assistant' ? spokenText(t.content) : t.content).trim();
    if (text) out.push({ role: t.role, text });
  }
  return out.slice(-MAX_IMPORT_TURNS);
}

export function createStoryRoutes({ store, HttpError, readJson, send, limit, requireUser, requireOrigin, onEnded = () => {}, extractionsPerDay = 5, now = Date.now }) {
  const shown = (userId, kind) => {
    const story = store.currentStory(userId, kind);
    return { turns: store.storyTurns(story.id, PAGE_TURNS), state: story.state };
  };
  function story(user) {
    const quest = shown(user.id, 'quest');
    return { quest: { started: quest.turns.length > 0, ...quest }, free: shown(user.id, 'free') };
  }

  async function importStory(req, user) {
    const data = await readJson(req, IMPORT_BODY_LIMIT);
    const turns = cleanImportTurns(isObject(data) ? data.turns : null);
    if (!turns.length) throw new HttpError(400, 'bad_request', 'There was no story to bring in.');
    let sessionId = null;
    const today = `${new Date(now()).toISOString().slice(0, 10)}T00:00:00.000Z`;
    const taken = store.transaction(() => {
      if (store.importedAt(user.id) !== null || store.hasSession(user.id, 'quest')) return 'exists';
      if (store.claimExtraction(user.id, { since: today, max: extractionsPerDay }) === null) return 'limit';
      const current = store.currentStory(user.id, 'quest');
      sessionId = store.openSession({ userId: user.id, mode: 'quest', channel: 'import', persona: null, storyId: current.id });
      for (const t of turns) store.addTurn(sessionId, t.role, t.text);
      const state = mergeStoryState(current.state, isObject(data.state) ? data.state : null, 'quest');
      store.saveStoryState(current.id, state);
      store.setSessionState(sessionId, state);
      store.endSession(sessionId, 'imported');
      store.markImported(user.id);
      return 'ok';
    });
    if (taken === 'exists') throw new HttpError(409, 'story_exists', 'Your account already has a story, so the saved one was not brought in.');
    if (taken === 'limit') throw new HttpError(429, 'daily_limit', 'We have read as much as we can for you today. Bring your story in tomorrow.');
    try { onEnded(sessionId); } catch { /* the summary's own problem: the session waits for the next sweep */ }
    return { ok: true, turns: turns.length };
  }

  const POSTS = new Set(['/api/story/reset', '/api/story/clear-free', '/api/story/import']);
  async function handle(req, res, pathname) {
    const user = requireUser(req);
    if (pathname === '/api/story') {
      if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
      limit(req, 'profile', { daily: false });
      return send(res, 200, story(user));
    }
    if (!POSTS.has(pathname)) return send(res, 404, { error: 'not_found' });
    if (req.method !== 'POST') return send(res, 405, { error: 'method_not_allowed' });
    requireOrigin(req);
    limit(req, 'profile', { daily: pathname === '/api/story/import' });
    if (pathname === '/api/story/import') return send(res, 201, await importStory(req, user));
    store.closeStory(user.id, pathname === '/api/story/reset' ? 'quest' : 'free');
    return send(res, 200, { ok: true });
  }

  // True when the path is one of ours (and it has been answered); false for every other path.
  async function route(req, res, pathname) {
    if (pathname !== '/api/story' && !pathname.startsWith('/api/story/')) return false;
    await handle(req, res, pathname);
    return true;
  }

  return { route, story };
}
