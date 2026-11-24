// What `node tools/start.mjs --live` does before the server starts. Every outside effect is passed in, so the
// decisions can be tested without Docker. It never throws for an expected problem: it says why and returns
// { live: false }, and the site starts without video calls (the call page then says they are off).
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HASHES } from "./fetch-vad.mjs";
import { HASHES as TURN_HASHES } from "./fetch-turn.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const COMPOSE_FILE = "live/docker-compose.live.yml";
// The one source of truth for Whisper's port: the same WHISPER_PORT variable (default 8002) that
// live/docker-compose.live.yml publishes it on. The owner's saved settings come first, then the environment.
export const DEFAULT_WHISPER_PORT = "8002";
export const whisperPort = (saved = {}, env = {}) => String(env.WHISPER_PORT || saved.WHISPER_PORT || DEFAULT_WHISPER_PORT);
export const partsFor = (port) => ({
  kokoro: "http://127.0.0.1:8880/health",
  whisper: `http://127.0.0.1:${port}/health`,
  avatar: "http://127.0.0.1:4040/health",
});
export const defaultsFor = (port) => ({
  STT_PROVIDER: "openai",
  OPENAI_BASE_URL: `http://127.0.0.1:${port}`,
  AVATAR_BASE_URL: "http://127.0.0.1:4040",
  AVATAR_NAME: "kim",
  LLM_BACKEND: "claude-code",
  WHISPER_MODEL: "Systran/faster-whisper-small.en", // the model live/docker-compose.live.yml loads
  // Measured on the first portrait 2026-11-19 (live/README.md); classes 1, 2 and 6 halve the head movement.
  AVATAR_EMO_MAP: "neutral:4,warm:7,happy:7,concerned:4,surprised:3",
});
const WAIT_MS = 900_000;
const RESTART_WAIT_MS = 180_000; // a restarted Whisper or Kokoro answers again well inside this
const PROGRESS_MS = 30_000;
const LABELS = { kokoro: "Kokoro (her voice)", whisper: "Whisper (her hearing)", avatar: "the avatar (her face)" };

// AVATAR_ICE_SERVERS has two readers. The avatar service reads plain addresses separated by commas. The Node server
// also reads a JSON list (the only form that can carry a relay's user name and password) and hands it to the browser.
// The JSON form given to the avatar service fails every video session ("malformed uri: invalid scheme", measured
// 2026-11-24), so the service gets a plain list or none.
export const avatarIceServers = (value) => (typeof value !== "string" || /^\s*\[/.test(value) ? "" : value);

// Which Compose is installed: the plugin (`docker compose`) or the standalone `docker-compose` program.
function detectCompose(run) {
  if (run("docker", ["compose", "version"]).status === 0) return { cmd: "docker", pre: ["compose"] };
  if (run("docker-compose", ["version"]).status === 0) return { cmd: "docker-compose", pre: [] };
  return null;
}

// run(cmd, args) -> { status }, waitForParts(parts, ms, opts), exists(path) -> bool, log(line), env: where LIVE and
// the defaults are set. saved: the values already in server/.env, which the defaults must not override.
// hearing({ baseUrl, model }) and voice({ baseUrl }) -> { ok } (server/live/hearing.mjs): the checks that Whisper
// really writes down speech and Kokoro really speaks. Left out (tests of the other decisions), nothing is checked.
export async function bringUpLive({ run, waitForParts, exists, log, env, saved = {}, hearing = null, voice = null }) {
  const off = (why) => {
    log(why);
    log("Starting without Live. Kim cannot take video calls until it is on.");
    env.LIVE = "0";
    return { live: false, why };
  };

  const port = whisperPort(saved, env);
  const PARTS = partsFor(port);
  const vadDir = path.join(root, "vendor", "vad");
  if (!Object.keys(HASHES).every((name) => exists(path.join(vadDir, name)))) {
    log("Live: fetching the voice-detection files (one time)...");
    const r = run(process.execPath, [path.join(root, "tools", "live", "fetch-vad.mjs")]);
    if (r.status !== 0) return off("Live could not get its voice-detection files, so it cannot start. Check your internet connection, then try again.");
  }
  // The end-of-turn model is optional: without it Kim waits for a plain pause before answering, as before.
  const turnDir = path.join(root, "vendor", "turn");
  if (!Object.keys(TURN_HASHES).every((name) => exists(path.join(turnDir, name)))) {
    log("Live: fetching the end-of-turn model (one time)...");
    const r = run(process.execPath, [path.join(root, "tools", "live", "fetch-turn.mjs")]);
    if (r.status !== 0) log("Live could not get its end-of-turn model, so Kim will wait for a plain pause before answering. To add it later, run: node tools/live/fetch-turn.mjs");
  }

  if (run("docker", ["--version"]).status !== 0) return off("Live needs Docker, and Docker was not found on this computer. Install Docker with the NVIDIA runtime, then try again.");

  log("Live: starting Kim's face, voice and hearing with Docker.");
  log("The first start builds engines and takes 5 to 15 minutes. Later starts are much quicker.");
  // Compose reads its settings from the environment, so the owner's server/.env values must be passed to it.
  // The avatar container shares the computer's network, so it always gets a password: a random one for this run if none is set.
  const token = env.AVATAR_API_TOKEN || saved.AVATAR_API_TOKEN || crypto.randomBytes(24).toString("hex");
  if (!env.AVATAR_API_TOKEN) env.AVATAR_API_TOKEN = token; // the server must use the same one
  const merged = { ...saved, ...env };
  const composeEnv = { ...merged, AVATAR_API_TOKEN: token, AVATAR_ICE_SERVERS: avatarIceServers(merged.AVATAR_ICE_SERVERS) };
  const compose = detectCompose(run);
  if (!compose) return off("Docker Compose is not installed. Install the Docker Compose plugin, or the docker-compose program.");
  const shown = [compose.cmd, ...compose.pre].join(" ");
  if (run(compose.cmd, [...compose.pre, "-f", COMPOSE_FILE, "up", "-d"], { env: composeEnv }).status !== 0) return off("Docker could not start Live's parts. Run `" + shown + " -f " + COMPOSE_FILE + " up -d` to see why.");

  const started = Date.now();
  const timer = setInterval(() => log(`  Live: still starting (${Math.round((Date.now() - started) / 1000)} s)...`), PROGRESS_MS);
  timer.unref?.();
  let ready;
  try {
    ready = await waitForParts(PARTS, WAIT_MS, {});
  } finally {
    clearInterval(timer);
  }
  for (const name of Object.keys(PARTS)) if (ready[name]) log(`  ${LABELS[name]}: ready`);
  const missing = Object.keys(PARTS).filter((name) => !ready[name]);
  if (missing.length) return off(`Live is not ready: ${missing.map((n) => LABELS[n]).join(", ")} did not answer in time. Check with \`${shown} -f ${COMPOSE_FILE} logs\`.`);

  // Answering is not working. On 2026-11-23 Whisper's container had lost the graphics card: it answered its health
  // address, then failed every transcription, and Kim never answered anyone. A restart of the container fixed it,
  // so a part that fails its real check is restarted once and checked again.
  const defaults = defaultsFor(port);
  const again = async (name, check) => {
    log(`  ${LABELS[name]}: checking that it really ${name === "whisper" ? "writes down speech" : "speaks"}...`); // a cold Whisper loads its model first: this can take a minute
    const first = await check();
    if (first.ok) return first;
    log(`  ${LABELS[name]}: answers, but ${name === "whisper" ? "could not write down a test sentence" : "could not speak a test word"}. Restarting it...`);
    run(compose.cmd, [...compose.pre, "-f", COMPOSE_FILE, "restart", name], { env: composeEnv });
    await waitForParts({ [name]: PARTS[name] }, RESTART_WAIT_MS, {});
    log(`  ${LABELS[name]}: back up, checking again...`);
    return check();
  };
  if (voice) {
    const v = await again("kokoro", () => voice({ baseUrl: new URL(PARTS.kokoro).origin }));
    if (!v.ok) return off(`Live is not ready: ${LABELS.kokoro} is running but could not speak a test word, even after a restart. Check with \`${shown} -f ${COMPOSE_FILE} logs kokoro\`.`);
  }
  // Only the Whisper this file starts is checked: hearing set to another address or another service is the owner's.
  const provider = env.STT_PROVIDER || saved.STT_PROVIDER || defaults.STT_PROVIDER;
  const base = String(env.OPENAI_BASE_URL || saved.OPENAI_BASE_URL || defaults.OPENAI_BASE_URL).replace(/\/+$/, "");
  if (hearing && provider === defaults.STT_PROVIDER && base === defaults.OPENAI_BASE_URL) {
    // the model the server will ask for (server.mjs: WHISPER_MODEL, else OPENAI_STT_MODEL)
    const model = env.WHISPER_MODEL || saved.WHISPER_MODEL || env.OPENAI_STT_MODEL || saved.OPENAI_STT_MODEL || defaults.WHISPER_MODEL;
    const h = await again("whisper", () => hearing({ baseUrl: base, model }));
    if (h.ok) log(`  ${LABELS.whisper}: wrote down a test sentence`);
    else {
      log("Kim cannot hear right now: Whisper is running but did not write down a test sentence, even after a restart.");
      log(`Calls still start, and she can read what people type to her. To see why, run \`${shown} -f ${COMPOSE_FILE} logs whisper\`.`);
    }
  }

  for (const [key, value] of Object.entries(defaults)) {
    if (!env[key] && !saved[key]) env[key] = value;
  }
  env.LIVE = "1";
  log("Kim's face (Live): ready");
  return { live: true };
}
