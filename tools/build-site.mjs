// Builds the generated parts of the site from their one source, artifact/c-quest.html (the call page and the rules).
//   node tools/build-site.mjs
// Writes:
//   quest.html                 "Call an AI professional": the source page inside the app shell, with the Live scripts
//   server/rules-kim-<mode>.txt  Kim's instructions for C-Quest and for free chat, used by the server on a call
//   server/rules.txt           the C-Quest set again, for /api/chat
//   every page                 the top bar and the tab bar, copied in from tools/shell.html (the account pages too,
//                              with the site's addresses one folder up)
//   sw.js                      only its VERSION line: a hash of the shell's files, so a release replaces the old cache
//   manifest.webmanifest       its description and shortcuts, which follow KIM_CALLS
//
// KIM_CALLS: the one switch for calls with Kim (the live video call). The owner paused them in December 2026
// ("remove the Kim live video for now"). While it is false:
//   - quest.html is a short "Calls with Kim are paused for now" page with a way back, and loads none of the Live scripts
//     (so nothing opens /api/live);
//   - everything marked data-kim-call in the pages and in tools/shell.html (the Kim tab, the "Talk to Kim" links) is
//     written with hidden;
//   - every page's <html> says data-kim-calls="off", which the map (journey/main.mjs) and the sign-in pages
//     (account/account.js) read, so they offer no call and send nobody to the call page;
//   - the installed app has no "Call Kim" shortcut.
// To bring the calls back: set it to true and run node tools/build-site.mjs. The Live code, the server's /api/live and
// Kim's avatar (live/) are untouched either way.
// Imported (as the tests do) it writes nothing: questPage(on) gives quest.html as it is built with the calls on or off.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KIM_CALLS = false;

// run as node tools/build-site.mjs (and not imported): only then are files written
const MAIN = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(root, "artifact/c-quest.html"), "utf8");

// The instructions live in the page as named parts, with the function that puts them together.
const rulesBlock = /\/\/ RULES-BEGIN\n([\s\S]*?)\n\s*\/\/ RULES-END/.exec(src);
if (!rulesBlock) throw new Error("Could not find the instructions in artifact/c-quest.html");
const rulesFor = new Function(rulesBlock[1] + "; return rulesFor;")();
const PERSONA = "kim", MODES = ["quest", "free"];   // one AI professional
const rules = rulesFor(PERSONA, "quest");
if (MAIN) {
  for (const mode of MODES) fs.writeFileSync(path.join(root, `server/rules-${PERSONA}-${mode}.txt`), rulesFor(PERSONA, mode) + "\n");
  fs.writeFileSync(path.join(root, "server/rules.txt"), rules + "\n");
}

// The Live scripts carry a hash of their contents, so a browser never runs a cached old copy beside a newer server.
const versioned = (file) => file + "?v=" + crypto.createHash("sha256").update(fs.readFileSync(path.join(root, file))).digest("hex").slice(0, 8);

// Split the source into the parts that belong in <head> and the page itself.
const style = /<style>[\s\S]*?<\/style>/.exec(src)[0];
// the source's font stylesheet: the site's own (fonts/fonts.css), never another site's
const fonts = /<link rel="stylesheet" href="fonts\/fonts\.css">/.exec(src)[0];
const body = src.slice(src.indexOf("</style>") + "</style>".length).trim();

// The top bar and the tab bar are plain HTML in every page, from one source (tools/shell.html): the top bar first in
// the body, before app.js, and the tab bar straight after </main>, so the nav comes after the page in reading order.
// Putting them in again replaces what is there, so this can be run any number of times.
const shellSrc = fs.readFileSync(path.join(root, "tools/shell.html"), "utf8");
const shellPart = (name) => {
  const m = new RegExp(`<!-- shell:${name} -->[\\s\\S]*?<!-- /shell:${name} -->`).exec(shellSrc);
  if (!m) throw new Error(`Could not find the ${name} part in tools/shell.html`);
  return m[0];
};
const SHELL_TOP = shellPart("top"), SHELL_TABS = shellPart("tabs");
const APP_JS = '<script src="app.js"></script>';
// The account pages live one folder down (account/): the same two parts, with each of the site's own addresses one
// level up (index.html becomes ../index.html; the skip link's #main stays).
const up = (html) => html.replace(/\b(href|src)="(?![a-z]+:|#|\/|\.\.\/)([^"]+)"/g, '$1="../$2"');
function withShell(html, file, { deep = false, on = KIM_CALLS } = {}) {
  const appJs = deep ? up(APP_JS) : APP_JS, top = deep ? up(SHELL_TOP) : SHELL_TOP, tabs = deep ? up(SHELL_TABS) : SHELL_TABS;
  const bare = html.replace(/<!-- shell:(top|tabs) -->[\s\S]*?<!-- \/shell:\1 -->\n?/g, "");
  if (bare.split(appJs).length !== 2 || bare.split("</main>").length !== 2) throw new Error(`${file} needs one ${appJs} and one </main>`);
  return kimSwitch(bare.replace(appJs, () => top + "\n" + appJs).replace("</main>", () => "</main>\n" + tabs), on);
}
// KIM_CALLS in a page: hidden on each data-kim-call, and data-kim-calls="off" on <html> while the calls are paused.
// Each is put in again from scratch, so flipping the switch and rebuilding is all it takes.
function kimSwitch(html, on) {
  return html.replace(/ data-kim-call( hidden)?(?=[\s>])/g, on ? " data-kim-call" : " data-kim-call hidden")
    .replace(/<html lang="en"( data-kim-calls="off")?>/, on ? '<html lang="en">' : '<html lang="en" data-kim-calls="off">');
}
const STATIC_PAGES = ["index.html", "coaches.html", "providers.html", "more.html", "offline.html", "person.html", "about.html", "404.html"];   // written by hand
const ACCOUNT_PAGES = ["account/index.html", "account/signup.html", "account/legal.html", "account/profile.html", "account/admin.html", "account/reset.html"];   // written by hand, one folder down
if (MAIN) for (const f of [...STATIC_PAGES, ...ACCOUNT_PAGES]) {
  const file = path.join(root, f), html = fs.readFileSync(file, "utf8"), next = withShell(html, f, { deep: ACCOUNT_PAGES.includes(f) });
  if (next !== html) fs.writeFileSync(file, next);
}

const TITLE = "Call an AI professional · Eluvo";
const DESCRIPTION = "Call Kim, Eluvo's AI professional, on a video call. Speak or type about work or study, and leave with one small step. Kim is an AI modelled on Kim's coaching approach, not Kim herself.";
const callPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="icon" type="image/png" href="favicon.png">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
<title>${TITLE}</title>
<meta name="description" content="${DESCRIPTION}">
<meta name="theme-color" content="#3B2E6B">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Eluvo">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Eluvo">
<meta property="og:title" content="${TITLE}">
<meta property="og:description" content="A video call with Kim, Eluvo's AI professional. Speak or type, any hour.">
<meta property="og:image" content="https://eluvo.theclarus.org/og.png">
<meta name="twitter:card" content="summary_large_image">
${fonts}
<link rel="stylesheet" href="app.css">
${style}
<!-- This page is generated from artifact/c-quest.html by tools/build-site.mjs. Edit that file, then rebuild. -->
<script src="config.js"></script>
<script src="${versioned("live-turn.js")}" defer></script>
<script src="${versioned("live-media.js")}" defer></script>
<script src="${versioned("live-state.js")}" defer></script>
<script src="${versioned("live.js")}" defer></script>
</head>
<body class="app" data-page="ai" data-title="AI professional">
<script src="app.js"></script>
${body}
</body>
</html>
`;
// While the calls are paused, quest.html is this instead: anyone landing on the old address (a bookmark, the installed
// app's old shortcut, a link from elsewhere) is told so and given a way back. No Live script, so no call is opened.
const PAUSED_TITLE = "Calls with Kim are paused · Eluvo";
const pausedPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="icon" type="image/png" href="favicon.png">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
<title>${PAUSED_TITLE}</title>
<meta name="description" content="Calls with Kim, Eluvo's AI professional, are paused for now. Your map and talking to a person still work.">
<meta name="theme-color" content="#3B2E6B">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Eluvo">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Eluvo">
<meta property="og:title" content="${PAUSED_TITLE}">
<meta property="og:description" content="Calls with Kim are paused for now. Your map and talking to a person still work.">
<meta property="og:image" content="https://eluvo.theclarus.org/og.png">
<meta name="twitter:card" content="summary_large_image">
${fonts}
<link rel="stylesheet" href="app.css">
<style>
  .paused{min-height:100%;display:grid;align-content:center;justify-items:center;gap:12px;text-align:center}
  .paused p{margin:0;max-width:32ch} .paused .app-btn{min-width:220px}
</style>
<!-- This page is generated by tools/build-site.mjs while KIM_CALLS is false. The call page itself is artifact/c-quest.html. -->
</head>
<body class="app" data-page="" data-title="Kim">
<script src="app.js"></script>
<main class="app-main" id="main" tabindex="-1">
  <div class="app-pad paused">
    <h1 class="app-h1">Calls with Kim are paused for now</h1>
    <p class="app-muted">Your map still works, and you can talk to a person.</p>
    <a class="app-btn app-btn-plum" href="index.html">Back to my map</a>
    <a class="app-btn app-btn-line" href="person.html">Talk to a person</a>
  </div>
</main>
</body>
</html>
`;
// quest.html as it is built with the calls on (the call page) or off (the note)
export const questPage = (on = KIM_CALLS) => withShell(on ? callPage : pausedPage, "quest.html", { on });
const page = KIM_CALLS ? callPage : pausedPage;
if (MAIN) {
  fs.writeFileSync(path.join(root, "quest.html"), questPage());

  // The installed app (manifest.webmanifest): the "Call Kim" shortcut and the call in its description only with KIM_CALLS.
  const manifestPath = path.join(root, "manifest.webmanifest");
  const manifest = fs.readFileSync(manifestPath, "utf8");
  const CALL_SHORTCUT = '    { "name": "Call an AI professional", "short_name": "Call Kim", "url": "quest.html" },\n';
  const DESCRIPTION_ON = "Elevating lives. Call an AI professional about your working life, or talk to a person.";
  const DESCRIPTION_OFF = "Elevating lives. Map your working life, or talk to a person.";
  const MAP_SHORTCUT = /^ {4}\{ "name": "My map"[^\n]*\n/m;
  if (!MAP_SHORTCUT.test(manifest) || !/"description": "[^"]*"/.test(manifest)) throw new Error("Could not find the description and the My map shortcut in manifest.webmanifest");
  const nextManifest = manifest.replace(CALL_SHORTCUT, "")
    .replace(MAP_SHORTCUT, (line) => line + (KIM_CALLS ? CALL_SHORTCUT : ""))
    .replace(/"description": "[^"]*"/, `"description": "${KIM_CALLS ? DESCRIPTION_ON : DESCRIPTION_OFF}"`);
  if (nextManifest !== manifest) fs.writeFileSync(manifestPath, nextManifest);

  const config = path.join(root, "config.js");
  if (!fs.existsSync(config)) {
    fs.writeFileSync(config, fs.readFileSync(path.join(root, 'tools', 'config.default.js'), 'utf8'));
}

  // The service worker's cache is named after a hash of the shell's files (its own SHELL list), quest.html included.
  const swPath = path.join(root, "sw.js");
  const sw = fs.readFileSync(swPath, "utf8");
  const shellLine = /^const SHELL = (\[[^\n]*\]);$/m.exec(sw);
  if (!shellLine || !/^const VERSION = '[0-9a-f]{12}';$/m.test(sw)) throw new Error("Could not find SHELL and VERSION in sw.js");
  const hash = crypto.createHash("sha256");
  for (const f of JSON.parse(shellLine[1].replaceAll("'", '"'))) hash.update(f + "\0").update(fs.readFileSync(path.join(root, f))).update("\0");
  const version = hash.digest("hex").slice(0, 12);
  fs.writeFileSync(swPath, sw.replace(/^const VERSION = '[0-9a-f]{12}';$/m, `const VERSION = '${version}';`));

  console.log("Built quest.html (" + (KIM_CALLS ? "the call page, " : "calls with Kim paused, ") + page.length + " bytes), server/rules.txt (" + rules.length + " characters), " + MODES.length + " rules files, and sw.js version " + version + ".");
}
