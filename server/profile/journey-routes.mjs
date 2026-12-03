// The journey (her eight areas) kept on the server for the signed-in person (the server plan, part 1).
//   GET /api/journey          { areas: { pp: { data, rev, updatedAt }, … } }: every area they have saved
//   PUT /api/journey/:area    { rev, data }: save on top of revision `rev` (0 when there is none yet) -> { rev, updatedAt }
//                             409 { error: 'conflict', current }: it started from an older copy (another device saved
//                             since). Nothing is changed; `current` is what is there now, for the person to choose.
// A save is checked with the app's own rule for what an account may keep (journey/store.mjs savable, against the
// area's definition): no key the app does not use, text no longer than its boxes take, and a size an area could reach. Every query is for the signed-in person's own id. Nothing here
// logs what was saved.
import { savable } from '../../journey/store.mjs';
import { DEFS } from '../../journey/areas.mjs';

const BODY_LIMIT = 1_500_000;   // the Roadmap with a hundred jobs, each with a pasted ad and a tailored result, as JSON (journey/store.mjs MOST_SHEET)
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function createJourneyRoutes({ store, HttpError, readJson, send, limit, requireUser, requireOrigin }) {
  function all(user) {
    return { areas: Object.fromEntries(store.journeyOf(user.id).map(({ area, ...rest }) => [area, rest])) };
  }

  async function save(req, user, area) {
    const body = await readJson(req, BODY_LIMIT);
    if (!isObject(body) || !Number.isInteger(body.rev) || body.rev < 0) throw new HttpError(400, 'bad_request', 'That could not be saved.');
    if (!savable(body.data, DEFS[area])) throw new HttpError(400, 'bad_area', 'That could not be saved.');
    const done = store.saveJourneyArea(user.id, area, body.data, body.rev);
    return done.ok ? { status: 200, body: { rev: done.rev, updatedAt: done.updatedAt } } : { status: 409, body: { error: 'conflict', current: done.current && { data: done.current.data, rev: done.current.rev, updatedAt: done.current.updatedAt } } };
  }

  async function handle(req, res, pathname) {
    const user = requireUser(req);
    if (pathname === '/api/journey') {
      if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' });
      limit(req, 'profile', { daily: false });
      return send(res, 200, all(user));
    }
    const area = pathname.slice('/api/journey/'.length);
    if (!Object.hasOwn(DEFS, area)) return send(res, 404, { error: 'not_found' });
    if (req.method !== 'PUT') return send(res, 405, { error: 'method_not_allowed' });
    requireOrigin(req);
    limit(req, 'journey', { daily: false });
    const out = await save(req, user, area);
    return send(res, out.status, out.body);
  }

  // True when the path is one of ours (and it has been answered); false for every other path.
  async function route(req, res, pathname) {
    if (pathname !== '/api/journey' && !pathname.startsWith('/api/journey/')) return false;
    await handle(req, res, pathname);
    return true;
  }
  return { route };
}
