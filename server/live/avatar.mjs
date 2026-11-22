// Client for the local avatar-service HTTP API. Request bodies and text are never logged.
import fs from 'node:fs';

export class AvatarError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'AvatarError';
    this.code = code;
    this.status = status;
  }
}

const EMOTIONS = ['neutral', 'warm', 'happy', 'concerned', 'surprised'];
const DEFAULT_TIMEOUT_MS = 5000;
const OFFER_TIMEOUT_MS = 10000;

export function parseEmoMap(str) {
  const map = Object.fromEntries(EMOTIONS.map((e) => [e, 4]));
  for (const part of String(str ?? '').split(',')) {
    const [k, v] = part.split(':').map((s) => s.trim());
    if (EMOTIONS.includes(k) && /^[0-7]$/.test(v ?? '')) map[k] = Number(v); // the avatar's 8 expressions, 0 to 7
  }
  return map;
}

// The guide's speech speed per mood. These are absolute speeds, sent with every live /say, so they override the `speed` in
// avatars.json (which applies only when no speed is sent). AVATAR_SPEED_MAP overrides any of them, in the same
// name:number format as AVATAR_EMO_MAP; a value outside 0.8..1.3 (what the avatar accepts) is ignored.
export const SPEEDS = Object.freeze({ neutral: 1.08, warm: 1.08, happy: 1.12, concerned: 1.02, surprised: 1.12 });

export function parseSpeedMap(str) {
  const map = { ...SPEEDS };
  for (const part of String(str ?? '').split(',')) {
    const [k, v] = part.split(':').map((s) => s.trim());
    const n = /^\d+(\.\d+)?$/.test(v ?? '') ? Number(v) : NaN;
    if (EMOTIONS.includes(k) && n >= 0.8 && n <= 1.3) map[k] = n;
  }
  return map;
}

// Each guide's pace: the mood speeds above are tuned for a guide whose own speed is 1.08 (BASE_SPEED). A guide's are
// scaled by their own speed over that (Kim, 1.05: about 0.99 to 1.09). At 1.08 they come back unchanged; a missing or
// impossible speed changes nothing. The session still keeps every speed inside what the avatar accepts.
export const BASE_SPEED = 1.08;
export function scaleSpeedMap(map, speed) {
  if (typeof speed !== 'number' || !(speed >= 0.5 && speed <= 2)) return { ...map };
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, Math.round((v * speed / BASE_SPEED) * 1000) / 1000]));
}

// live/avatars.json, the avatar service's own list (it is mounted into its container): each avatar's portrait file
// and default speed, as { id: { image, speed } }. Anything unreadable is left out; a missing file gives {}.
const AVATAR_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const IMAGE = /^[\w-]+\.(png|jpe?g)$/i;
export function readAvatarsFile(file) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, a] of Object.entries(raw)) {
    if (!AVATAR_KEY.test(id) || !a || typeof a !== 'object') continue;
    out[id] = { image: typeof a.image === 'string' && IMAGE.test(a.image) ? a.image : '', speed: typeof a.speed === 'number' && Number.isFinite(a.speed) ? a.speed : undefined };
  }
  return out;
}

export function createAvatar({ baseUrl, token, name, timeouts = {} }) {
  if (typeof baseUrl !== 'string' || !baseUrl.trim()) throw new Error('createAvatar: baseUrl is required');
  const base = baseUrl.trim().replace(/\/+$/, '');
  const defaultMs = timeouts.default ?? DEFAULT_TIMEOUT_MS;
  const offerMs = timeouts.offer ?? OFFER_TIMEOUT_MS;

  // readBody: true when the caller uses the result; false when the body is ignored.
  async function call(method, path, body, { timeoutMs = defaultMs, readBody = true } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const signal = AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch {
      throw new AvatarError('unreachable', 'avatar service unreachable', 0);
    }
    if (res.ok && !readBody) {
      res.body?.cancel().catch(() => {});
      return null;
    }
    let text;
    try {
      text = await res.text();
    } catch {
      throw new AvatarError('unreachable', 'avatar service unreachable', 0);
    }
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (!res.ok) {
      const code = data?.error?.code || 'error';
      throw new AvatarError(code, data?.error?.message || `avatar service returned ${res.status}`, res.status);
    }
    if (data === null || typeof data !== 'object') {
      throw new AvatarError('bad_response', 'avatar service sent an unreadable response', res.status);
    }
    return data;
  }

  const sid = (id) => encodeURIComponent(id);
  const ignore = { readBody: false };

  return {
    // avatarId: which portrait (an id from listAvatars); none: the server's own default (AVATAR_NAME, or the service's first)
    createSession: (avatarId) => call('POST', '/v1/sessions', { avatar: avatarId ?? name }),
    // the avatars the service has: [{ id, name, image, voice, emo, speed }]
    async listAvatars() {
      const data = await call('GET', '/v1/avatars');
      return Array.isArray(data.avatars) ? data.avatars.filter((a) => a && typeof a.id === 'string') : [];
    },
    offer: (id, sdp) => call('POST', `/v1/sessions/${sid(id)}/offer`, { type: 'offer', sdp }, { timeoutMs: offerMs }),
    // opts.speed: speech speed (the service accepts 0.8 to 1.3); sent only when given.
    say: (id, text, emo, opts = {}) => call('POST', `/v1/sessions/${sid(id)}/say`,
      opts.speed === undefined ? { text, emo } : { text, emo, speed: opts.speed }),
    async stop(id) {
      await call('POST', `/v1/sessions/${sid(id)}/stop`, {}, ignore);
    },
    async state(id, state) {
      await call('POST', `/v1/sessions/${sid(id)}/state`, { state }, ignore);
    },
    async close(id) {
      await call('DELETE', `/v1/sessions/${sid(id)}`, undefined, ignore);
    },
    // /health is not a /v1 call: no Authorization header.
    async health() {
      try {
        const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(defaultMs) });
        res.body?.cancel().catch(() => {});
        return res.status === 200;
      } catch {
        return false;
      }
    },
  };
}
