// Where the Eluvo server lives (the small program in /server that holds the API keys).
//   null  no server: a static copy of the site (GitHub Pages) with the map, the More pages and no calls with Kim. No
//         page asks for /api, and the call page says Kim isn't switched on for this site.
//   "https://your-eluvo-server.example.com"  a server somewhere else, for a static copy that does take calls.
//         Add that address to connect-src in the content security policy at the top of index.html, too.
// The Eluvo server itself (node tools/start.mjs) answers /config.js with "" (this same address), whatever this file says.
window.ELUVO_API = null;
