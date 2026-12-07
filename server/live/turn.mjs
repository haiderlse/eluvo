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
