// A video relay for Kim's calls: short-lived TURN addresses from Cloudflare, one set for each call. A set is made only
// for someone let in (the access code or their sign-in), within the limit on calls, and after the video service has made
// their session (it makes one at a time): server/live/proxy.mjs.
// Kim's face and voice go by WebRTC straight from this computer. A caller whose network cannot reach it directly
// (most phones on mobile data, many home routers) never connected, and was sent back to the start. With a relay the
// browser reaches Cloudflare, and Cloudflare reaches this computer; the video stays encrypted end to end.
//   TURN_KEY_ID, TURN_KEY_API_TOKEN (server/.env): a TURN key made in the Cloudflare dashboard, Realtime > TURN Server.
// Neither the token nor an address's password is ever logged.
const ENDPOINT = (keyId) => 'https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(keyId) + '/credentials/generate-ice-servers';
const URL_OK = /^(stun|turn|turns):[A-Za-z0-9.-]+(:\d{1,5})?(\?transport=(udp|tcp))?$/;
const short = (v) => typeof v === 'string' && v.length > 0 && v.length <= 512;

// What a browser can use of Cloudflare's answer: its own kinds of address only, never on port 53 (browsers refuse
// that port), and a relay only with its name and password. null when nothing usable is left.
function usable(body) {
  const list = body && Array.isArray(body.iceServers) ? body.iceServers : null;
  if (!list) return null;
  const out = [];
  for (const entry of list.slice(0, 8)) {
    const urls = (Array.isArray(entry && entry.urls) ? entry.urls : [entry && entry.urls]).filter((u) => typeof u === 'string' && URL_OK.test(u) && !/:53(\?|$)/.test(u)).slice(0, 12);
    if (!urls.length) continue;
    const relay = urls.some((u) => u.startsWith('turn'));
    if (relay && !(short(entry.username) && short(entry.credential))) continue;
    out.push(relay ? { urls, username: entry.username, credential: entry.credential } : { urls });
  }
  return out.some((e) => e.username) ? out : null;
}

// ttl: how long the addresses work, in seconds: a call's longest length and a little more (a call ends after 30 minutes),
// so a set that is handed out and not used is soon worth nothing.
// -> async () => the addresses for one call, or null (no answer in time, a refusal, an answer that cannot be used).
export function createTurn({ keyId, token, fetch = globalThis.fetch, ttl = 2100, timeoutMs = 4000, log = console.error }) {
  if (!keyId || !token) return null;
  return async function relay() {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      const res = await fetch(ENDPOINT(keyId), { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ ttl }), signal: stop.signal });
      const made = res.ok ? usable(await res.json()) : null;
      if (!made) log('[live] the video relay gave nothing usable (status ' + res.status + '); the call is set up without it');
      return made;
    } catch {
      log('[live] the video relay could not be reached; the call is set up without it');
      return null;
    } finally { clearTimeout(timer); }
  };
}

// ---------- this computer's address, as the world sees it ----------
// The relay passes on only what comes from an address the browser has been told of. Kim's answer names this computer's
// addresses at home (and its IPv6), never the one its router shows the world, so through the relay nothing of hers
// arrived (measured 7 December 2026). The address is asked of Cloudflare over IPv4, kept ten minutes, and written into
// her answer as one more place she may be heard from. Only the address matters to the relay, not the port.
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
function publicIpv4(text) {
  const m = IPV4.exec(String(text || '').trim());
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (m.slice(1).some((n) => Number(n) > 255)) return null;
  const home = a === 10 || a === 127 || a === 0 || a >= 224 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  return home ? null : m[0];
}
const PLACES = ['https://1.1.1.1/cdn-cgi/trace', 'https://1.0.0.1/cdn-cgi/trace'];
// The asking is kept off a call's own path (found on the live site: from this computer a first request sometimes
// hangs for seconds, and a call set up without the address did not connect). An address once known is given at once
// and kept until a new one is learnt; when it is old, or there is none, it is asked for again behind the call, and
// watch() keeps asking: soon again after a failure, every ten minutes after a success.
//   publicAddress() -> the address, at once when one is known; the first time, it waits for the asking
//   publicAddress.refreshing: the asking under way, or null · publicAddress.watch(): keep it fresh from now on
export function createPublicAddress({ fetch = globalThis.fetch, keepMs = 10 * 60 * 1000, retryMs = 20 * 1000, timeoutMs = 5000, now = Date.now, log = console.error } = {}) {
  let kept = { at: -Infinity, ip: null }, timer = null, watching = false;
  async function ask(url) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: stop.signal });
      const line = res.ok ? (await res.text()).split('\n').find((l) => l.startsWith('ip=')) : null;
      return publicIpv4(line ? line.slice(3) : '');
    } catch { return null; } finally { clearTimeout(t); }
  }
  function refresh() {
    if (publicAddress.refreshing) return publicAddress.refreshing;
    publicAddress.refreshing = (async () => {
      let ip = null;
      for (const url of PLACES) { ip = await ask(url); if (ip) break; }
      if (ip && !kept.ip) log('[live] this computer’s public address is known: calls through the relay can connect');   // said once, never the address
      if (ip) kept = { at: now(), ip };
      else log('[live] this computer’s public address could not be found just now; ' + (kept.ip ? 'the one last known is used' : 'a call through the relay may not connect'));
      publicAddress.refreshing = null;
      if (watching) { clearTimeout(timer); timer = setTimeout(refresh, ip ? keepMs : retryMs); if (timer.unref) timer.unref(); }
      return ip;
    })();
    return publicAddress.refreshing;
  }
  async function publicAddress() {
    const fresh = kept.ip && now() - kept.at < keepMs;
    if (fresh) return kept.ip;
    if (kept.ip) { refresh(); return kept.ip; }   // old: given at once, and asked for again behind the call
    await refresh();
    return kept.ip;
  }
  publicAddress.refreshing = null;
  publicAddress.watch = () => { watching = true; refresh(); return publicAddress; };
  return publicAddress;
}
// Her answer with that address added to each part of it. The answer is given back as it was when there is no address,
// or it is not an answer this knows how to read.
export function withPublicCandidate(sdp, ip) {
  if (typeof sdp !== 'string' || !publicIpv4(ip) || !/(^|\n)m=/.test(sdp)) return sdp;
  const nl = sdp.includes('\r\n') ? '\r\n' : '\n';
  const parts = sdp.split(nl + 'm=');
  const line = 'a=candidate:9999 1 udp 1677729535 ' + ip + ' 50000 typ srflx raddr 0.0.0.0 rport 0';
  return parts.map((part, n) => (n === 0 ? part : (part.endsWith(nl) ? part.slice(0, -nl.length) : part) + nl + line)).join(nl + 'm=') + nl;
}
