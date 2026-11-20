// Fake avatar-service: records every call as {method, path, body, auth}.
import http from 'node:http';

// avatars: the ids it lists at GET /v1/avatars; a session asked for another (non-empty) id gets 404 unknown_avatar.
export async function startFakeAvatar({ busy = false, sessionBusy = false, unauthorized = false, badBody = false, stallBody = false, sayDelayMs = 0, avatars = ['ali', 'kiran'] } = {}) {
  const calls = [];
  let ready = true;
  let n = 0;

  const send = (res, status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const path = req.url.split('?')[0];
      let body;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (raw) {
        try { body = JSON.parse(raw); } catch { body = raw; }
      }
      calls.push({ method: req.method, path, body, auth: req.headers.authorization });

      if (req.method === 'GET' && path === '/health') {
        return send(res, ready ? 200 : 503, { status: ready ? 'ready' : 'starting' });
      }
      if (unauthorized && path.startsWith('/v1/')) return send(res, 401, { error: { code: 'unauthorized' } });
      if (stallBody && req.method === 'POST' && path !== '/v1/sessions') {
        // headers and a partial body, then stall until the client gives up
        res.writeHead(200, { 'content-type': 'application/json', 'content-length': '500' });
        return res.write('{"type":');
      }
      if (badBody && req.method === 'POST') {
        res.writeHead(path === '/v1/sessions' ? 201 : 200, { 'content-type': 'application/json' });
        return res.end('not json');
      }
      if (req.method === 'GET' && path === '/v1/avatars') {
        return send(res, 200, { avatars: avatars.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), image: `${id}.png`, voice: 'v1', emo: 4, speed: null })) });
      }
      if (req.method === 'POST' && path === '/v1/sessions') {
        if (sessionBusy) return send(res, 429, { error: { code: 'too_many_sessions' } });
        if (body?.avatar && !avatars.includes(body.avatar)) return send(res, 404, { error: { code: 'unknown_avatar' } });
        n += 1;
        return send(res, 201, {
          session_id: `s${n}`, avatar: body?.avatar ?? 'default', voice: 'v1',
          frame_size: [512, 512], ice_servers: [{ urls: ['stun:stun.example.test'] }],
        });
      }
      const m = path.match(/^\/v1\/sessions\/([^/]+)(?:\/(offer|say|stop|state))?$/);
      if (!m) return send(res, 404, { error: { code: 'not_found' } });
      const action = m[2];
      if (req.method === 'DELETE' && !action) return send(res, 200, { closed: true });
      if (req.method !== 'POST') return send(res, 404, { error: { code: 'not_found' } });
      if (action === 'offer') return send(res, 200, { type: 'answer', sdp: 'v=0 answer' });
      if (action === 'say') {
        if (busy) return send(res, 409, { error: { code: 'busy' } });
        const ok = () => send(res, 202, { utterance_id: 'u1', tts_ms: 120, audio_ms: 900, lead_silence_ms: 40 });
        return sayDelayMs ? void setTimeout(ok, sayDelayMs) : ok();
      }
      if (action === 'stop') return send(res, 200, { cancelled: [] });
      if (action === 'state') {
        if (!body || typeof body.state !== 'string' || !body.state) {
          return send(res, 400, { error: { code: 'invalid_state' } });
        }
        return send(res, 200, { state: body.state, mode: 'live', clip: null, status: 'ok' });
      }
      return send(res, 404, { error: { code: 'not_found' } });
    });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    setReady(v) { ready = v; },
    close() {
      server.closeAllConnections?.();
      return new Promise((r) => server.close(r));
    },
  };
}
