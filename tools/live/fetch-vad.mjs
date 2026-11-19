// Downloads the voice-detection files Live needs into vendor/vad/, and checks every one against a SHA-384 hash
// written in this file. A file that does not match is deleted and the script exits with an error.
//   node tools/live/fetch-vad.mjs
// Live loads these from this site only (no third-party script). vendor/ is not committed.
// Pinned: @ricky0123/vad-web 0.0.30 and onnxruntime-web 1.22.0. The hashes were computed from the files served by
// cdn.jsdelivr.net and each equals the same file inside the npm registry tarball of that exact version
// (`npm pack @ricky0123/vad-web@0.0.30`, `npm pack onnxruntime-web@1.22.0`, dist/ folder).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VAD_VER = "0.0.30";
const ORT_VER = "1.22.0";
const CDN = "https://cdn.jsdelivr.net/npm/";
const vad = `${CDN}@ricky0123/vad-web@${VAD_VER}/dist/`;
const ort = `${CDN}onnxruntime-web@${ORT_VER}/dist/`;

export const HASHES = {
  "bundle.min.js": "vB//jXZcedRq59ELVwIS8L+SWquPxjkJdEWQRENzsBmFYfiur41Kisg8fwnVuL3J",
  "vad.worklet.bundle.min.js": "eVdRJTf42y/6FIezPEAxJtOyHFmgLDFMUD4G0XK+UvEdggoBIes9bwY4HfXaMdEw",
  "silero_vad_v5.onnx": "QOg8DceFufArVWI/JMC5mEA6vTt4aOLos8k86P47Nmwu4JiItUq7QK1SFgLqvfwF",
  "ort.wasm.min.js": "epp8GDQUoLKx5qHa6SoDHKv7fSHILsEYk4uEsHdPRBztXEIVWCe/lhhrQJUBMZcf",
  "ort-wasm-simd-threaded.mjs": "LXMGGJ76ujT3yGw+OWQZVB6vBmJ7lqTO957Fh6ov3385aw3EncleBNFfYFAl3vXW",
  "ort-wasm-simd-threaded.wasm": "Eu/XUdOA62yl+TueG792KtrQlAGAMW3g10sY4G3LBYyYZUtM126Z4Gr3ljTlXUGG",
};
export const SOURCES = {
  "bundle.min.js": vad, "vad.worklet.bundle.min.js": vad, "silero_vad_v5.onnx": vad,
  "ort.wasm.min.js": ort, "ort-wasm-simd-threaded.mjs": ort, "ort-wasm-simd-threaded.wasm": ort,
};

export const sha384 = (buf) => crypto.createHash("sha384").update(buf).digest("base64");

// true when dir/name matches its hash; otherwise the file is deleted and false is returned
export function checkFile(dir, name, hashes = HASHES) {
  const file = path.join(dir, name);
  const want = hashes[name];
  let ok = false;
  try {
    ok = !!want && sha384(fs.readFileSync(file)) === want;
  } catch {
    ok = false;
  }
  if (!ok) fs.rmSync(file, { force: true });
  return ok;
}

// Makes sure dir/name is present and matches its hash. A file already there is checked first and kept when it
// matches; a mismatch is replaced by a fresh download. A failed download leaves no stale file. Returns "kept",
// "downloaded" or "mismatch" (the fresh download did not match its hash and was deleted).
export async function ensureFile(dir, name, download, hashes = HASHES) {
  if (fs.existsSync(path.join(dir, name)) && checkFile(dir, name, hashes)) return "kept";
  try {
    fs.writeFileSync(path.join(dir, name), await download(name));
  } catch (e) {
    fs.rmSync(path.join(dir, name), { force: true });
    throw e;
  }
  return checkFile(dir, name, hashes) ? "downloaded" : "mismatch";
}

async function fromCdn(name) {
  const res = await fetch(SOURCES[name] + name);
  if (!res.ok) throw new Error(`${SOURCES[name]}${name} answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../vendor/vad");
  fs.mkdirSync(out, { recursive: true });
  let failed = false;
  for (const name of Object.keys(HASHES)) {
    const r = await ensureFile(out, name, fromCdn);
    if (r === "mismatch") { console.error(`MISMATCH ${name}: the downloaded file did not match its hash and was deleted`); failed = true; }
    else console.log(`ok       ${name} (${r})`);
  }
  if (failed) process.exit(1);
  console.log(`Saved to ${out} (vad-web ${VAD_VER}, onnxruntime-web ${ORT_VER}), all hashes verified.`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
