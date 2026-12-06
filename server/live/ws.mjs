// The live-call WebSocket at /api/live. One live session per server process.
// Never logs or stores audio, frames, transcripts or reply text.
import { randomUUID } from 'node:crypto';
import { momentLine, modeOf } from './moment.mjs';
import { WebSocketServer } from 'ws';
import { createLiveSession } from './session.mjs';
import { stats } from './stats.mjs';
import { inspectWav } from './wav.mjs';
import { isLocal, isLocalRequest } from './access.mjs';
import { isMode, isPersona } from './brain.mjs';

export { isLocal, isLocalRequest };

const MAX_PAYLOAD = 3_000_000;
const AUTH_DEADLINE_MS = 5000;
const PING_MS = 15000;
const MAX_CALL_MS = 30 * 60 * 1000;
const MAX_VAD_MS = 5000;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MAX_TEXT = 300; // a tapped reply
const MAX_TYPED = 1000; // a typed message (the call's text box): turn_text with typed: true
const PACES = new Set(['slow', 'normal']);
const DEFAULT_PERSONA = 'kim'; // the site has one AI professional
const REVOKE_MS = 250; // a revoked socket that has not closed by then is cut off
const SWITCH_GAP_MS = 5000; // a mode switch at most once in this long, per call
const TYPES = new Set(['auth', 'start', 'hello', 'turn', 'turn_text', 'interrupt', 'speech_start', 'pause', 'spoke', 'done_speaking',
  'repeat', 'pace', 'pause_call', 'resume_call', 'mode', 'nudge', 'dropped']);
// Why the page stopped the guide (interrupt): barge (the person's real speech over the guide's voice, counted), merge (a
// sentence that goes on joins the last turn), and the rest. Why the page dropped a clip without sending it (dropped).
const STOP_WHYS = new Set(['barge', 'speech', 'merge', 'turn', 'tap', 'pause', 'switch']);
const DROP_REASONS = new Set(['too_short', 'ignored_noise', 'paused', 'background', 'unheard']);
// A dropped clip's numbers from the page (never audio or text): which rule dropped it, the segment's length, its frames
// the detector scored 0.5 or more and 0.35 or more, its peak, whether the guide was audible, owed or quiet, and the
// segment's speech level and the room's background level (dBFS, rounded). Only known words and in-range numbers reach
// the log line; anything else is left out.
const DROP_PATHS = new Set(['misfire', 'short_clip', 'not_wanted', 'level', 'no_segment']);
const DROP_GUIDE = new Set(['audible', 'owed', 'quiet']);
function dropDiag(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return '';
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  const parts = [];
  if (DROP_PATHS.has(d.path)) parts.push(`path=${d.path}`);
  if (int(d.lenMs, 600000)) parts.push(`len_ms=${d.lenMs}`);
  if (int(d.n50, 20000)) parts.push(`n50=${d.n50}`);
  if (int(d.n35, 20000)) parts.push(`n35=${d.n35}`);
  if (typeof d.peak === 'number' && d.peak >= 0 && d.peak <= 1) parts.push(`peak=${Math.round(d.peak * 100) / 100}`);
  if (DROP_GUIDE.has(d.guide)) parts.push(`guide=${d.guide}`);
  const dbfs = (v) => typeof v === 'number' && v >= -120 && v <= 0;
  if (dbfs(d.db)) parts.push(`db=${Math.round(d.db)}`);
  if (dbfs(d.bg)) parts.push(`bg=${Math.round(d.bg)}`);
  return parts.length ? ' ' + parts.join(' ') : '';
}
const MAX_DROP_LINES = 200; // per call: the counts go on, the console lines stop
// LIVE_NUDGE_MS: how long the person can stay silent after the guide has finished before a check-in, 0 for never
const NUDGE_MS = 5000;
export function parseNudgeMs(v) {
  const s = String(v ?? '').trim();
  if (!/^\d{1,5}$/.test(s)) return NUDGE_MS;
  const n = Number(s);
  return n <= 60000 ? n : NUDGE_MS;
}
const BUSY_MESSAGE = 'Kim is with someone right now. Try again in a few minutes.';
const SIGNED_OUT_MESSAGE = 'You are signed out. Sign in to carry on.';

// What a person typed or tapped, as plain text: control characters (C0, C1) and line or paragraph separators become
// spaces before it is used, so a message can never start a line of its own ("\nKim: ...") in what the brain reads.
const NOT_PLAIN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
export const plainText = (s) => String(s).replace(NOT_PLAIN, ' ');

const logError = (err) => console.error('[live] handler error:', err?.name, err?.code || '');

class BadRequest extends Error {}
const bad = (why) => new BadRequest(why);

function b64(value, { required }) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string' || !value || !BASE64.test(value)) throw bad('bad base64');
  return value;
}

// deps: { origins, limitWindow(req, kind) (per-visitor window only, no daily count), countTurn() (daily count),
//         checkCode(req, code) -> 'ok' | 'none' | 'wrong' | 'limited' (the server's one access-code check),
//         cleanState, cleanHistory, transcribe(buf,'audio/wav'), createBrain({ persona, mode }), avatar, emoMap,
//         claimSession(id), releaseSession(id), avatarOf(id) (the persona a video session was made for), isLive(),
//         speedMapFor?(persona) (that guide's speed per mood; none: the session's own default), authMs?, pingMs?,
//         maxCallMs?, switchMs? }
// Optional, for accounts (absent: exactly as above):
//   originOk?(req) -> boolean   replaces the origin rule below at the upgrade (a missing Origin can be refused);
//   userOf?(req) -> user | null the signed-in person, asked after the origin check; with null the socket is opened,
//     sent { type: 'error', code: 'need_signin' } and closed, with no work done for it (turnAway);
//   canTalk?(user) -> null | { code, message }   asked in start: a refusal ends the call, and closes and releases the
//     video session that was made for it; asked again at a mode switch, where a refusal also ends the call;
//   createBrain({ persona, mode, user })   also gets the person;
//   createBrain({ …, moment })   the MOMENT: line, when the call was started from a step of the journey (live/moment.mjs);
//   record?({ user, mode, persona }) -> { observe(msg), mergeStop?(), merge?(), typed?(), expect?(), cancelMerge?(), end(reason) }   made in
//     start after the brain: it sees every message the session sends, after the page has been sent it, is told when the page stops the guide for a
//     merge (mergeStop), when an accepted turn replaces the one before it (merge) or was typed or tapped (typed), and when a turn is refused before it
//     reached the session (cancelMerge), and is ended with the reason the call closed (cap, heartbeat, ended: the page
//     closed it, or dropped).
// start: { avatarSessionId, mode: 'quest' (default) | 'free', avatar: 'kim' (the one AI professional, and the default) }. A call keeps its persona;
// its mode can change with { type: 'mode', value, state, history, frame }.
// One line of counts when a call ends: numbers and reason names only.
function callLine(c) {
  const why = Object.keys(c.noReply).sort().map((k) => `${k}:${c.noReply[k]}`).join(',');
  const over = `empty:${c.turnOverVoice.empty},words:${c.turnOverVoice.words}`;
  return `[live] call turns=${c.turns} barge_ins=${c.bargeIns} barge_empty=${c.bargeEmpty} barge_echo=${c.bargeEcho} turn_over_voice=${over} nudges=${c.nudges} missed=${c.missed} rescued=${c.rescued} no_reply=${why || 'none'}`;
}

export function attachLive(server, deps) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
  let active = false; // only one live session per server process
  // The open sockets of each signed-in person, so they can be closed when that person signs out, deletes their
  // account or withdraws consent to AI replies (closeUser).
  const socketsOf = new Map(); // user id -> Set of { end(why) }

  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    if (deps.origins.includes('*') || deps.origins.includes(origin)) return true;
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  }

  function reject(socket, status, text) {
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    let pathname;
    try {
      ({ pathname } = new URL(req.url, 'http://localhost'));
    } catch {
      return reject(socket, 400, 'Bad Request');
    }
    if (!deps.isLive() || pathname !== '/api/live') return reject(socket, 404, 'Not Found');
    if (!(deps.originOk ? deps.originOk(req) : originAllowed(req))) return reject(socket, 403, 'Forbidden');
    if (deps.allowed && !deps.allowed(req)) return reject(socket, 401, 'Unauthorized'); // no access code and not this computer itself
    let user;
    if (deps.userOf) {
      try {
        user = deps.userOf(req);
      } catch (err) {
        logError(err);
        return reject(socket, 500, 'Internal Server Error');
      }
    }
    try {
      deps.limitWindow(req, 'live'); // before auth only the per-IP window applies, so strangers cannot drain the daily budget
    } catch {
      return reject(socket, 429, 'Too Many Requests');
    }
    // accounts are on and nobody is signed in: the socket is opened only to say so
    if (deps.userOf && !user) return wss.handleUpgrade(req, socket, head, (ws) => turnAway(ws));
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, req, user));
  });

  // A signed-out socket. A browser tells its page nothing about a refused upgrade, so the upgrade is accepted, the
  // page is told need_signin (it shows the sign-in prompt), and the socket is closed. It is never a call: nothing
  // it sends is handled, no timer, brain, video session or saving is made for it, so there is nothing to let go.
  function turnAway(ws) {
    ws.on('error', () => {});
    ws.on('message', () => {});
    ws.send(JSON.stringify({ type: 'error', code: 'need_signin', message: SIGNED_OUT_MESSAGE }), () => ws.close(1000, 'signed_out'));
    setTimeout(() => { if (ws.readyState !== ws.CLOSED) ws.terminate(); }, deps.revokeMs ?? REVOKE_MS).unref();
  }

  function onConnection(ws, req, user) {
    let revoked = false; // this socket was shut from the server's side: nothing more is sent, and nothing it sends is handled
    const send = (msg) => { if (!revoked && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
    const fail = (code, message) => send({ type: 'error', code, message });
    let authed = false;
    let session = null;
    let sessionId = null;
    let holding = false; // this socket owns the single live slot
    let lastTurnId = null;
    let unlogged = null; // the turn whose timing line is not printed yet
    let greeted = false;
    let mode = 'quest'; // C-Quest or free chat: which rules the brain has, and which greeting
    let persona = DEFAULT_PERSONA;
    let lastSwitch = -Infinity;
    let recorder = null; // saves the call for the signed-in person (deps.record)
    let endReason = null; // why the server itself closed the call: cap or heartbeat
    // Shuts this socket now, for good: the page is told why, and from that moment nothing it sends is handled. The work
    // in progress is stopped and the live slot, the video session and the saving are let go at once, without waiting
    // for the page to answer the close. A page that never answers is cut off after a moment.
    function revoke(why, code, message, last) {
      if (revoked) return;
      endReason = why;
      fail(code, message);
      if (last) send(last);
      revoked = true;
      release(1000);
      ws.close(1000, why === 'refused' ? 'refused' : 'signed_out');
      setTimeout(() => { if (ws.readyState !== ws.CLOSED) ws.terminate(); }, deps.revokeMs ?? REVOKE_MS).unref();
    }
    // Closes this socket from outside the call (closeUser): the call is saved with the reason.
    const entry = { end(why) { revoke(why, 'need_signin', SIGNED_OUT_MESSAGE); } };
    if (user?.id !== undefined) {
      if (!socketsOf.has(user.id)) socketsOf.set(user.id, new Set());
      socketsOf.get(user.id).add(entry);
    }
    // the MOMENT: line of a call started from a step of the journey (live/moment.mjs), and the kind of call it belongs
    // to: the other kind is not told of it. Never logged.
    let moment = '', momentMode = null;
    const brainFor = (who, want) => deps.createBrain({ persona: who, mode: want, ...(user ? { user } : {}), ...(moment && want === momentMode ? { moment } : {}) });
    // Saving never delays or breaks the call. Whatever the recorder is told waits in a line and is handed over after
    // the messages of this moment have gone to the page, in the order it happened; an error there is only logged.
    const jobs = [];
    let jobsDue = null;
    const runJobs = () => {
      if (jobsDue) clearImmediate(jobsDue);
      jobsDue = null;
      while (jobs.length) {
        try { jobs.shift()(); } catch (err) { logError(err); }
      }
    };
    const toRecorder = (fn) => {
      jobs.push(fn);
      jobsDue ??= setImmediate(runJobs);
    };
    // one timing line per turn: when Kim starts speaking, or when the turn ends without that
    const logTurn = () => {
      if (!unlogged) return;
      const line = stats.turnLine(unlogged);
      unlogged = null;
      if (line) (deps.log || console.log)(line);
    };

    const deadline = setTimeout(() => { if (!authed) ws.close(4401, 'auth'); }, deps.authMs ?? AUTH_DEADLINE_MS);
    deadline.unref();

    // heartbeat: a socket that misses a whole interval without a pong is dropped, so a dead tab frees the slot
    let alive = true;
    ws.on('pong', () => { alive = true; });
    const pingMs = deps.pingMs ?? PING_MS;
    const heartbeat = setInterval(() => {
      if (!alive) { endReason = 'heartbeat'; return ws.terminate(); }
      alive = false;
      try { ws.ping(); } catch { /* closing */ }
    }, pingMs);
    heartbeat.unref();

    // hard cap on call length
    const cap = setTimeout(() => {
      endReason = 'cap';
      fail('call_ended', 'That is the end of this call. Start a new one when you are ready.');
      ws.close(1000, 'call_ended');
    }, deps.maxCallMs ?? MAX_CALL_MS);
    cap.unref();

    function parse(raw, isBinary) {
      if (isBinary) throw bad('binary');
      let msg;
      try { msg = JSON.parse(raw.toString('utf8')); } catch { throw bad('json'); }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg) || !TYPES.has(msg.type)) throw bad('type');
      return msg;
    }

    function payload(msg, { audio }) {
      if (audio && msg.vadMs !== undefined && (typeof msg.vadMs !== 'number' || !Number.isFinite(msg.vadMs))) throw bad('vadMs');
      const out = {
        frame: b64(msg.frame, { required: false }),
        state: deps.cleanState(msg.state),
        // the history is the page's word for what was said: the same plain text, and nothing that is empty once cleaned
        history: deps.cleanHistory(msg.history).map((t) => ({ ...t, content: plainText(t.content).trim() })).filter((t) => t.content),
      };
      if (audio) {
        if (msg.speechMs !== undefined && (typeof msg.speechMs !== 'number' || !Number.isFinite(msg.speechMs))) throw bad('speechMs');
        if ((msg.merged !== undefined && typeof msg.merged !== 'boolean') || (msg.barge !== undefined && typeof msg.barge !== 'boolean')
          || (msg.rescued !== undefined && typeof msg.rescued !== 'boolean')) throw bad('flags');
        const wav = Buffer.from(b64(msg.audio, { required: true }), 'base64');
        out.check = inspectWav(wav);
        out.audio = wav;
      }
      return out;
    }

    function start(msg) {
      if (session) throw bad('already started');
      const want = msg.mode === undefined ? 'quest' : msg.mode;
      const who = msg.avatar === undefined ? DEFAULT_PERSONA : msg.avatar;
      if (!isMode(want) || !isPersona(who)) throw bad('mode or avatar');
      let told;
      try { told = momentLine(msg.moment); } catch { throw bad('moment'); }
      // the persona must be the face the video session was made with (the proxy checked that one against the service)
      const made = deps.avatarOf?.(msg.avatarSessionId);
      if (made !== undefined && made !== who) throw bad('avatar');
      const refusal = user && deps.canTalk ? deps.canTalk(user) : null;
      if (refusal) { // this person may not talk (no consent to AI replies, or no brain for them)
        // the video session made for this call is closed and forgotten now, not when its time runs out
        if (typeof msg.avatarSessionId === 'string' && deps.claimSession(msg.avatarSessionId)) {
          deps.avatar.close(msg.avatarSessionId).catch(() => {});
          deps.releaseSession(msg.avatarSessionId);
        }
        revoke('refused', refusal.code, refusal.message); // nothing this socket sends after it is handled
        return;
      }
      if (active) {
        fail('busy', BUSY_MESSAGE);
        ws.close(1000, 'busy');
        return;
      }
      if (typeof msg.avatarSessionId !== 'string' || !deps.claimSession(msg.avatarSessionId)) {
        fail('bad_session', 'That video session is not valid. Start again.');
        return;
      }
      sessionId = msg.avatarSessionId;
      moment = told;
      momentMode = told ? modeOf(msg.moment.id) : null;
      let brain;
      try {
        brain = brainFor(who, want);
      } catch (err) {
        logError(err);
        deps.avatar.close(sessionId).catch(() => {}); // do not leak the video session
        deps.releaseSession(sessionId);
        sessionId = null;
        fail('server_error', 'Kim is not available right now.');
        ws.close(1011, 'brain');
        return;
      }
      active = holding = true;
      mode = want;
      persona = who;
      const saved = Boolean(user && deps.record);
      if (saved) toRecorder(() => { recorder = deps.record({ user, mode: want, persona: who }); });
      const speedMap = deps.speedMapFor?.(who);
      session = createLiveSession({
        brain, mode, avatar: deps.avatar, avatarSessionId: sessionId, emoMap: deps.emoMap, ...(speedMap ? { speedMap } : {}),
        transcribe: (wav) => deps.transcribe(wav, 'audio/wav'),
        send: saved ? (msg) => { send(msg); toRecorder(() => recorder?.observe(msg)); } : send, // the page first
      });
    }

    // A turn refused here never reaches the session, but the page has already set itself to thinking:
    // after the error, hand it back to listening, as the session does when a turn fails.
    function refuse(code, message) {
      toRecorder(() => recorder?.cancelMerge?.()); // a refused turn joins nothing
      fail(code, message);
      send({ type: 'state', state: 'listening' });
    }

    // Both kinds of turn: counted against the daily limit, numbered, and timed the same way. A turn that crossed a
    // pause on the way is refused first, uncounted, and the call stays paused (only resume_call un-pauses it).
    function newTurn(arrival, { person = true } = {}) {
      if (session.isPaused()) {
        if (person) session.dropped('paused'); // the person's turn crossed the pause: counted, never sent on
        refuse('paused', 'The call is paused.');
        return null;
      }
      try {
        deps.countTurn();
      } catch {
        refuse('rate_limited', 'The daily limit for this demo has been reached.');
        return null;
      }
      const turnId = randomUUID();
      logTurn();
      lastTurnId = unlogged = turnId;
      stats.mark(turnId, 'ws_in', arrival);
      return turnId;
    }

    // A malformed turn of either kind: bad_request, then listening (the page set itself to thinking).
    function parsed(read) {
      try {
        return read();
      } catch (err) {
        if (!(err instanceof BadRequest || err?.status === 400)) throw err;
        refuse('bad_request', 'That message was not understood.');
        return null;
      }
    }

    function turn(msg) {
      const arrival = Date.now();
      const p = parsed(() => payload(msg, { audio: true }));
      if (!p) return;
      if (!p.check.ok) {
        return p.check.code === 'too_long'
          ? refuse('too_long', 'That was too long. Say it in a shorter piece.')
          : refuse('bad_audio', 'That recording could not be used.');
      }
      const turnId = newTurn(arrival);
      if (!turnId) return;
      if (typeof msg.vadMs === 'number') stats.mark(turnId, 'vad_end', arrival - Math.min(MAX_VAD_MS, Math.max(0, msg.vadMs)));
      const speechMs = typeof msg.speechMs === 'number' ? Math.min(60000, Math.max(0, msg.speechMs)) : undefined;
      toRecorder(() => recorder?.expect?.()); // a spoken line is on its way: a hang-up waits a moment for it
      if (msg.merged === true) toRecorder(() => recorder?.merge?.()); // accepted: it takes the place of the turn before it
      run(session.turn({ audio: p.audio, frame: p.frame, state: p.state, history: p.history, turnId, speechMs, merged: msg.merged === true, barge: msg.barge === true, rescued: msg.rescued === true }));
    }

    // The check-in after a silence, asked for by the page. One the session would refuse (paused, during a turn, or a
    // second in the same silence) gets its refusal there, uncounted. One that calls the brain is counted like a turn,
    // but is not timed: the last turn's line is printed first, so the nudge's voice is never timed as that turn's.
    function nudge(msg) {
      const p = parsed(() => payload(msg, { audio: false }));
      if (!p) return;
      if (!session.canNudge()) return run(session.nudge({ state: p.state, history: p.history }));
      try {
        deps.countTurn();
      } catch {
        return refuse('rate_limited', 'The daily limit for this demo has been reached.');
      }
      logTurn();
      run(session.nudge({ state: p.state, history: p.history, turnId: randomUUID() }));
    }

    // A clip the page did not send: counted, and one line with the reason and the page's numbers for it (dropDiag)
    let dropLines = 0;
    function dropped(msg) {
      if (!DROP_REASONS.has(msg.reason)) throw bad('reason');
      session.dropped(msg.reason);
      if (dropLines < MAX_DROP_LINES) {
        dropLines += 1;
        (deps.log || console.log)(`[live] turn no_reply=${msg.reason}${dropDiag(msg.diag)}`);
      }
    }

    // A tapped reply, or a typed message ({ typed: true }, which may be longer): its text is the turn, with no
    // transcription (and so no stt_done mark). Both are shown, answered and saved like a spoken line.
    function turnText(msg) {
      const arrival = Date.now();
      const text = typeof msg.text === 'string' ? plainText(msg.text).trim() : '';
      const p = parsed(() => {
        if (msg.typed !== undefined && typeof msg.typed !== 'boolean') throw bad('flags');
        if (!text || text.length > (msg.typed === true ? MAX_TYPED : MAX_TEXT)) throw bad('text');
        return payload(msg, { audio: false });
      });
      if (!p) return;
      const turnId = newTurn(arrival);
      if (!turnId) return;
      toRecorder(() => recorder?.typed?.()); // typed or tapped: no microphone had a part in this line
      run(session.turn({ text, frame: p.frame, state: p.state, history: p.history, turnId }));
    }

    // A switch between C-Quest and free chat: a new brain with the other rules, and a greeting in the new mode. It calls
    // the brain, so it is counted; at most once every SWITCH_GAP_MS. Every switch is answered with { type: 'mode', value:
    // the call's mode now, ok }: the session sends ok true once it has switched; a refusal sends its reason (an error, then
    // listening), then ok false, and the call stays in its mode. The same mode again is answered ok false, with no error.
    // Before the greeting it is refused, so two greetings can never cross. The new brain is made before the switch is
    // counted, so one that cannot be made costs nothing.
    function switchMode(msg) {
      const no = (code, message) => {
        if (code) refuse(code, message);
        send({ type: 'mode', value: mode, ok: false });
      };
      if (!isMode(msg.value) || !greeted) return no('bad_request', 'That message was not understood.');
      if (msg.value === mode) return no();
      let p;
      try {
        p = payload(msg, { audio: false });
      } catch (err) {
        if (!(err instanceof BadRequest || err?.status === 400)) throw err;
        return no('bad_request', 'That message was not understood.');
      }
      if (session.isPaused()) return no('paused', 'The call is paused.');
      // Whether this person may still talk is asked again here: AI replies turned off during the call end it.
      const refusal = user && deps.canTalk ? deps.canTalk(user) : null;
      if (refusal) {
        revoke('refused', refusal.code, refusal.message, { type: 'mode', value: mode, ok: false });
        return undefined;
      }
      const at = Date.now();
      if (at - lastSwitch < (deps.switchMs ?? SWITCH_GAP_MS)) return no('rate_limited', 'Wait a moment before switching again.');
      let next;
      try {
        next = brainFor(persona, msg.value);
      } catch (err) {
        logError(err);
        return no('brain_failed', 'The switch did not work just then. Try again.');
      }
      try {
        deps.countTurn();
      } catch {
        Promise.resolve().then(() => next.close()).catch(() => {}); // never used
        return no('rate_limited', 'The daily limit for this demo has been reached.');
      }
      lastSwitch = at;
      mode = msg.value;
      logTurn();
      return run(session.switchTo({ mode, brain: next, state: p.state, history: p.history, frame: p.frame, turnId: randomUUID() }));
    }

    function run(promise) {
      Promise.resolve(promise).catch((err) => { logError(err); fail('server_error', 'Something went wrong on the server.'); });
    }

    // The server's code check counts wrong codes and refuses everyone once guessing is capped.
    function checkCode(code) {
      const result = deps.checkCode(req, code);
      if (result === 'ok') return true;
      if (result === 'limited') {
        fail('rate_limited', 'Too many tries. Wait a few minutes.');
        ws.close(4429, 'rate_limited');
      } else ws.close(4401, 'auth');
      return false;
    }

    function handle(msg) {
      if (!authed) {
        if (msg.type !== 'auth') return ws.close(4401, 'auth');
        if (!checkCode(msg.code)) return undefined;
        authed = true;
        clearTimeout(deadline);
        return send({ type: 'ready', nudgeMs: deps.nudgeMs ?? parseNudgeMs(process.env.LIVE_NUDGE_MS) });
      }
      if (msg.type === 'auth') throw bad('already authed');
      if (msg.type === 'start') return start(msg);
      if (!session) throw bad('not started');
      switch (msg.type) {
        case 'hello': {
          if (greeted) throw bad('second hello');
          const p = payload(msg, { audio: false });
          try {
            deps.countTurn(); // a greeting calls the brain, so it counts against the daily limit
          } catch {
            return fail('rate_limited', 'The daily limit for this demo has been reached.');
          }
          greeted = true;
          return run(session.hello({ state: p.state, history: p.history, frame: p.frame, turnId: randomUUID() }));
        }
        case 'turn': return turn(msg);
        case 'turn_text': return turnText(msg);
        case 'interrupt':
          if (msg.why !== undefined && !STOP_WHYS.has(msg.why)) throw bad('why');
          if (msg.why === 'merge') toRecorder(() => recorder?.mergeStop?.()); // only drops the cut reply's captions
          return run(session.interrupt({ why: msg.why }));
        case 'nudge': return nudge(msg);
        case 'dropped': return dropped(msg);
        case 'speech_start': return run(session.speechStart());
        case 'pause': return run(session.pause());
        case 'done_speaking': return run(session.doneSpeaking());
        // the call controls: none calls the brain or counts against the daily limit
        case 'repeat': return run(session.repeat()); // ignored during a turn, or within 3 s of the last
        case 'pace':
          if (!PACES.has(msg.value)) throw bad('pace');
          return run(session.pace(msg.value));
        case 'pause_call': return run(session.pauseCall());
        case 'mode': return switchMode(msg);
        case 'resume_call': return run(session.resumeCall());
        case 'spoke':
          if (lastTurnId && unlogged === lastTurnId) {
            stats.mark(lastTurnId, 'utterance_start');
            logTurn();
          }
          return undefined;
        default: throw bad('type');
      }
    }

    ws.on('message', (raw, isBinary) => {
      if (revoked || ws.readyState !== ws.OPEN) return; // shut, or closing: whatever was still on its way is dropped
      try {
        handle(parse(raw, isBinary));
      } catch (err) {
        if (err instanceof BadRequest || err?.status === 400) fail('bad_request', 'That message was not understood.');
        else { logError(err); fail('server_error', 'Something went wrong on the server.'); }
      }
    });
    ws.on('error', () => {});
    // Lets go of everything this socket holds. Once only: at the close, or sooner when the socket is revoked.
    let released = false;
    function release(code) {
      if (released) return;
      released = true;
      const mine = user?.id !== undefined ? socketsOf.get(user.id) : null;
      if (mine) {
        mine.delete(entry);
        if (!mine.size) socketsOf.delete(user.id);
      }
      // what was said is saved first, with why the call ended: the server's own reason, or the page closing it, or a drop
      toRecorder(() => recorder?.end(endReason ?? (code === 1000 || code === 1001 ? 'ended' : 'dropped')));
      runJobs();
      clearTimeout(deadline);
      clearTimeout(cap);
      clearInterval(heartbeat);
      logTurn();
      if (session) (deps.log || console.log)(callLine(session.counts()));
      // release the slot and the video session first, synchronously: cleanup below can never hold them
      if (holding) active = false;
      holding = false;
      if (sessionId) deps.releaseSession(sessionId);
      // stops the reply in progress, closes the brain and the video session
      if (session) Promise.resolve().then(() => session.close()).catch(() => { /* already closing */ });
    }
    ws.on('close', (code) => release(code));
  }

  // Closes every live socket of one person. why: the reason their call is saved with (signed_out, account_deleted,
  // consent_withdrawn). Gives back how many were closed.
  function closeUser(userId, why = 'signed_out') {
    const mine = [...(socketsOf.get(userId) ?? [])];
    for (const entry of mine) entry.end(why);
    return mine.length;
  }

  // Whether this person has a live socket open now (the sweep for calls left open in the database asks).
  const hasUser = (userId) => (socketsOf.get(userId)?.size ?? 0) > 0;

  return { close: () => wss.close(), closeUser, hasUser, clients: () => wss.clients.size };
}
