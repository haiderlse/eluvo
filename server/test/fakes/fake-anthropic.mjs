// Stand-in for the Anthropic API: POST /v1/messages, streamed (server-sent events) or whole.
// Records every request as { system, messages, model, stream, output_config }. reply: the text it answers
// with, or a function of the request body.
import http from 'node:http';

// delayMs: how long a whole (not streamed) answer waits before it is sent.
export async function startFakeAnthropic({ reply = '@@EMO warm\nThis came from the API.\n@@STATE {"step":1}', status = 200, delayMs = 0 } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ }
      calls.push({ path: req.url, key: String(req.headers['x-api-key'] ?? req.headers.authorization ?? '').replace(/^Bearer /, ''), system: body.system, messages: body.messages, model: body.model, stream: body.stream === true, output_config: body.output_config });
      if (status !== 200) {
        res.writeHead(status, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'fake failure' } }));
      }
      const text = typeof reply === 'function' ? reply(body) : reply;
      const message = { id: 'msg_fake', type: 'message', role: 'assistant', model: body.model || 'fake', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
      if (!body.stream) {
        return setTimeout(() => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ...message, stop_reason: 'end_turn', content: [{ type: 'text', text }] }));
        }, delayMs);
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      const event = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      event('message_start', { message: { ...message, stop_reason: null, content: [] } });
      event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      for (const piece of text.match(/[\s\S]{1,16}/g) ?? []) event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: piece } });
      event('content_block_stop', { index: 0 });
      event('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
      event('message_stop', {});
      return res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    calls,
    close() {
      server.closeAllConnections?.();
      return new Promise((r) => server.close(r));
    },
  };
}
