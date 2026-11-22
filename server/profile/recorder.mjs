// Saves one live call as it happens, against the signed-in person: the person's lines, what the
// guide said, and the story state. It only watches the messages the live session already sends to
// the page. Frames and audio never come this way. Turn text is saved as it is and is never logged:
// the one log line this file can print has an error code and nothing else.
import { mergeStoryState } from './story.mjs';

// A person's line that is a mark, not their words: honest about a silence or about words that did
// not come through (live/session.mjs QUIET_MARK and MISSED_MARK). Saved as the history shows them.
const MARKS = new Set(['(quiet)', '(inaudible)']);
const kindOf = (mode) => (mode === 'free' ? 'free' : 'quest');
const BUSY_TRIES = 5; // how often one message is tried again while another writer holds the database
const BUSY_WAIT_MS = 20;
const isBusy = (error) => error?.code === 'ERR_SQLITE_ERROR' && error.errcode === 5;

// { observe(msg), mergeStop(), merge(), typed(), expect(), cancelMerge(), end(reason) }
//   observe:     every message the live session sends to the page.
//   mergeStop:   the page stopped the guide because the person's sentence went on (interrupt, why:
//                merge). The stop that follows drops the captions of the reply it cut: the person
//                never heard them. It joins nothing.
//   merge:       a turn marked merged was ACCEPTED: it takes the place of the turn before it. The
//                next transcript replaces the line it joins, so the joined sentence is saved once.
//   typed:       the turn that was just accepted was typed or tapped, not spoken: its line is saved
//                with that mark (a line the microphone never heard cannot be the guide's voice heard back).
//   cancelMerge: a turn was refused before it reached the session: nothing is joined, and nothing is typed.
//   expect:      a spoken turn was accepted: its line is on its way (it is being turned into text).
//   end:         the call is over (ended | dropped | heartbeat | cap | signed_out | refused). When a
//                line is still on its way (expect), the end waits for it for a short while (graceMs,
//                3 seconds), so the last thing the person said before hanging up is saved; it never
//                blocks anything, and when no line comes the call is ended all the same.
// onEnded(sessionId) is called once for each session that ends (a mode switch ends one and opens another).
// The story and the session are the store's own, found by the person's id; no id comes from the page.
//
// Everything it is told waits in a line and is handled in order, one message at a time. What one
// message saves is saved together or not at all, so a message that failed can be tried again:
//   - the account is gone (no_user): the saving stops, quietly;
//   - another writer holds the database (busy): tried again shortly, a few times, never blocking
//     for longer than the connection's own short busy time;
//   - any other store error: tried once more when the next message comes; if it fails again the
//     session is ended with the reason `error`, and the saving stops.
// Nothing is ever thrown to the caller.
const GRACE_MS = 3000;
export function createRecorder({ store, user, mode = 'quest', persona = null, channel = 'live', onEnded = () => {}, log = console.error, graceMs = GRACE_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let current = null; // { id, storyId, mode, state }
  let pending = []; // what the guide has said since the last saved turn
  let lastUser = null; // the index of the person's last line, while nothing of the guide's has been saved after it
  let stopping = false; // mergeStop: the next stop drops the cut reply's captions
  let joining = false; // merge: the next transcript replaces the person's last line
  let typedNext = false; // typed: the next transcript was typed or tapped
  let expecting = false; // expect: a spoken line is being turned into text
  let endAsked = false; // end() was called
  let held = null; // the end that is waiting for that line: { reason, timer }
  const inbox = []; // what is still to be handled, oldest first: { kind, ..., busy, failures }
  let closing = false; // the call has been ended here: nothing more is taken
  let failed = false; // the saving is over
  let working = false;
  let timer = null;

  const snapshot = () => ({ current: current && { ...current }, pending: [...pending], lastUser, stopping, joining, typedNext, expecting });
  function restore(snap) {
    ({ current, pending, lastUser, stopping, joining, typedNext, expecting } = snap);
  }
  const tell = (id) => { try { onEnded(id); } catch { /* the summary's own problem */ } };

  function open(nextMode) {
    const story = store.currentStory(user.id, kindOf(nextMode));
    const id = store.openSession({ userId: user.id, mode: kindOf(nextMode), channel, persona, storyId: story.id });
    current = { id, storyId: story.id, mode: kindOf(nextMode), state: story.state };
    pending = [];
    lastUser = null;
    stopping = false;
    joining = false;
    typedNext = false;
    expecting = false;
  }

  // The guide's words so far become one turn.
  function flush() {
    if (!pending.length) return;
    store.addTurn(current.id, 'assistant', pending.join(' '));
    pending = [];
    lastUser = null;
  }

  // Ends the open session; gives back its id.
  function close(reason) {
    flush();
    const id = current.id;
    store.endSession(id, reason);
    current = null;
    return id;
  }

  // The person pressed "Start over" (or "Clear free chat") while this call is open: the story this session was saved
  // into is closed (story-routes.mjs), and a fresh one is the person's current story. The session ends there
  // (story_reset) and a new one carries on in the fresh story, so what is said from now on is in the history the page
  // gets back, and none of it lands in the story that was let go. ended: the ids of the sessions this ended.
  function follow(ended) {
    if (!current || store.currentStory(user.id, current.mode).id === current.storyId) return;
    const mode = current.mode;
    ended.push(close('story_reset'));
    open(mode);
  }

  function transcript(text) {
    const joins = joining && lastUser !== null;
    const typed = typedNext;
    joining = false;
    stopping = false;
    typedNext = false;
    // A joined clip that came back as a mark (no words, or silence) joins nothing: the real line stays.
    if (joins && MARKS.has(text)) return;
    if (joins) {
      pending = []; // captions of the reply the merge stopped: the person never heard them
      store.replaceTurn(current.id, lastUser, 'user', text);
      return;
    }
    flush();
    const index = store.addTurn(current.id, 'user', text, { typed });
    lastUser = MARKS.has(text) ? null : index;
  }

  function story(next) {
    const merged = mergeStoryState(current.state, next, current.mode);
    store.saveStoryState(current.storyId, merged);
    store.setSessionState(current.id, merged);
    current.state = merged;
  }

  // One message from the live session. ended: the ids of the sessions it ended.
  function observe(msg, ended) {
    if (!msg || typeof msg !== 'object' || !current) return;
    if (msg.type === 'transcript') {
      expecting = false;
      if (typeof msg.text === 'string' && msg.text) store.transaction(() => { follow(ended); transcript(msg.text); });
    } else if (msg.type === 'error') {
      expecting = false; // the line did not come through (stt_failed), or the turn was refused
    } else if (msg.type === 'reply_delta') {
      if (msg.replay !== true && typeof msg.text === 'string' && msg.text) pending.push(msg.text);
    } else if (msg.type === 'state') {
      if (msg.state !== 'listening') return;
      if ((stopping || joining) && lastUser !== null) pending = []; // the stop of the turn a merge replaces
      stopping = false;
      flush();
      if (typeof msg.canRepeat === 'boolean') { // a turn's own finish: nothing can join across it
        joining = false;
        typedNext = false;
        expecting = false;
        lastUser = null;
      }
    } else if (msg.type === 'story') {
      if (msg.state && typeof msg.state === 'object') store.transaction(() => { follow(ended); story(msg.state); });
    } else if (msg.type === 'mode' && msg.ok === true) {
      store.transaction(() => {
        ended.push(close('mode_switch'));
        open(msg.value);
      });
    }
  }

  function apply(ev, ended) {
    if (ev.kind === 'open') store.transaction(() => open(ev.mode));
    else if (ev.kind === 'msg') observe(ev.msg, ended);
    else if (ev.kind === 'mergeStop') stopping = Boolean(current);
    else if (ev.kind === 'merge') joining = Boolean(current);
    else if (ev.kind === 'typed') typedNext = Boolean(current);
    else if (ev.kind === 'expect') expecting = Boolean(current);
    else if (ev.kind === 'cancelMerge') { stopping = false; joining = false; typedNext = false; expecting = false; }
    else if (ev.kind === 'end') {
      if (current && expecting && !ev.final && graceMs > 0) { // the person's last line is still on its way
        const timer = setTimer(() => { held = null; push({ kind: 'end', reason: ev.reason, final: true }); }, graceMs);
        timer?.unref?.();
        held = { reason: ev.reason, timer };
        return;
      }
      closing = true;
      if (current) store.transaction(() => { ended.push(close(ev.reason)); });
    }
  }
  // The line an end was waiting for has come (or will not): the end goes ahead now.
  function release() {
    if (!held || expecting) return;
    const { reason, timer } = held;
    held = null;
    clearTimer(timer);
    inbox.push({ kind: 'end', reason, final: true, busy: 0, failures: 0 });
  }

  // The saving is over: one line, with a code only. A session still open is ended as `error`, so it
  // is not left open and what was saved of it can still be summarised.
  function giveUp(code, { end = true } = {}) {
    failed = true;
    inbox.length = 0;
    pending = [];
    if (held) clearTimer(held.timer);
    held = null;
    const id = current?.id;
    current = null;
    log(`[profile] a live call is no longer being saved: ${code}`);
    if (!end || !id) return;
    try {
      store.endSession(id, 'error');
    } catch {
      return; // still open: the sweep at the next start ends it
    }
    tell(id);
  }

  function soon() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; work(); }, BUSY_WAIT_MS);
    timer.unref?.();
  }

  function work() {
    if (working || failed) return;
    working = true;
    try {
      while (inbox.length && !failed) {
        const ev = inbox[0];
        const snap = snapshot();
        const ended = [];
        try {
          apply(ev, ended);
        } catch (error) {
          restore(snap);
          if (error?.message === 'no_user') return giveUp('no_user', { end: false });
          const busy = isBusy(error);
          if (busy && ev.busy < BUSY_TRIES) {
            ev.busy += 1;
            return soon();
          }
          ev.failures += 1;
          if (ev.failures >= 2) return giveUp(busy ? 'busy' : 'store_error');
          if (endAsked) return soon(); // no next message may come: its second try is its own
          return undefined; // tried again when the next message comes
        }
        inbox.shift();
        release();
        for (const id of ended) tell(id);
      }
    } finally {
      working = false;
    }
    return undefined;
  }

  function push(ev) {
    if (closing || failed) return;
    if (ev.kind === 'end' && !ev.final) {
      if (endAsked) return; // a second end changes nothing
      endAsked = true;
    }
    inbox.push({ ...ev, busy: 0, failures: 0 });
    if (!timer) work(); // while a try is already waiting, it goes first, in its own time
  }

  push({ kind: 'open', mode });

  return {
    observe: (msg) => push({ kind: 'msg', msg }),
    mergeStop: () => push({ kind: 'mergeStop' }),
    merge: () => push({ kind: 'merge' }),
    typed: () => push({ kind: 'typed' }),
    expect: () => push({ kind: 'expect' }),
    cancelMerge: () => push({ kind: 'cancelMerge' }),
    end: (reason) => push({ kind: 'end', reason }),
  };
}
