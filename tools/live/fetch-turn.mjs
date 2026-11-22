// Downloads the end-of-turn model Live uses into vendor/turn/, and checks it against a SHA-384 hash written in this
// file. A file that does not match is deleted and the script exits with an error.
//   node tools/live/fetch-turn.mjs
// Live loads it from this site only. vendor/ is not committed. Without it Live still works: Kim then waits for a
// plain 0.7 s pause, as before.
// Pinned: Smart Turn v3.2, the int8 CPU build (pipecat-ai/smart-turn-v3 on Hugging Face, BSD-2-Clause, by Daily), at
// revision f766f81. Its SHA-256 equals the Git LFS object id Hugging Face lists for that file
// (2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f).
// One connection here can be slow, so the file comes in parallel byte ranges; a rerun resumes the parts it has.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureFile } from "./fetch-vad.mjs";

export const MODEL = "smart-turn-v3.2-cpu.onnx";
export const REVISION = "f766f81d3cfdf7737ac64aad813d91bbfd56bf93";
export const SOURCE = `https://huggingface.co/pipecat-ai/smart-turn-v3/resolve/${REVISION}/${MODEL}`;
export const SIZE = 8679182;
export const HASHES = { [MODEL]: "vOqOMIkKs1KRlDPLmpS+wa07EVxLmvEEPd4dn1Od+h3Qfk9KaH+X8b5lUDPYNVlH" };

// size bytes of url in `parts` byte ranges at once. Each part is kept in partsDir/<i> as it arrives, so a rerun
// asks only for what is missing. The parts are removed once joined. A server that ignores ranges is an error.
export async function rangedDownload(url, size, partsDir, { parts = 8, fetchImpl = fetch } = {}) {
  fs.mkdirSync(partsDir, { recursive: true });
  const chunk = Math.ceil(size / parts);
  const one = async (i) => {
    const from = i * chunk, to = Math.min(size, from + chunk) - 1, file = path.join(partsDir, String(i));
    let have = fs.existsSync(file) ? fs.statSync(file).size : 0;
    if (have > to - from + 1) { fs.rmSync(file); have = 0; }   // not ours to trust: start that part again
    if (from + have > to) return;
    const res = await fetchImpl(url, { headers: { Range: `bytes=${from + have}-${to}` }, redirect: "follow" });
    if (res.status !== 206) throw new Error(`${url} did not answer a byte range (status ${res.status})`);
    fs.appendFileSync(file, Buffer.from(await res.arrayBuffer()));
    if (fs.statSync(file).size !== to - from + 1) throw new Error(`${url}: part ${i} is incomplete, run again to resume`);
  };
  await Promise.all(Array.from({ length: parts }, (_, i) => one(i)));
  const out = Buffer.concat(Array.from({ length: parts }, (_, i) => fs.readFileSync(path.join(partsDir, String(i)))));
  fs.rmSync(partsDir, { recursive: true, force: true });
  return out;
}

async function main() {
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../vendor/turn");
  fs.mkdirSync(out, { recursive: true });
  const r = await ensureFile(out, MODEL, () => rangedDownload(SOURCE, SIZE, path.join(out, ".parts")), HASHES);
  if (r === "mismatch") {
    console.error(`MISMATCH ${MODEL}: the downloaded file did not match its hash and was deleted`);
    process.exit(1);
  }
  console.log(`ok       ${MODEL} (${r})`);
  console.log(`Saved to ${out} (Smart Turn v3.2, revision ${REVISION.slice(0, 7)}), hash verified.`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
