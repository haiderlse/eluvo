// One try at a reply from the brain, with a limit on every wait for its next text (live/brain-watch.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watchedReply, BRAIN_WAIT_MS } from '../live/brain-watch.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// items: strings (yielded), numbers (a wait in ms that an abort ends), {throw: code}. honour: false ignores the abort.
function fakeBrain(items, { honour = true } = {}) {
  const brain = {
    calls: [],
    ended: 0,
    async *reply(args) {
      brain.calls.push(args);
      try {
        for (const it of items) {
          if (typeof it === 'number') {
            await new Promise((resolve) => {
              const t = setTimeout(resolve, it);
              if (honour) args.signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
            });
            if (honour && args.signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
          } else if (typeof it === 'object') throw Object.assign(new Error('boom'), { code: it.throw });
          else yield it;
        }
      } finally {
        brain.ended += 1;
      }
    },
  };
  return brain;
}
async function collect(stream) {
  const out = [];
  for await (const d of stream) out.push(d);
  return out;
}

test('the limit is 8 seconds: above every first token measured, well under the brain\'s own 20', () => {
  assert.equal(BRAIN_WAIT_MS, 8000);
});

test('a reply that keeps coming is passed on whole, with the caller\'s arguments', async () => {
  const brain = fakeBrain(['a', 10, 'b', 'c']);
  const out = await collect(watchedReply(brain, { text: 'hi', state: { s: 1 } }, { waitMs: 200 }));
  assert.deepEqual(out, ['a', 'b', 'c']);
  assert.equal(brain.calls[0].text, 'hi');
  assert.deepEqual(brain.calls[0].state, { s: 1 });
});

test('no first text within the limit is brain_timeout, and the try is aborted', async () => {
  const brain = fakeBrain([5000, 'late']);
  const started = Date.now();
  await assert.rejects(collect(watchedReply(brain, {}, { waitMs: 40 })), { code: 'brain_timeout' });
  assert.ok(Date.now() - started < 1000);
  assert.equal(brain.calls[0].signal.aborted, true);
  await sleep(10);
  assert.equal(brain.ended, 1, 'the brain was told, and stopped');
});

test('a reply that goes quiet part-way is brain_timeout too, after what had come', async () => {
  const brain = fakeBrain(['one ', 'two ', 5000, 'three']);
  const got = [];
  await assert.rejects((async () => { for await (const d of watchedReply(brain, {}, { waitMs: 40 })) got.push(d); })(), { code: 'brain_timeout' });
  assert.deepEqual(got, ['one ', 'two ']);
});

test('a brain that ignores the abort still cannot hold the caller past the limit', async () => {
  const brain = fakeBrain([400, 'late'], { honour: false });
  const started = Date.now();
  await assert.rejects(collect(watchedReply(brain, {}, { waitMs: 40 })), { code: 'brain_timeout' });
  assert.ok(Date.now() - started < 300);
});

test('the brain\'s own error is passed on as it is', async () => {
  await assert.rejects(collect(watchedReply(fakeBrain(['a', { throw: 'brain_failed' }]), {}, { waitMs: 200 })), { code: 'brain_failed' });
  await assert.rejects(collect(watchedReply(fakeBrain([{ throw: 'refused' }]), {}, { waitMs: 200 })), { code: 'refused' });
});

test('the turn\'s own abort reaches the brain at once, and a second try gets a fresh signal', async () => {
  const turn = new AbortController();
  const brain = fakeBrain([5000, 'late']);
  const run = collect(watchedReply(brain, {}, { signal: turn.signal, waitMs: 2000 }));
  await sleep(20);
  turn.abort();
  await assert.rejects(run, { code: 'aborted' });
  assert.equal(brain.calls[0].signal.aborted, true);
  // a try that timed out leaves the turn's own signal as it was, so the next try is not born aborted
  const turn2 = new AbortController();
  const slow = fakeBrain([5000]);
  await assert.rejects(collect(watchedReply(slow, {}, { signal: turn2.signal, waitMs: 30 })), { code: 'brain_timeout' });
  assert.equal(turn2.signal.aborted, false);
  const ok = fakeBrain(['fine']);
  assert.deepEqual(await collect(watchedReply(ok, {}, { signal: turn2.signal, waitMs: 200 })), ['fine']);
  assert.equal(ok.calls[0].signal.aborted, false);
});

test('a caller that stops early ends the brain\'s reply', async () => {
  const brain = fakeBrain(['a', 'b', 5000, 'c']);
  for await (const d of watchedReply(brain, {}, { waitMs: 2000 })) { if (d === 'b') break; }
  await sleep(10);
  assert.equal(brain.calls[0].signal.aborted, true);
  assert.equal(brain.ended, 1);
});

test('the time the caller spends on a piece of text is not counted against the brain', async () => {
  const brain = fakeBrain(['a', 'b']);
  const got = [];
  for await (const d of watchedReply(brain, {}, { waitMs: 40 })) { got.push(d); await sleep(80); }
  assert.deepEqual(got, ['a', 'b']);
});
