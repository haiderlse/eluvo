// Builds the generated parts of the site from their one source, artifact/c-quest.html (the call page and the rules).
//   node tools/build-site.mjs
// Writes:
//   quest.html                 "Call an AI professional": the source page inside the app shell, with the Live scripts
//   server/rules-kim-<mode>.txt  Kim's instructions for C-Quest and for free chat, used by the server on a call
//   server/rules.txt           the C-Quest set again, for /api/chat
//   every page                 the top bar and the tab bar, copied in from tools/shell.html (the account pages too,
//                              with the site's addresses one folder up)
//   sw.js                      only its VERSION line: a hash of the shell's files, so a release replaces the old cache
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(root, "artifact/c-quest.html"), "utf8");

// The instructions live in the page as named parts, with the function that puts them together.
const rulesBlock = /\/\/ RULES-BEGIN\n([\s\S]*?)\n\s*\/\/ RULES-END/.exec(src);
if (!rulesBlock) throw new Error("Could not find the instructions in artifact/c-quest.html");
const rulesFor = new Function(rulesBlock[1] + "; return rulesFor;")();
const PERSONA = "kim", MODES = ["quest", "free"];   // one AI professional
for (const mode of MODES) fs.writeFileSync(path.join(root, `server/rules-${PERSONA}-${mode}.txt`), rulesFor(PERSONA, mode) + "\n");
const rules = rulesFor(PERSONA, "quest");
fs.writeFileSync(path.join(root, "server/rules.txt"), rules + "\n");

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
function withShell(html, file, { deep = false } = {}) {
  const appJs = deep ? up(APP_JS) : APP_JS, top = deep ? up(SHELL_TOP) : SHELL_TOP, tabs = deep ? up(SHELL_TABS) : SHELL_TABS;
  const bare = html.replace(/<!-- shell:(top|tabs) -->[\s\S]*?<!-- \/shell:\1 -->\n?/g, "");
  if (bare.split(appJs).length !== 2 || bare.split("</main>").length !== 2) throw new Error(`${file} needs one ${appJs} and one </main>`);
  return bare.replace(appJs, () => top + "\n" + appJs).replace("</main>", () => "</main>\n" + tabs);
}
const STATIC_PAGES = ["index.html", "coaches.html", "providers.html", "more.html", "offline.html", "person.html", "about.html", "404.html"];   // written by hand
const ACCOUNT_PAGES = ["account/index.html", "account/signup.html", "account/legal.html", "account/profile.html", "account/admin.html", "account/reset.html"];   // written by hand, one folder down
for (const f of [...STATIC_PAGES, ...ACCOUNT_PAGES]) {
  const file = path.join(root, f), html = fs.readFileSync(file, "utf8"), next = withShell(html, f, { deep: ACCOUNT_PAGES.includes(f) });
  if (next !== html) fs.writeFileSync(file, next);
}

const TITLE = "Call an AI professional · Eluvo";
const DESCRIPTION = "Call Kim, Eluvo's AI professional, on a video call. Speak or type about work or study, and leave with one small step. Kim is an AI modelled on Kim's coaching approach, not Kim herself.";
const page = `<!doctype html>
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
<meta property="og:image" content="https://haiderlse.github.io/eluvo/og.png">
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
fs.writeFileSync(path.join(root, "quest.html"), withShell(page, "quest.html"));

const config = path.join(root, "config.js");
if (!fs.existsSync(config)) {
  fs.writeFileSync(config, `// Where the Eluvo server lives (the small program in /server that holds the API keys).
//   ""  means "the same address as this page": use this when you open the site from the server itself.
//   When the site is on GitHub Pages and the server runs somewhere else, put the server's address here,
//   for example  window.ELUVO_API = "https://your-eluvo-server.example.com";
window.ELUVO_API = "";
`);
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

console.log("Built quest.html (" + page.length + " bytes), server/rules.txt (" + rules.length + " characters), " + MODES.length + " rules files, and sw.js version " + version + ".");
