// Starts Eluvo on your own computer: installs what the server needs, asks for your keys once,
// starts the server and opens the site in your browser.
//   node tools/start.mjs            start
//   node tools/start.mjs --keys     ask for every key again (Enter keeps the one already saved)
//   node tools/start.mjs --no-open  start without opening the browser
//   node tools/start.mjs --live     also start Live (Kim's video calls, a photoreal face), which needs a GPU and Docker; see README.md
// On Windows double-click start.bat; on a Mac double-click start.command. Both run this file.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Writable } from "node:stream";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bringUpLive } from "./live/up.mjs";
import { waitForParts } from "./live/wait.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverDir = path.join(root, "server");
const envFile = path.join(serverDir, ".env");
const args = new Set(process.argv.slice(2));

function stop(message) {
  console.error("\n" + message + "\n");
  process.exit(1);
}

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20) stop(`Eluvo needs Node.js 20 or newer. This computer has ${process.versions.node}.\nGet the LTS version from https://nodejs.org, install it, then start again.`);

console.log("\nEluvo: starting on this computer\n");

// ---------- 1. what the server needs ----------
if (!fs.existsSync(path.join(serverDir, "node_modules", "@anthropic-ai", "sdk", "package.json"))) {
  console.log("Installing what the server needs. This happens once and takes a minute.\n");
  const r = spawnSync("npm install --no-audit --no-fund", { cwd: serverDir, stdio: "inherit", shell: true });
  if (r.status !== 0) stop("The install did not finish. Check your internet connection, then start again.");
  console.log("");
}

// ---------- 2. keys, kept in server/.env on this computer ----------
function readEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}
function setEnv(text, key, value) {
  const line = new RegExp("^[ \\t]*" + key + "[ \\t]*=.*$", "m");
  if (line.test(text)) return text.replace(line, () => key + "=" + value);
  return text.replace(/\n*$/, "\n") + key + "=" + value + "\n";
}

// Asks a question in the terminal. What is typed or pasted is not shown on screen.
const out = new Writable({
  write(chunk, encoding, done) {
    if (!out.hidden) process.stdout.write(chunk, encoding);
    done();
  },
});
async function askHidden(rl, label, alreadySaved) {
  const answer = new Promise((resolve) => rl.question("  " + label + (alreadySaved ? " (Enter keeps the saved one)" : "") + ": ", resolve));
  out.hidden = true;
  const value = (await answer).trim().replace(/^(["'])(.*)\1$/, "$2");
  out.hidden = false;
  process.stdout.write(value ? "saved (ends in " + value.slice(-4) + ")\n" : alreadySaved ? "kept\n" : "skipped\n");
  return value;
}

// Asks a question whose answer is not a secret, so it is shown as it is typed.
async function askPlain(rl, key, label, alreadySaved) {
  const value = (await new Promise((resolve) => rl.question("  " + label + (alreadySaved ? " (Enter keeps " + alreadySaved + ")" : "") + ": ", resolve))).trim();
  return value;
}

const firstRun = !fs.existsSync(envFile);
let envText = firstRun ? fs.readFileSync(path.join(serverDir, ".env.example"), "utf8").replace(/^# Copy this file to.*\n/, "# Your keys for Eluvo. This file stays on this computer.\n") : fs.readFileSync(envFile, "utf8");
const saved = readEnv(envText);
const has = (key) => Boolean(process.env[key] || saved[key]);
const askAll = firstRun || args.has("--keys");

if (process.stdin.isTTY && (askAll || !has("ANTHROPIC_API_KEY"))) {
  const rl = readline.createInterface({ input: process.stdin, output: out, terminal: true });
  const ask = async (key, label) => {
    const value = await askHidden(rl, label, Boolean(saved[key]));
    if (value) {
      saved[key] = value;
      envText = setEnv(envText, key, value);
    }
    return value;
  };
  console.log(askAll ? "Kim needs keys to talk. Paste each one and press Enter, or press Enter alone to skip it.\nWhat you paste stays hidden.\n" : "Kim cannot reply without an Anthropic API key. Paste it and press Enter, or press Enter alone to carry on without her.\nWhat you paste stays hidden.\n");
  const brain = await ask("ANTHROPIC_API_KEY", "Anthropic API key, for Kim's replies");
  if (brain && !brain.startsWith("sk-ant-")) console.log("    Check that one: Anthropic keys start with sk-ant-. It was saved as you gave it.");
  if (askAll) {
    await ask("ELEVENLABS_API_KEY", "ElevenLabs API key, for her voice and hearing");
    if (saved.ELEVENLABS_API_KEY) await ask("ELEVENLABS_VOICE_ID", "ElevenLabs Voice ID, the voice she speaks with");
    await ask("OPENAI_API_KEY", "OpenAI API key, only if Whisper should do the hearing");
    if (saved.OPENAI_API_KEY && !saved.ELEVENLABS_API_KEY) envText = setEnv(envText, "STT_PROVIDER", "openai");
  }
  if (askAll) {
    console.log("\nAccounts: with your email set, people sign up and sign in before they talk to Kim, and you are the owner.\nPress Enter alone to run without accounts.\n");
    const owner = await askPlain(rl, "OWNER_EMAIL", "Your email, for the owner account", saved.OWNER_EMAIL);
    if (owner && !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(owner)) console.log("    That does not look like an email address, so it was not saved.");
    else if (owner) {
      saved.OWNER_EMAIL = owner;
      envText = setEnv(envText, "OWNER_EMAIL", owner);
    }
    if (saved.OWNER_EMAIL && !(saved.OWNER_SETUP_TOKEN || "").trim()) {
      // The code that lets you, and nobody else, make the owner account. It is not shown here.
      saved.OWNER_SETUP_TOKEN = crypto.randomBytes(24).toString("hex");
      envText = setEnv(envText, "OWNER_SETUP_TOKEN", saved.OWNER_SETUP_TOKEN);
      console.log("    A setup code was saved as OWNER_SETUP_TOKEN in server/.env. To make your owner account, open\n    account/signup.html?setup=1 on the site, sign up with this email, and paste that code.");
    }
    if (saved.OWNER_EMAIL && !(saved.PUBLIC_HOST || "").trim()) {
      console.log("    People can sign in on this computer only. For a tunnel or a host, add PUBLIC_HOST to server/.env:\n    the name people reach the site by, such as quest.example.com.");
    }
  }
  rl.close();
  console.log("");
}
// Uploaded files (a CV) are kept encrypted. With accounts on and no key yet, one is made here, once. It is not shown.
if (saved.OWNER_EMAIL && !(saved.FILES_KEY || "").trim() && !process.env.FILES_KEY) {
  saved.FILES_KEY = crypto.randomBytes(32).toString("hex");
  envText = setEnv(envText, "FILES_KEY", saved.FILES_KEY);
  console.log("A key for uploaded files was saved as FILES_KEY in server/.env. Keep it with your back-ups: without it the files cannot be read.\n");
}
if (firstRun || envText !== fs.readFileSync(envFile, "utf8")) {
  fs.writeFileSync(envFile, envText, { mode: 0o600 });
  fs.chmodSync(envFile, 0o600); // the mode above only counts when the file is new: one that was already there is made private too (it holds the keys, FILES_KEY among them)
  console.log("Keys are kept in " + envFile + "\nThat file stays on this computer. To change a key later, edit it or start with --keys.\n");
}
// Accounts are kept with Node's built-in SQLite, which needs a newer Node than the rest of the server does.
if (has("OWNER_EMAIL") && (major < 22 || (major === 22 && minor < 13))) stop(`Accounts need Node.js 22.13 or newer. This computer has ${process.versions.node}.\nGet the LTS version from https://nodejs.org, or remove OWNER_EMAIL from server/.env to run without accounts.`);

// ---------- 3. the server, and the browser ----------
// Only this computer can reach the server, so nobody else on the network can spend the keys.
if (!process.env.HOST) process.env.HOST = "127.0.0.1";
if (args.has("--live")) {
  const run = (cmd, cmdArgs, opts = {}) => spawnSync(cmd, cmdArgs, { cwd: root, stdio: "inherit", ...opts });
  // the real checks: Whisper must write down a spoken sentence and Kokoro must speak (a cold Whisper loads its model first)
  const { checkHearing, checkVoice } = await import(pathToFileURL(path.join(serverDir, "live", "hearing.mjs")).href);
  const hearing = (o) => checkHearing({ ...o, timeoutMs: 90_000 });
  await bringUpLive({ run, waitForParts, exists: fs.existsSync, log: (line) => console.log(line), env: process.env, saved, hearing, voice: checkVoice });
  console.log("");
}
const { started } = await import(pathToFileURL(path.join(serverDir, "server.mjs")).href);
const port = await started;
const url = `http://localhost:${port}/`;

console.log(`\nEluvo is running. Open ${url}`);
console.log(`Call Kim at ${url}quest.html`);
console.log("Keep this window open while you use the site. Close it, or press Ctrl+C, to stop.\n");

if (!args.has("--no-open")) {
  const [cmd, cmdArgs] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, cmdArgs, { stdio: "ignore", detached: true });
    child.on("error", () => {}); // no browser opener on this computer: the address is printed above
    child.unref();
  } catch {}
}
