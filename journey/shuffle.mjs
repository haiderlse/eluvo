// A shuffle that gives the same order for the same seed, so a person sees the same order when they come back, and a
// test can say what the order is. Nothing here is random: the seed comes in.
export function shuffled(list, seed) {
  let t = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
  const next = () => {   // mulberry32
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let k = out.length - 1; k > 0; k -= 1) {
    const j = Math.floor(next() * (k + 1));
    [out[k], out[j]] = [out[j], out[k]];
  }
  return out;
}
