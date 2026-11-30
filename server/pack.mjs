// How a file of the site travels: packed, for a browser that takes it.
// The site tells everything between the server and the phone to leave its files alone (no-transform), so nothing in
// between packs them either. The server packs them itself.
import zlib from "node:zlib";

// The text the site is made of. Pictures and fonts are packed already.
export const PACKED = new Set([".html", ".js", ".mjs", ".css", ".svg", ".webmanifest"]);

// Which packing the browser takes, read from its Accept-Encoding header: Brotli first, then gzip, else null.
// "br;q=0" means "not Brotli".
export function encodingFor(acceptEncoding) {
  const taken = String(acceptEncoding || "").toLowerCase().split(",")
    .map((part) => part.trim().split(/\s*;\s*/))
    .filter(([name, ...params]) => name && !params.some((p) => /^q=0(\.0{0,3})?$/.test(p)))
    .map(([name]) => name);
  return taken.includes("br") ? "br" : taken.includes("gzip") ? "gzip" : null;
}

// A stream that packs what is written to it. Brotli at 5 is nearly as small as its slowest setting, and quick.
export const packer = (encoding) => (encoding === "br"
  ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
  : zlib.createGzip());
