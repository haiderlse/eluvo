// Downloads the voice-detection files Live needs into vendor/vad/, so the site works when the CDN does not.
//   node tools/live/fetch-vad.mjs
// The versions here must match VAD_VER and ORT_VER in live-media.js. vendor/ is not committed.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VAD_VER = "0.0.30";
const ORT_VER = "1.22.0";
const CDN = "https://cdn.jsdelivr.net/npm/";
const vad = `${CDN}@ricky0123/vad-web@${VAD_VER}/dist/`;
const ort = `${CDN}onnxruntime-web@${ORT_VER}/dist/`;
const FILES = [
  [vad + "bundle.min.js", "bundle.min.js"],
  [vad + "vad.worklet.bundle.min.js", "vad.worklet.bundle.min.js"],
  [vad + "silero_vad_v5.onnx", "silero_vad_v5.onnx"],
  [ort + "ort.wasm.min.js", "ort.wasm.min.js"],
  [ort + "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.mjs"],
  [ort + "ort-wasm-simd-threaded.wasm", "ort-wasm-simd-threaded.wasm"],
];

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../vendor/vad");
fs.mkdirSync(out, { recursive: true });
for (const [url, name] of FILES) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error(`${url} was empty`);
  fs.writeFileSync(path.join(out, name), buf);
  console.log(`${name}  ${buf.length} bytes`);
}
console.log(`Saved to ${out} (vad-web ${VAD_VER}, onnxruntime-web ${ORT_VER}).`);
