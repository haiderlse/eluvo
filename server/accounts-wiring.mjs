// Everything the server has only when accounts are on (OWNER_EMAIL is set): the database, sign-in, profiles, files,
// the owner's page, summaries, and what a live call needs to know about the signed-in person.
// server.mjs loads this file with import() and only then, so with accounts off nothing here is loaded: not
// profile/db.mjs, and so not node:sqlite, which an older Node does not have.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBrain } from "./live/brain.mjs";
import { openDb, checkpoint } from "./profile/db.mjs";
import { createStore } from "./profile/store.mjs";
import { createAuthRoutes } from "./auth/routes.mjs";
import { createSessions } from "./auth/tokens.mjs";
import { createAddressGuard, parsePublicHosts } from "./auth/http.mjs";
import { linkedinSettings, checkPublicUrl } from "./auth/linkedin.mjs";
import { backendFor, canTalk } from "./profile/backend.mjs";
import { createRecorder } from "./profile/recorder.mjs";
import { emailOk } from "./auth/password.mjs";
import { readLimit, createWorkGate } from "./auth/limits.mjs";
import { createSummarizer } from "./profile/summary.mjs";
import { createSummaryWorker } from "./profile/worker.mjs";
import { modelForUser } from "./profile/model.mjs";
import { profileLine } from "./profile/profile-line.mjs";
import { createProfileRoutes } from "./profile/routes.mjs";
import { createAdminRoutes } from "./profile/admin-routes.mjs";
import { createFileRoutes } from "./profile/file-routes.mjs";
import { createStoryRoutes } from "./profile/story-routes.mjs";
import { createJourneyRoutes } from "./profile/journey-routes.mjs";
import { createGuideRoutes } from "./guide/routes.mjs";
import { createVoiceRoutes } from "./voice/routes.mjs";
import { createSpeaker } from "./voice/speaker.mjs";
import { createFileStore, parseFilesKey, detectSandbox } from "./profile/files.mjs";

const MIN_SETUP_TOKEN = 24; // as auth/routes.mjs requires

// env: the settings. ownerEmail: OWNER_EMAIL, normalised. dataDir: where the database and the files are kept.
// legalFacts: what the privacy notice says about speech and the voice. HttpError, send, readJson, readBody, limit,
// requireAccess, visitor and numEnv are the server's own. A setting that is wrong stops the server with one plain line.
export function wireAccounts({ env, ownerEmail: OWNER_EMAIL, dataDir: DATA_DIR, legalFacts: LEGAL_FACTS, HttpError, send, readJson, readBody, limit, requireAccess, visitor, numEnv }) {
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
        guidePerDay: readLimit(env, "GUIDE_PER_DAY", { def: 40, min: 1, max: 1000 }), // the journey's AI tasks answered per person per day
        sayPerDay: readLimit(env, "SAY_PER_DAY", { def: 60, min: 1, max: 1000 }), // sentences spoken per person per day
      };
    } catch (err) {
      console.error(`\n${err.message} Fix it in server/.env, or remove the line to use the default.\n`);
      process.exit(1);
    }
  }
  const ACCOUNT_LIMITS = accountLimits();
  // How many requests of each kind of the account routes one visitor may make in a window (the server's limit()).
  const perWindow = { login: ACCOUNT_LIMITS.login, signup: ACCOUNT_LIMITS.signup, profile: 240, journey: 600, guide: 30, say: 30, export: 10, upload: ACCOUNT_LIMITS.upload, files: ACCOUNT_LIMITS.files, admin: 600 };

  const OWNER_SETUP_TOKEN = env.OWNER_SETUP_TOKEN || ""; // never printed
  function openStore() {
    if (!emailOk(OWNER_EMAIL)) {
      console.error("\nOWNER_EMAIL in server/.env is not an email address. Fix it, or remove the line to run without accounts.\n");
      process.exit(1);
    }
    return openDb(path.join(DATA_DIR, "cquest.db"));
  }
  const mainDb = openStore();
  const store = createStore(mainDb);
  // Live calls are saved through a connection of their own that gives up quickly when another writer holds the
  // database (the recorder tries again shortly), so a call is never frozen while a write waits. It never folds the
  // write-ahead log back into the file itself (that can take a while): the main connection does, on a timer.
  const liveStore = createStore(openDb(path.join(DATA_DIR, "cquest.db"), { busyTimeoutMs: 50, autoCheckpoint: false }));
  setInterval(() => {
    try {
      checkpoint(mainDb);
    } catch (err) {
      console.error("[profile] the checkpoint failed:", err?.code || err?.name || "error");
    }
  }, numEnv("DB_CHECKPOINT_MS") ?? 60 * 1000).unref();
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
  const PUBLIC_HOSTS = publicHosts();
  // Ends a person's live call from outside it: when they sign out, and (for the profile routes) when they delete
  // their account ("account_deleted") or turn off AI replies ("consent_withdrawn"). The server hands over the live
  // socket once it is attached (setLiveSockets).
  let liveSockets = null;
  const endLiveFor = (userId, why) => liveSockets?.closeUser(userId, why) ?? 0;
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
  const LINKEDIN = linkedinOrExit();
  const accounts = createAuthRoutes({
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
  });
  // Which Claude answers a person: the owner's subscription (Claude Code) is for the owner only; everyone else
  // is answered through the API key, or not at all (profile/backend.mjs).
  const WHO = { ownerEmail: OWNER_EMAIL };
  const brainEnvFor = (user) => backendFor(user, env, WHO).env;
  const mayTalk = (user) => canTalk(user, store, env, WHO);
  // A brain for one person: their backend, and their sign-up basics as a PROFILE: line before every message.
  // The line is read when the brain is made (the start of a call, a mode switch). Never logged.
  // what comes before each message Kim is sent: the person's PROFILE: line, then the MOMENT: line of a call started from a step
  const brainForUser = (user, { persona, mode, moment = '' }) => createBrain(brainEnvFor(user), { persona, mode, profile: [profileLine(store.getFields(user.id)), moment].filter(Boolean).join('\n') });
  // Told when a saved session starts and ends: the summary worker (profile/worker.mjs) turns each ended session into
  // profile values, one at a time. Whose model writes a summary follows the same rule as their replies: the owner's
  // subscription for the owner only, the API key for everyone else, and with no key their summaries wait.
  const summarizer = createSummarizer({ store, modelFor: (user) => modelForUser(user, env, WHO) });
  const summaryWorker = createSummaryWorker({ store, summarizer });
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
  const files = fileStore();
  // What holds the PDF reader (pdftotext) in on this machine, looked for once: prlimit for a memory and CPU limit,
  // and unshare for no network when ordinary users may do that here (profile/files.mjs detectSandbox).
  const PDF_SANDBOX = files ? detectSandbox() : null;
  // How many files have their text read at once, for uploads and for the owner's look at a file's words together:
  // two at a time, four more waiting, then "try again" (auth/limits.mjs createWorkGate).
  const fileReads = createWorkGate({ max: 2, queue: 4 });
  // Your profile: what a signed-in person can see, change, download and delete (profile/routes.mjs).
  const profileRoutes = createProfileRoutes({
    store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin,
    dataDir: DATA_DIR, legalFacts: LEGAL_FACTS, endLiveFor, files,
  });
  // The page's story and free chat, kept for the signed-in person (profile/story-routes.mjs). A story brought in from
  // a browser is a session like any other: it goes to be summarised.
  const storyRoutes = createStoryRoutes({ store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, onEnded: (id) => summaryWorker.sessionEnded(id), extractionsPerDay: ACCOUNT_LIMITS.extractionsPerDay });
  // The journey kept for the signed-in person, an area at a time (profile/journey-routes.mjs).
  const journeyRoutes = createJourneyRoutes({ store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin });
  // The journey's eight AI tasks (guide/routes.mjs): answered by the model that may answer that person, two at a time.
  const guideRoutes = createGuideRoutes({ HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, mayTalk, modelFor: (user) => modelForUser(user, env, WHO), gate: createWorkGate({ max: 2, queue: 4 }), perDay: ACCOUNT_LIMITS.guidePerDay });
  // The voice that says a person's own sentence in the Goals clip (voice/speaker.mjs): Kokoro, on this computer, in the
  // clips' voice. It is on when its Python is there: VOICE_PYTHON, or the one installed under the home folder
  // (~/.local/share/eluvo/voice/venv). The worker is started when first asked and gets no setting but the VOICE_ ones.
  function speaker() {
    const home = env.HOME ? path.join(env.HOME, ".local", "share", "eluvo", "voice") : null;
    const installed = home ? path.join(home, "venv", "bin", "python") : null;
    const python = env.VOICE_PYTHON ?? (installed && fs.existsSync(installed) ? installed : "");
    if (!python) return null;
    const cwd = env.VOICE_DIR || (home && fs.existsSync(home) ? home : undefined);
    const passed = Object.fromEntries(Object.entries(env).filter(([name]) => name.startsWith("VOICE_")));
    return createSpeaker({
      python, script: env.VOICE_SCRIPT || fileURLToPath(new URL("./voice/say.py", import.meta.url)), args: [env.VOICE_NAME || "bf_emma", env.VOICE_SPEED || "0.9"], cwd,
      env: { PATH: env.PATH, HOME: env.HOME, LANG: env.LANG, HF_HUB_OFFLINE: "1", ...passed }, // the voice's files are already on this computer: it asks no one for them
    });
  }
  const voiceRoutes = createVoiceRoutes({ HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, speaker: speaker(), perDay: ACCOUNT_LIMITS.sayPerDay });
  // A file's text is read into the profile on the summary worker's own line, with the uploader's own model.
  const fileRoutes = createFileRoutes({ store, files, summarizer, worker: summaryWorker, HttpError, readBody, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, ownerEmail: OWNER_EMAIL, extractionsPerDay: ACCOUNT_LIMITS.extractionsPerDay, sandbox: PDF_SANDBOX, reads: fileReads });
  // The owner's page (profile/admin-routes.mjs): the owner only, every look logged, every list paged.
  const adminRoutes = createAdminRoutes({ store, HttpError, readJson, send, limit, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin, ownerEmail: OWNER_EMAIL, worker: summaryWorker, files, sandbox: PDF_SANDBOX, reads: fileReads });
  // A live call still open in the database whose person has no live socket any more is ended and summarised
  // (profile/worker.mjs sweepLive). The socket registry knows who is connected.
  setInterval(() => {
    try {
      summaryWorker.sweepLive((userId) => liveSockets?.hasUser(userId) ?? false);
    } catch (err) {
      console.error("[profile] the live sweep failed:", err?.code || err?.name || "error");
    }
  }, numEnv("LIVE_SWEEP_MS") ?? 60 * 1000).unref();
  // What to say at start-up while there is no owner account yet. The token itself is never printed.
  function ownerAccountLine() {
    if (store.ownerExists()) {
      // The setup code has done its job. Left in the settings, it is one more secret to look after.
      return OWNER_SETUP_TOKEN ? "  Owner account: made. OWNER_SETUP_TOKEN is still set in server/.env. It is not needed any more: remove that line." : "";
    }
    if (OWNER_SETUP_TOKEN.length < MIN_SETUP_TOKEN) {
      return `  Owner account: not made yet, and OWNER_SETUP_TOKEN is missing or shorter than ${MIN_SETUP_TOKEN} characters. Set it in server/.env, then start again.`;
    }
    return "  Owner account: not made yet. Open account/signup.html?setup=1 and enter your setup code.";
  }

  // The account routes, in the order they are asked. True when one of them answered.
  // Sign-up, sign-in, /api/me and the legal texts answer for themselves.
  async function route(req, res, pathname, searchParams) {
    if (await accounts.route(req, res, pathname)) return true;
    if (await profileRoutes.route(req, res, pathname)) return true;
    if (await storyRoutes.route(req, res, pathname)) return true;
    if (await journeyRoutes.route(req, res, pathname)) return true;
    if (await guideRoutes.route(req, res, pathname)) return true;
    if (await voiceRoutes.route(req, res, pathname)) return true;
    if (await adminRoutes.route(req, res, pathname, searchParams)) return true;
    if (await fileRoutes.route(req, res, pathname, searchParams)) return true;
    return false;
  }

  // What the live socket (live/ws.mjs) is given with accounts on: a call is for a signed-in person on this site's
  // own page, and it is saved as it happens.
  const liveDeps = {
    originOk: (req) => { try { accounts.requireOrigin(req); return true; } catch { return false; } },
    userOf: accounts.userOf,
    canTalk: mayTalk,
    record: ({ user, mode, persona }) => {
      summaryWorker.sessionStarting(user.id);
      return createRecorder({ store: liveStore, user, mode, persona, onEnded: (id) => summaryWorker.sessionEnded(id) });
    },
  };

  return {
    perWindow,
    userOf: accounts.userOf, requireUser: accounts.requireUser, requireOrigin: accounts.requireOrigin,
    mayTalk, brainForUser, route, liveDeps, voice: () => voiceRoutes.on(),
    setLiveSockets: (sockets) => { liveSockets = sockets; },
    publicHosts: PUBLIC_HOSTS, linkedin: Boolean(LINKEDIN), pdfSandbox: PDF_SANDBOX, ownerAccountLine,
    // What a stop or a crash left behind: open calls are ended, and every session still waiting gets its summary.
    sweepAtStartup: () => summaryWorker.sweepAtStartup(),
  };
}
