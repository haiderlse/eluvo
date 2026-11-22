// Eluvo server: gives Kim, the AI professional, a brain (Claude), a voice (ElevenLabs) and ears (ElevenLabs or OpenAI Whisper).
// The API keys live here, in server/.env or the host's settings, and never reach the browser.
// Run it on your own computer:  node tools/start.mjs  (or double-click start.bat / start.command)
// Run it on a host:              cd server && npm install && npm start

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { attachLive } from "./live/ws.mjs";
import { isLocalRequest, clientKey, hostIsLocal, createCodeGate } from "./live/access.mjs";
import { createBrain, isPersona, PERSONAS } from "./live/brain.mjs";
import { createAvatar, parseEmoMap, parseSpeedMap, scaleSpeedMap, readAvatarsFile } from "./live/avatar.mjs";
import { createProxy } from "./live/proxy.mjs";
import { makeThumbs } from "./live/portraits.mjs";
import { stats } from "./live/stats.mjs";
import { openDb, checkpoint } from "./profile/db.mjs";
import { createStore } from "./profile/store.mjs";
import { createAuthRoutes } from "./auth/routes.mjs";
import { createSessions } from "./auth/tokens.mjs";
import { createAddressGuard, parsePublicHosts } from "./auth/http.mjs";
import { linkedinSettings, checkPublicUrl } from "./auth/linkedin.mjs";
import { backendFor, canTalk } from "./profile/backend.mjs";
import { createRecorder } from "./profile/recorder.mjs";
import { createTextSessions } from "./profile/text-sessions.mjs";
import { normalizeEmail, emailOk } from "./auth/password.mjs";
import { readLimit, createWorkGate } from "./auth/limits.mjs";
import { createSummarizer } from "./profile/summary.mjs";
import { createSummaryWorker } from "./profile/worker.mjs";
import { modelForUser } from "./profile/model.mjs";
import { profileLine } from "./profile/profile-line.mjs";
import { createProfileRoutes } from "./profile/routes.mjs";
import { createAdminRoutes } from "./profile/admin-routes.mjs";
import { createFileRoutes } from "./profile/file-routes.mjs";
import { createStoryRoutes } from "./profile/story-routes.mjs";
import { createFileStore, parseFilesKey, detectSandbox } from "./profile/files.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const siteRoot = path.resolve(here, "..");

// ---------- settings ----------
if (process.env.ELUVO_NO_ENV_FILE !== "1") loadEnvFile(path.join(here, ".env")); // tests set this so real keys never leak in
const env = process.env;
const PORT = Number(env.PORT || 8787);
const HOST = env.HOST || ""; // empty: reachable from other machines, which a host needs. tools/start.mjs sets 127.0.0.1.
const MODEL = env.ANTHROPIC_MODEL || "claude-opus-5-5";
const EFFORT = env.ANTHROPIC_EFFORT || "low"; // low keeps replies quick for a spoken chat
const EL_KEY = env.ELEVENLABS_API_KEY || "";
const EL_VOICE = env.ELEVENLABS_VOICE_ID || "";
const EL_TTS_MODEL = env.ELEVENLABS_TTS_MODEL || ""; // empty: ElevenLabs picks its default
const EL_STT_MODEL = env.ELEVENLABS_STT_MODEL || "scribe_v2";
const EL_BASE = trimSlash(env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io");
const OA_KEY = env.OPENAI_API_KEY || "";
const OA_STT_MODEL = env.WHISPER_MODEL || env.OPENAI_STT_MODEL || "whisper-1";
const OA_BASE = trimSlash(env.OPENAI_BASE_URL || "https://api.openai.com");
const STT_PROVIDER = (env.STT_PROVIDER || (EL_KEY ? "elevenlabs" : OA_KEY ? "openai" : "")).toLowerCase();
const ACCESS_CODE = env.ACCESS_CODE || "";
const TRUST_PROXY = env.TRUST_PROXY === "cloudflare" ? "cloudflare" : "xff"; // which proxy header names the visitor
const ORIGINS = (env.ALLOWED_ORIGINS || "https://haiderlse.github.io").split(",").map((s) => s.trim()).filter(Boolean);
const DAILY_LIMIT = Number(env.DAILY_LIMIT || 600); // all requests, all visitors, per day
// Accounts are on exactly when OWNER_EMAIL is set. Then Kim needs a signed-in person (see auth/routes.mjs).
const OWNER_EMAIL = normalizeEmail(env.OWNER_EMAIL);
const ACCOUNTS = Boolean(OWNER_EMAIL);
const DATA_DIR = env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(here, "data");
const RULES = fs.readFileSync(path.join(here, "rules.txt"), "utf8").trim();

const hasChat = Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
const hasTts = Boolean(EL_KEY && EL_VOICE);
const LOCAL_WHISPER = OA_BASE !== "https://api.openai.com"; // a local Whisper server needs no key
const hasStt = (STT_PROVIDER === "elevenlabs" && Boolean(EL_KEY)) || (STT_PROVIDER === "openai" && (Boolean(OA_KEY) || LOCAL_WHISPER));
// Live opens a camera and microphone call, so it must not be open to other computers without a code.
const LOCAL_ONLY = HOST === "127.0.0.1" || HOST === "localhost";
const LIVE_REFUSED = env.LIVE === "1" && !LOCAL_ONLY && !ACCESS_CODE;
const LIVE = env.LIVE === "1" && !LIVE_REFUSED;
const LIVE_BRAIN = env.LLM_BACKEND || "claude-code"; // what answers on a live call (see live/brain.mjs)

// Models that accept a server-side fallback when a safety check declines a request.
const FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

let anthropic = null;
function claude() {
  if (!anthropic) anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  return anthropic;
}

// ---------- small helpers ----------
function numEnv(name) {
  const n = Number(env[name]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
function trimSlash(s) {
  return s.replace(/\/+$/, "");
}
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}
function send(res, status, body, headers = {}) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(data);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, "too_large", "That is too big to send."));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJson(req, limit = 200_000) {
  const raw = await readBody(req, limit);
  try {
    return JSON.parse(raw.toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "bad_json", "The request was not valid JSON.");
  }
}

// ---------- limits: per visitor and for the whole day ----------
// The account limits can be set in server/.env. A value that is not a whole number in range stops the server.
function accountLimits() {
  try {
    return {
      login: readLimit(env, "LOGIN_PER_WINDOW", { def: 10, min: 1, max: 1000 }), // sign-in tries per visitor per window
      signup: readLimit(env, "SIGNUP_PER_WINDOW", { def: 10, min: 1, max: 1000 }), // accounts per visitor per window
      upload: readLimit(env, "UPLOAD_PER_WINDOW", { def: 10, min: 1, max: 1000 }), // file uploads per visitor per window
      files: readLimit(env, "FILES_PER_WINDOW", { def: 60, min: 1, max: 10000 }), // downloads and removals of one's files per visitor per window
      addressFails: readLimit(env, "ADDRESS_MAX_FAILS", { def: 20, min: 1, max: 10000 }), // wrong sign-ins per address in 15 minutes
      signupsPerDay: readLimit(env, "SIGNUPS_PER_DAY", { def: 200, min: 1, max: 100000 }), // new accounts per day, everyone together
      extractionsPerDay: readLimit(env, "EXTRACTIONS_PER_DAY", { def: 5, min: 1, max: 1000 }), // files read by a model per person per day
    };
  } catch (err) {
    console.error(`\n${err.message} Fix it in server/.env, or remove the line to use the default.\n`);
    process.exit(1);
  }
}
const ACCOUNT_LIMITS = accountLimits();
const WINDOW_MS = 5 * 60 * 1000;
const PER_WINDOW = { chat: 40, tts: 40, stt: 25, unlock: 10, live: 20, end: 30, login: ACCOUNT_LIMITS.login, signup: ACCOUNT_LIMITS.signup, profile: 240, export: 10, upload: ACCOUNT_LIMITS.upload, files: ACCOUNT_LIMITS.files, admin: 600 };
const hits = new Map();
let day = "";
let dayCount = 0;
function countDaily() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    dayCount = 0;
  }
  if (++dayCount > DAILY_LIMIT) throw new HttpError(429, "rate_limited", "The daily limit for this demo has been reached.");
}
// count: false only checks whether the window is already full.
function limit(req, kind, { daily = true, count = true } = {}) {
  if (daily) countDaily();
  const key = kind + "|" + visitor(req);
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= PER_WINDOW[kind]) throw new HttpError(429, "rate_limited", "Too many requests. Wait a few minutes.");
  if (!count) return;
  list.push(now);
  hits.set(key, list);
}
setInterval(() => {
  const now = Date.now();
  for (const [key, list] of hits) if (!list.some((t) => now - t < WINDOW_MS)) hits.delete(key);
}, WINDOW_MS).unref();

const visitor = (req) => clientKey(req.socket?.remoteAddress, req.headers, TRUST_PROXY);

// Every access-code check goes through this gate: wrong codes are counted per visitor (the unlock window)
// and for everyone (CODE_FAIL_CAP per window), and once either is full no code is compared at all.
const codeGate = createCodeGate({
  accessCode: ACCESS_CODE,
  perKey: PER_WINDOW.unlock,
  cap: numEnv("CODE_FAIL_CAP") ?? 30,
  windowMs: numEnv("CODE_FAIL_WINDOW_MS") ?? WINDOW_MS,
});
const checkCode = (req, supplied) => codeGate.check(visitor(req), supplied); // 'ok' | 'none' | 'wrong' | 'limited'
function unlocked(req) {
  return checkCode(req, req.headers["x-eluvo-code"]) === "ok";
}
// With no access code, Live answers only this computer itself: a loopback peer with no proxy or tunnel header,
// for a page served as localhost (not another site's name pointed at 127.0.0.1).
// Anyone arriving through a tunnel or proxy must have a code.
const liveAllowed = (req) => Boolean(ACCESS_CODE) || (isLocalRequest(req) && hostIsLocal(req.headers.host));
function requireAccess(req) {
  const result = checkCode(req, req.headers["x-eluvo-code"]);
  if (result === "limited") throw new HttpError(429, "rate_limited", "Too many tries. Wait a few minutes.");
  if (result !== "ok") throw new HttpError(401, "need_code", "An access code is needed.");
}

// ---------- accounts (only when OWNER_EMAIL is set) ----------
const OWNER_SETUP_TOKEN = env.OWNER_SETUP_TOKEN || ""; // never printed
const MIN_SETUP_TOKEN = 24; // as auth/routes.mjs requires
function openStore() {
  if (!emailOk(OWNER_EMAIL)) {
    console.error("\nOWNER_EMAIL in server/.env is not an email address. Fix it, or remove the line to run without accounts.\n");
    process.exit(1);
  }
  return openDb(path.join(DATA_DIR, "cquest.db"));
}
const mainDb = ACCOUNTS ? openStore() : null;
const store = mainDb ? createStore(mainDb) : null;
// Live calls are saved through a connection of their own that gives up quickly when another writer holds the
// database (the recorder tries again shortly), so a call is never frozen while a write waits. It never folds the
// write-ahead log back into the file itself (that can take a while): the main connection does, on a timer.
const liveStore = ACCOUNTS ? createStore(openDb(path.join(DATA_DIR, "cquest.db"), { busyTimeoutMs: 50, autoCheckpoint: false })) : null;
if (mainDb) {
  setInterval(() => {
    try {
      checkpoint(mainDb);
    } catch (err) {
      console.error("[profile] the checkpoint failed:", err?.code || err?.name || "error");
    }
  }, numEnv("DB_CHECKPOINT_MS") ?? 60 * 1000).unref();
}
// The site's public name(s), when people reach it through a tunnel or a host. Sign-in only works from
// this computer's own name (localhost) or from one of these.
function publicHosts() {
  try {
    return parsePublicHosts(env.PUBLIC_HOST);
  } catch (err) {
    console.error(`\n${err.message} Fix it in server/.env.\n`);
    process.exit(1);
  }
}
const PUBLIC_HOSTS = ACCOUNTS ? publicHosts() : [];
// Ends a person's live call from outside it: when they sign out, and (for the profile routes) when they delete
// their account ("account_deleted") or turn off AI replies ("consent_withdrawn"). The live socket is attached below.
let liveSockets = null;
const endLiveFor = (userId, why) => liveSockets?.closeUser(userId, why) ?? 0;
// What the privacy notice says about speech and the voice, from what is really switched on (profile/legal.mjs).
// "On our own server" is only said for a service at this computer's own address.
function onThisMachine(url) {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "[::1]" || /^127(\.\d{1,3}){3}$/.test(hostname);
  } catch {
    return false;
  }
}
const AVATAR_URL = env.AVATAR_BASE_URL || "http://127.0.0.1:4040";
const LEGAL_FACTS = {
  stt: !hasStt ? null : STT_PROVIDER === "elevenlabs" ? "ElevenLabs" : !LOCAL_WHISPER ? "OpenAI" : onThisMachine(OA_BASE) ? "local" : "remote",
  voice: hasTts ? "ElevenLabs" : null,
  live: !LIVE ? null : onThisMachine(AVATAR_URL) ? "local" : "remote",
};
// Sign in with LinkedIn is on when its client id, its secret and this site's public address are all set.
function linkedinOrExit() {
  try {
    const settings = linkedinSettings(env);
    if (settings) checkPublicUrl(settings, PUBLIC_HOSTS); // LinkedIn sends people back to PUBLIC_URL: the site must answer to that name
    return settings;
  } catch (err) {
    console.error(`\n${err.message} Fix it in server/.env.\n`);
    process.exit(1);
  }
}
const LINKEDIN = ACCOUNTS ? linkedinOrExit() : null;
const accounts = ACCOUNTS
  ? createAuthRoutes({
      linkedin: LINKEDIN,
      linkedinGuard: createAddressGuard({ maxFails: ACCOUNT_LIMITS.addressFails }), // failed LinkedIn exchanges per address: its own count, which never blocks a password sign-in
      store,
      sessions: createSessions(store),
      loginGuard: createAddressGuard({ maxFails: ACCOUNT_LIMITS.addressFails }), // failed logins per address; the lock on an account is in the database
      ownerEmail: OWNER_EMAIL,
      ownerSetupToken: OWNER_SETUP_TOKEN,
      signupsPerDay: ACCOUNT_LIMITS.signupsPerDay,
      HttpError,
      readJson,
      limit,
      requireAccess,
      publicHosts: PUBLIC_HOSTS,
      legalFacts: LEGAL_FACTS,
      onSignedOut: endLiveFor,
      send,
      visitor, // the address failed logins are counted under: the socket's peer, or what TRUST_PROXY allows
    })
  : null;
// Which Claude answers a person: the owner's subscription (Claude Code) is for the owner only; everyone else
// is answered through the API key, or not at all (profile/backend.mjs).
const WHO = { ownerEmail: OWNER_EMAIL };
const brainEnvFor = (user) => backendFor(user, env, WHO).env;
const mayTalk = (user) => canTalk(user, store, env, WHO);
// A brain for one person: their backend, and their sign-up basics as a PROFILE: line before every message.
// The line is read when the brain is made (the start of a call, a mode switch, each typed message). Never logged.
const brainForUser = (user, { persona, mode }) => createBrain(brainEnvFor(user), { persona, mode, profile: profileLine(store.getFields(user.id)) });
// Whether typing can work for whoever asks /api/health. With accounts on it depends on the person: a signed-in
// person needs a brain of their own; before sign-in the page is told yes if anyone at all could be answered.
function chatFor(req) {
  if (!accounts) return hasChat;
  const user = accounts.userOf(req);
  if (!user) return hasChat || LIVE_BRAIN === "claude-code";
  return mayTalk(user)?.code !== "not_configured";
}
// Told when a saved session starts and ends: the summary worker (profile/worker.mjs) turns each ended session into
// profile values, one at a time. Whose model writes a summary follows the same rule as their replies: the owner's
// subscription for the owner only, the API key for everyone else, and with no key their summaries wait.
const summarizer = ACCOUNTS ? createSummarizer({ store, modelFor: (user) => modelForUser(user, env, WHO) }) : null;
const summaryWorker = ACCOUNTS ? createSummaryWorker({ store, summarizer }) : null;
const profileHooks = summaryWorker ?? { sessionStarting() {}, sessionEnded() {} };
// Typed chat is saved as text sessions: one ends after 30 minutes with no message, or when the page closes.
const textSessions = ACCOUNTS
  ? createTextSessions({ store, onStarting: (userId) => profileHooks.sessionStarting(userId), onEnded: (id) => profileHooks.sessionEnded(id) })
  : null;
if (textSessions) {
  setInterval(() => {
    try {
      textSessions.sweep();
    } catch (err) {
      console.error("[profile] the idle sweep failed:", err?.code || err?.name || "error");
    }
  }, 60 * 1000).unref();
}
// Uploaded files (a CV, a LinkedIn PDF) are kept encrypted under DATA_DIR/files, which is never served. Without
// FILES_KEY (64 hex characters) uploads are off and everything else works.
function fileStore() {
  try {
    const key = parseFilesKey(env.FILES_KEY);
    return key ? createFileStore({ dir: path.join(DATA_DIR, "files"), key }) : null;
  } catch (err) {
    console.error(`\n${err.message} Fix it in server/.env, or remove the line to run without file uploads.\n`);
    process.exit(1);
  }
}
const files = ACCOUNTS ? fileStore() : null;
// What holds the PDF reader (pdftotext) in on this machine, looked for once: prlimit for a memory and CPU limit,
// and unshare for no network when ordinary users may do that here (profile/files.mjs detectSandbox).
const PDF_SANDBOX = files ? detectSandbox() : null;
// How many files have their text read at once, for uploads and for the owner's look at a file's words together:
// two at a time, four more waiting, then "try again" (auth/limits.mjs createWorkGate).
const fileReads = createWorkGate({ max: 2, queue: 4 });
// Your profile: what a signed-in person can see, change, download and delete (profile/routes.mjs).
const profileRoutes = accounts
  ? createProfileRoutes({
      store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin,
      dataDir: DATA_DIR, legalFacts: LEGAL_FACTS, endLiveFor, textSessions, files,
    })
  : null;
// The page's story and free chat, kept for the signed-in person (profile/story-routes.mjs). A story brought in from
// a browser is a session like any other: it goes to be summarised.
const storyRoutes = accounts
  ? createStoryRoutes({ store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, onEnded: (id) => profileHooks.sessionEnded(id), extractionsPerDay: ACCOUNT_LIMITS.extractionsPerDay })
  : null;
// A file's text is read into the profile on the summary worker's own line, with the uploader's own model.
const fileRoutes = accounts
  ? createFileRoutes({ store, files, summarizer, worker: summaryWorker, HttpError, readBody, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, ownerEmail: OWNER_EMAIL, extractionsPerDay: ACCOUNT_LIMITS.extractionsPerDay, sandbox: PDF_SANDBOX, reads: fileReads })
  : null;
// The owner's page (profile/admin-routes.mjs): the owner only, every look logged, every list paged.
const adminRoutes = accounts
  ? createAdminRoutes({ store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, ownerEmail: OWNER_EMAIL, worker: summaryWorker, files, sandbox: PDF_SANDBOX, reads: fileReads })
  : null;
// A live call still open in the database whose person has no live socket any more is ended and summarised
// (profile/worker.mjs sweepLive). The socket registry knows who is connected.
if (summaryWorker) {
  setInterval(() => {
    try {
      summaryWorker.sweepLive((userId) => liveSockets?.hasUser(userId) ?? false);
    } catch (err) {
      console.error("[profile] the live sweep failed:", err?.code || err?.name || "error");
    }
  }, numEnv("LIVE_SWEEP_MS") ?? 60 * 1000).unref();
}
// What to say at start-up while there is no owner account yet. The token itself is never printed.
function ownerAccountLine() {
  if (!store) return "";
  if (store.ownerExists()) {
    // The setup code has done its job. Left in the settings, it is one more secret to look after.
    return OWNER_SETUP_TOKEN ? "  Owner account: made. OWNER_SETUP_TOKEN is still set in server/.env. It is not needed any more: remove that line." : "";
  }
  if (OWNER_SETUP_TOKEN.length < MIN_SETUP_TOKEN) {
    return `  Owner account: not made yet, and OWNER_SETUP_TOKEN is missing or shorter than ${MIN_SETUP_TOKEN} characters. Set it in server/.env, then start again.`;
  }
  return "  Owner account: not made yet. Open account/signup.html?setup=1 and enter your setup code.";
}
// "o***@example.com": enough to recognise in the start-up line, without printing the address.
const maskEmail = (email) => email.replace(/^(.)[^@]*/, "$1***");

// ---------- replies to /api/chat (the call has its own brain; with accounts on, a signed-in person's typed chat is userChat below) ----------
const STATE_KEYS = ["step", "setting", "voice", "fits", "reply", "skill", "action", "prediction", "sealed", "support", "emo"];
function cleanState(state) {
  const out = {};
  if (state && typeof state === "object") {
    for (const k of STATE_KEYS) {
      const v = state[k];
      if (typeof v === "string") out[k] = v.slice(0, 240);
      else if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = v;
    }
  }
  return out;
}
function cleanTurns(turns) {
  if (!Array.isArray(turns)) throw new HttpError(400, "bad_request", "turns must be a list.");
  const out = [];
  for (const t of turns.slice(-30)) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.content !== "string" || !t.content.trim()) continue;
    out.push({ role: t.role, content: t.content.slice(0, 2500) });
  }
  while (out.length && out[0].role !== "user") out.shift();
  if (!out.length || out[out.length - 1].role !== "user") throw new HttpError(400, "bad_request", "The last turn must be the person's message.");
  return out;
}
// Like cleanTurns, for a live call's history: an empty list is fine and the last turn may be Kim's.
function cleanHistory(turns) {
  if (turns === undefined) return [];
  if (!Array.isArray(turns)) throw new HttpError(400, "bad_request", "history must be a list.");
  const out = [];
  for (const t of turns.slice(-30)) {
    if (!t || (t.role !== "user" && t.role !== "assistant") || typeof t.content !== "string" || !t.content.trim()) continue;
    out.push({ role: t.role, content: t.content.slice(0, 2500) });
  }
  return out;
}
async function chat(body) {
  if (!hasChat) throw new HttpError(503, "not_configured", "No Claude API key is set on the server.");
  const messages = cleanTurns(body.turns);
  const params = {
    model: MODEL,
    // Replies are two or three spoken sentences. The cap is a cost guard on a public endpoint.
    max_tokens: 4000,
    system: RULES + "\n\nSTATE SO FAR, kept by the page: " + JSON.stringify(cleanState(body.state)),
    output_config: { effort: EFFORT },
    messages,
  };
  if (FALLBACK_MODELS.has(MODEL)) {
    // If a safety check declines the request, the API retries it on a fallback model in the same call.
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }
  let response;
  try {
    response = await claude().beta.messages.create(params);
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, "rate_limited", "Claude is busy. Try again shortly.");
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      console.error("[chat] the Claude API key was rejected:", err.message);
      throw new HttpError(503, "not_configured", "The server's Claude key is not working.");
    }
    if (err instanceof Anthropic.BadRequestError) {
      console.error("[chat] Claude rejected the request:", err.message);
      throw new HttpError(502, "upstream_error", "Claude could not process that.");
    }
    if (err instanceof Anthropic.APIError) {
      console.error("[chat] Claude API error", err.status, err.message);
      throw new HttpError(502, "upstream_error", "Claude had a problem. Try again.");
    }
    throw err;
  }
  if (response.stop_reason === "refusal") return { refused: true };
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  if (!text) throw new HttpError(502, "upstream_error", "Claude sent back nothing.");
  return { text, truncated: response.stop_reason === "max_tokens" };
}

// Typed chat with accounts on: the person's own brain (the owner's is Claude Code, everyone else's the API key),
// with the same rules as a live call. The reply goes back whole, as before (the page parses it), and the message
// and what was said are saved as turns of the person's text session. No turn text is logged.
const CHAT_PERSONA = "kim"; // the site has one AI professional
const CHAT_MODE = "quest";
async function userChat(req, user) {
  const refusal = mayTalk(user); // before the request is counted: a person who may not talk costs nothing
  if (refusal) throw new HttpError(refusal.code === "not_configured" ? 503 : 403, refusal.code, refusal.message);
  limit(req, "chat");
  const body = await readJson(req);
  const turns = cleanTurns(body.turns);
  const text = turns[turns.length - 1].content;
  const state = cleanState(body.state);
  // The model's work is done first. No session is opened until it has answered; saving is one short step afterwards.
  let rawReply = "";
  const brain = brainForUser(user, { persona: CHAT_PERSONA, mode: CHAT_MODE });
  try {
    for await (const delta of brain.reply({ state, history: turns.slice(0, -1), text })) rawReply += delta;
  } catch (err) {
    if (err?.code === "refused") return { refused: true };
    console.error("[chat] the reply failed:", err?.code || "error");
    throw new HttpError(502, "upstream_error", "Claude had a problem. Try again.");
  } finally {
    Promise.resolve().then(() => brain.close()).catch(() => {});
  }
  rawReply = rawReply.trim();
  if (!rawReply) throw new HttpError(502, "upstream_error", "Claude sent back nothing.");
  let sessionId;
  try {
    sessionId = textSessions.record(textSessions.sessionFor(user, { mode: CHAT_MODE, persona: CHAT_PERSONA }), { userId: user.id, userText: text, rawReply });
  } catch (err) {
    if (err?.message !== "no_user" && err?.message !== "not_owner") throw err;
    throw new HttpError(401, "need_signin", "Sign in to talk to Kim."); // the account was deleted meanwhile
  }
  return { text: rawReply, sessionId }; // the id is what the page's end beacon sends back
}

// ---------- /api/tts ----------
async function tts(body) {
  if (!hasTts) throw new HttpError(503, "not_configured", "No voice is set up on the server.");
  const text = String(body.text || "").replace(/\s+/g, " ").trim().slice(0, 1500);
  if (!text) throw new HttpError(400, "bad_request", "There is nothing to say.");
  const payload = { text };
  if (EL_TTS_MODEL) payload.model_id = EL_TTS_MODEL;
  const r = await fetch(`${EL_BASE}/v1/text-to-speech/${encodeURIComponent(EL_VOICE)}/with-timestamps`, {
    method: "POST",
    headers: { "xi-api-key": EL_KEY, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) {
    console.error("[tts] ElevenLabs answered", r.status, (await r.text()).slice(0, 300));
    throw new HttpError(r.status === 429 ? 429 : 502, r.status === 429 ? "rate_limited" : "upstream_error", "The voice service had a problem.");
  }
  const j = await r.json();
  if (!j.audio_base64) throw new HttpError(502, "upstream_error", "The voice service sent no audio.");
  const a = j.alignment || {};
  return { audio: j.audio_base64, mime: "audio/mpeg", starts: Array.isArray(a.character_start_times_seconds) ? a.character_start_times_seconds : null };
}

// ---------- hearing: /api/stt, and a live call's turns ----------
async function transcribe(audio, type) {
  if (!hasStt) throw new HttpError(503, "not_configured", "Speech-to-text is not set up on the server.");
  const ext = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : type.includes("mpeg") ? "mp3" : "webm";
  const form = new FormData();
  form.append("file", new Blob([audio], { type }), "speech." + ext);
  let url, headers;
  if (STT_PROVIDER === "elevenlabs") {
    form.append("model_id", EL_STT_MODEL);
    url = `${EL_BASE}/v1/speech-to-text`;
    headers = { "xi-api-key": EL_KEY };
  } else {
    form.append("model", OA_STT_MODEL);
    // a local Whisper (speaches): our own voice detection already gated the clip, so its VAD filter stays off even if a
    // server default changes (a short "the food" must not be filtered again). OpenAI's API does not take this field.
    if (LOCAL_WHISPER) form.append("vad_filter", "false");
    url = `${OA_BASE}/v1/audio/transcriptions`;
    headers = OA_KEY ? { authorization: `Bearer ${OA_KEY}` } : {};
  }
  let r, j;
  try {
    r = await fetch(url, { method: "POST", headers, body: form, signal: AbortSignal.timeout(15_000) });
    if (r.ok) j = await r.json();
  } catch (err) {
    if (err?.name === "TimeoutError") throw new HttpError(502, "upstream_error", "The listening service took too long.");
    throw err;
  }
  if (!r.ok) {
    console.error("[stt]", STT_PROVIDER, "answered", r.status, (await r.text()).slice(0, 300));
    throw new HttpError(r.status === 429 ? 429 : 502, r.status === 429 ? "rate_limited" : "upstream_error", "The listening service had a problem.");
  }
  return String(j.text || "").trim().slice(0, 1200);
}
async function stt(req) {
  if (!hasStt) throw new HttpError(503, "not_configured", "Speech-to-text is not set up on the server.");
  const type = String(req.headers["content-type"] || "audio/webm").split(";")[0];
  if (!type.startsWith("audio/") && !type.startsWith("video/")) throw new HttpError(400, "bad_request", "Send the recording as audio.");
  const audio = await readBody(req, 6_000_000);
  if (audio.length < 800) throw new HttpError(400, "bad_request", "That recording was too short.");
  return { text: await transcribe(audio, type) };
}

// ---------- the live call: avatar proxy (see live/proxy.mjs) ----------
const avatar = LIVE
  ? createAvatar({ baseUrl: AVATAR_URL, token: env.AVATAR_API_TOKEN || "", name: env.AVATAR_NAME || "" })
  : null;
const proxy = LIVE ? createProxy({ avatar, iceServersEnv: env.AVATAR_ICE_SERVERS, HttpError, requireAccess, limit, readJson }) : null;
const EMO_MAP = parseEmoMap(env.AVATAR_EMO_MAP);
// The avatar service's own list (live/avatars.json): each guide's portrait and default speed.
const AVATARS_FILE = readAvatarsFile(path.join(siteRoot, "live", "avatars.json"));
const speedMapFor = (persona) => scaleSpeedMap(parseSpeedMap(env.AVATAR_SPEED_MAP), AVATARS_FILE[persona]?.speed);
// The picker's face thumbnails (live/portraits.mjs), made once at start-up; the full portraits are never served.
const THUMBS_DIR = env.AVATAR_THUMBS_DIR || path.join(siteRoot, "live", "thumbs");
const THUMBS = LIVE
  ? makeThumbs({ avatars: AVATARS_FILE, ids: Object.keys(PERSONAS), from: env.AVATAR_PORTRAITS_DIR || path.join(siteRoot, "live", "models", "avatars"), to: THUMBS_DIR })
  : {};
function serveThumb(req, res, pathname) {
  const id = /^\/live\/thumbs\/([a-z0-9_-]+)\.jpg$/.exec(pathname)?.[1];
  if (!id || !Object.hasOwn(THUMBS, id)) return send(res, 404, { error: "not_found" });
  res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-cache" });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(path.join(THUMBS_DIR, `${id}.jpg`)).on("error", () => res.destroy()).pipe(res);
}

// ---------- the site's own files ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".mjs": "text/javascript; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8" };
const PRIVATE = new Set(["server", "tools", "node_modules"]);
const ACCOUNT_PAGE_HEADERS = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
function serveFile(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return send(res, 400, { error: "bad_request" });
  }
  if (rel.endsWith("/")) rel += "index.html";
  const parts = rel.split("/").filter(Boolean);
  // never serve dotfiles (such as .env), the server folder, or anything outside the site
  if (!parts.length || parts.some((p) => p.startsWith(".") || p === "..") || PRIVATE.has(parts[0])) return send(res, 404, { error: "not_found" });
  // nor the avatar's models and full portraits (live/models): the picker has its own thumbnails
  if (parts[0].toLowerCase() === "live" && parts[1]?.toLowerCase() === "models") return send(res, 404, { error: "not_found" });
  const file = path.join(siteRoot, ...parts);
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type || !file.startsWith(siteRoot + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: "not_found" });
  // The account pages (sign-in, your profile, the owner's page) are never kept by a browser or anything in between,
  // and are sent with a strict content policy: no script but this site's own files (none written in a page), styles
  // from this site's own files (app.css, account/account.css), the page and the font service, fonts from the font service, pictures and requests to this site only, never
  // inside a frame, and no address of theirs is passed on to another site (referrer-policy).
  const account = parts[0].toLowerCase() === "account";
  res.writeHead(200, { "content-type": type, "cache-control": account ? "no-store" : "no-cache", ...(account ? ACCOUNT_PAGE_HEADERS : {}) });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}

// ---------- routing ----------
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && (ORIGINS.includes(origin) || ORIGINS.includes("*"))) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-headers", "content-type, x-eluvo-code");
    res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("access-control-max-age", "600");
  }
}
const server = http.createServer(async (req, res) => {
  let pathname;
  let searchParams;
  try {
    ({ pathname, searchParams } = new URL(req.url, "http://localhost"));
  } catch {
    return send(res, 400, { error: "bad_request", message: "That address is not valid." });
  }
  cors(req, res);
  try {
    if (pathname.startsWith("/avatar/")) {
      if (!LIVE) return send(res, 404, { error: "not_found" });
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
      }
      if (req.method !== "POST" && req.method !== "DELETE") return send(res, 405, { error: "method_not_allowed" });
      if (!liveAllowed(req)) throw new HttpError(401, "need_code", "Live needs an access code when other computers can reach this server.");
      if (accounts) {
        // A video session is only made or ended for a signed-in person, by this site's own page.
        const caller = accounts.requireUser(req);
        accounts.requireOrigin(req);
        if (req.method === "POST") {
          // No video session is made or set up for someone who may not talk (AI replies off, or no brain for them).
          const refusal = mayTalk(caller);
          if (refusal) throw new HttpError(refusal.code === "not_configured" ? 503 : 403, refusal.code, refusal.message);
        }
      }
      return send(res, 200, await proxy.route(req, pathname));
    }
    if (pathname === "/api/live" || pathname === "/api/live/stats") {
      // not a plain-HTTP route: the socket is /api/live; stats are for the machine owner only: a loopback peer with no proxy headers
      if (!LIVE || pathname === "/api/live" || req.method !== "GET" || !isLocalRequest(req)) return send(res, 404, { error: "not_found" });
      return send(res, 200, stats.summary());
    }
    if (!pathname.startsWith("/api/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method_not_allowed" });
      if (pathname.startsWith("/live/thumbs/")) return serveThumb(req, res, pathname);
      return serveFile(req, res, pathname);
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }
    if (pathname === "/api/health" && req.method === "GET") {
      const on = LIVE && liveAllowed(req);
      const up = on && (await proxy.healthy());
      // the guides a live call can have: on the avatar service, and with rules here
      const list = up ? (await proxy.avatars()).filter((a) => isPersona(a.id)).map((a) => ({ id: a.id, name: PERSONAS[a.id].name, image: THUMBS[a.id] ? `live/thumbs/${a.id}.jpg` : "" })) : [];
      // a call is with Kim: with no Kim on the avatar service, there is no call to offer
      const live = up && list.some((a) => a.id === "kim");
      // why a video call cannot run, for the page's message: the avatar service has no Kim, or is not ready yet; or Live
      // needs an access code here (asked for with none set, or this visitor is not on this computer); or Live is off
      const liveWhy = live ? undefined : up ? "no_avatar" : on ? "not_ready" : LIVE || LIVE_REFUSED ? "need_code" : "off";
      const avatars = live ? list : undefined;
      return send(res, 200, { chat: chatFor(req), tts: hasTts, stt: hasStt, locked: Boolean(ACCESS_CODE), unlocked: unlocked(req), live, liveWhy, avatars, accounts: ACCOUNTS, linkedin: Boolean(LINKEDIN) });
    }
    // Sign-up, sign-in, /api/me and the legal texts answer for themselves.
    if (accounts && (await accounts.route(req, res, pathname))) return;
    if (profileRoutes && (await profileRoutes.route(req, res, pathname))) return;
    if (storyRoutes && (await storyRoutes.route(req, res, pathname))) return;
    if (adminRoutes && (await adminRoutes.route(req, res, pathname, searchParams))) return;
    if (fileRoutes && (await fileRoutes.route(req, res, pathname, searchParams))) return;
    if (req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });
    if (pathname === "/api/unlock") {
      const body = await readJson(req, 2000);
      const result = checkCode(req, body.code);
      if (result === "limited") throw new HttpError(429, "rate_limited", "Too many tries. Wait a few minutes.");
      if (result !== "ok") throw new HttpError(401, "need_code", "That code is not right.");
      return send(res, 200, { ok: true });
    }
    if (accounts && pathname === "/api/session/end") {
      // The page is closing (navigator.sendBeacon, which cannot send the access code): the typed chat this tab was
      // using ends. Body: { "sessionId": "<the id /api/chat gave>" }. Only that session, and only when it is this
      // person's own open text session; anything else ends nothing and is answered the same.
      const leaving = accounts.requireUser(req);
      accounts.requireOrigin(req);
      limit(req, "end", { daily: false });
      const { sessionId } = (await readJson(req, 2000)) ?? {};
      if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/.test(sessionId)) throw new HttpError(400, "bad_request", "Send the session to end.");
      textSessions.endOne(leaving.id, sessionId, "page_closed");
      res.writeHead(204, { "cache-control": "no-store" });
      return res.end();
    }
    requireAccess(req);
    let user = null;
    if (accounts) {
      // Everything below needs a signed-in person, and a request sent by this site's own pages.
      user = accounts.requireUser(req);
      accounts.requireOrigin(req);
    }
    if (pathname === "/api/chat") {
      if (user) return send(res, 200, await userChat(req, user));
      limit(req, "chat");
      return send(res, 200, await chat(await readJson(req)));
    }
    if (pathname === "/api/tts") {
      limit(req, "tts");
      return send(res, 200, await tts(await readJson(req, 20_000)));
    }
    if (pathname === "/api/stt") {
      limit(req, "stt");
      return send(res, 200, await stt(req));
    }
    return send(res, 404, { error: "not_found" });
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.code, message: err.message });
    console.error("[server] unexpected error:", err);
    return send(res, 500, { error: "server_error", message: "Something went wrong on the server." });
  }
});

if (LIVE) {
  liveSockets = attachLive(server, {
    origins: ORIGINS,
    limitWindow: (req, kind) => limit(req, kind, { daily: false }),
    checkCode,
    authMs: numEnv("LIVE_AUTH_MS"),
    pingMs: numEnv("LIVE_PING_MS"),
    maxCallMs: numEnv("LIVE_MAX_CALL_MS"),
    countTurn: countDaily,
    cleanState,
    cleanHistory,
    transcribe,
    createBrain: ({ persona, mode, user } = {}) => (user ? brainForUser(user, { persona, mode }) : createBrain(env, { persona, mode })),
    ...(accounts
      ? {
          // With accounts on, a call is for a signed-in person on this site's own page, and it is saved as it happens.
          originOk: (req) => { try { accounts.requireOrigin(req); return true; } catch { return false; } },
          userOf: accounts.userOf,
          canTalk: mayTalk,
          record: ({ user, mode, persona }) => {
            profileHooks.sessionStarting(user.id);
            return createRecorder({ store: liveStore, user, mode, persona, onEnded: (id) => profileHooks.sessionEnded(id) });
          },
        }
      : {}),
    avatar,
    emoMap: EMO_MAP,
    claimSession: proxy.claimSession,
    releaseSession: proxy.releaseSession,
    avatarOf: proxy.avatarOf,
    speedMapFor,
    switchMs: numEnv("LIVE_SWITCH_MS"),
    isLive: () => LIVE,
    allowed: liveAllowed,
  });
}

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") console.error(`\nPort ${PORT} is already in use. Eluvo may already be running: try http://localhost:${PORT}/\nIf it is something else, add PORT=8788 to server/.env and start again.\n`);
  else console.error("\nThe server could not start:", err.message, "\n");
  process.exit(1);
});
// Resolves with the port once the server is listening. tools/start.mjs waits for this before opening the browser.
export const started = new Promise((resolve) => {
  server.listen({ port: PORT, host: HOST || undefined }, () => {
    const port = server.address().port; // the real port, which matters when PORT is 0
    console.log(`Eluvo server on http://localhost:${port}/quest.html`);
    // A call on Claude Code does not need the key; with no accounts, only /api/chat does.
    // With accounts on, the owner's own replies (Live and typed) use Claude Code; everyone else needs the key.
    const brainLine = hasChat ? "ready"
      : ACCOUNTS && LIVE_BRAIN === "claude-code" ? "the owner's replies use Claude Code; everyone else needs ANTHROPIC_API_KEY"
      : LIVE && LIVE_BRAIN === "claude-code" ? "Live replies use Claude Code; typing needs ANTHROPIC_API_KEY" : "MISSING: set ANTHROPIC_API_KEY";
    console.log(`  Kim's brain  (Claude ${MODEL}): ${brainLine}`);
    console.log(`  Kim's voice  (ElevenLabs):     ${hasTts ? "ready" : "off: set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID"}`);
    console.log(`  Kim's ears   (${STT_PROVIDER || "none"}):${" ".repeat(Math.max(1, 16 - (STT_PROVIDER || "none").length))}${hasStt ? "ready" : "off: set ELEVENLABS_API_KEY or OPENAI_API_KEY"}`);
    console.log(`  Access code: ${ACCESS_CODE ? "on" : "off"}   Allowed sites: ${ORIGINS.join(", ")}   Reachable from: ${HOST === "127.0.0.1" || HOST === "localhost" ? "this computer only" : "any computer that can reach this one"}`);
    console.log(`  Kim's face   (Live):           ${LIVE ? `on (liveBrain: ${LIVE_BRAIN})` : LIVE_REFUSED ? "off: needs an access code" : "off"}`);
    const ownerLine = ownerAccountLine();
    if (ownerLine) console.log(ownerLine);
    if (PDF_SANDBOX && !PDF_SANDBOX.prlimit) console.log("  Uploaded PDFs: prlimit was not found, so the PDF reader runs without a memory and CPU limit (its time limit still holds).");
    if (ACCOUNTS && !PUBLIC_HOSTS.length) console.log("  Public name: none set, so people can only sign in on this computer. For a tunnel or a host, set PUBLIC_HOST in server/.env.");
    console.log(`  Accounts:    ${ACCOUNTS ? `on (owner ${maskEmail(OWNER_EMAIL)})` : "off"}`);
    if (LIVE_REFUSED) console.log("Live needs an access code when other computers can reach this server. Set ACCESS_CODE in server/.env.");
    // What a stop or a crash left behind: open calls are ended, and every session still waiting gets its summary.
    try {
      summaryWorker?.sweepAtStartup();
    } catch (err) {
      console.error("[profile] the start-up sweep failed:", err?.code || err?.name || "error");
    }
    resolve(port);
  });
});
