// Saves one live call as it happens, against the signed-in person: the person's lines, what the
// guide said, and the story state. It only watches the messages the live session already sends to
// the page. Frames and audio never come this way. Turn text is saved as it is and is never logged:
// the one log line this file can print has an error code and nothing else.
import { mergeStoryState } from './story.mjs';

// A person's line that is a mark, not their words: honest about a silence or about words that did
// not come through (live/session.mjs QUIET_MARK and MISSED_MARK). Saved as the history shows them.
const MARKS = new Set(['(quiet)', '(inaudible)']);
const kindOf = (mode) => (mode === 'free' ? 'free' : 'quest');

// { observe(msg), mergeStop(), merge(), cancelMerge(), end(reason) }
//   observe:     every message the live session sends to the page.
//   mergeStop:   the page stopped the guide because the person's sentence went on (interrupt, why:
//                merge). The stop that follows drops the captions of the reply it cut: the person
//                never heard them. It joins nothing.
//   merge:       a turn marked merged was ACCEPTED: it takes the place of the turn before it. The
//                next transcript replaces the line it joins, so the joined sentence is saved once.
//   cancelMerge: a turn was refused before it reached the session: nothing is joined.
//   end:         the call is over (ended | dropped | heartbeat | cap).
// onEnded(sessionId) is called once for each session that ends (a mode switch ends one and opens another).
// The story and the session are the store's own, found by the person's id; no id comes from the page.
export function createRecorder({ store, user, mode = 'quest', persona = null, channel = 'live', onEnded = () => {}, log = console.error }) {
  let current = null; // { id, storyId, mode, state }
  let pending = []; // what the guide has said since the last saved turn
  let lastUser = null; // the index of the person's last line, while nothing of the guide's has been saved after it
  let stopping = false; // mergeStop: the next stop drops the cut reply's captions
  let joining = false; // merge: the next transcript replaces the person's last line
  let over = false;
  let failed = false;

  // A store error (the account was deleted during the call) ends the saving, quietly: one line, with the code only.
  function safely(work) {
    if (over || failed) return undefined;
    try {
      return work();
    } catch (error) {
      failed = true;
      current = null;
      pending = [];
      log(`[profile] a live call is no longer being saved: ${error?.message === 'no_user' ? 'no_user' : error?.code || 'store_error'}`);
      return undefined;
    }
  }

  function open(nextMode) {
    const story = store.currentStory(user.id, kindOf(nextMode));
    const id = store.openSession({ userId: user.id, mode: kindOf(nextMode), channel, persona, storyId: story.id });
    current = { id, storyId: story.id, mode: kindOf(nextMode), state: story.state };
    pending = [];
    lastUser = null;
    stopping = false;
    joining = false;
  }

  // The guide's words so far become one turn.
  function flush() {
    if (!pending.length) return;
    const text = pending.join(' ');
    pending = [];
    store.addTurn(current.id, 'assistant', text);
    lastUser = null;
  }

  function close(reason) {
    flush();
    const id = current.id;
    store.endSession(id, reason);
    current = null;
    onEnded(id);
  }

  function transcript(text) {
    const joins = joining && lastUser !== null;
    joining = false;
    stopping = false;
    if (joins) {
      pending = []; // captions of the reply the merge stopped: the person never heard them
      store.replaceTurn(current.id, lastUser, 'user', text);
      return;
    }
    flush();
    const index = store.addTurn(current.id, 'user', text);
    lastUser = MARKS.has(text) ? null : index;
  }

  function story(next) {
    const merged = mergeStoryState(current.state, next, current.mode);
    store.transaction(() => {
      store.saveStoryState(current.storyId, merged);
      store.setSessionState(current.id, merged);
    });
    current.state = merged;
  }

  function observe(msg) {
    if (!msg || typeof msg !== 'object' || !current) return;
    if (msg.type === 'transcript') {
      if (typeof msg.text === 'string' && msg.text) transcript(msg.text);
    } else if (msg.type === 'reply_delta') {
      if (msg.replay !== true && typeof msg.text === 'string' && msg.text) pending.push(msg.text);
    } else if (msg.type === 'state') {
      if (msg.state !== 'listening') return;
      if ((stopping || joining) && lastUser !== null) pending = []; // the stop of the turn a merge replaces
      stopping = false;
      flush();
      if (typeof msg.canRepeat === 'boolean') { // a turn's own finish: nothing can join across it
        joining = false;
        lastUser = null;
      }
    } else if (msg.type === 'story') {
      if (msg.state && typeof msg.state === 'object') story(msg.state);
    } else if (msg.type === 'mode' && msg.ok === true) {
      close('mode_switch');
      open(msg.value);
    }
  }

  safely(() => open(mode));

  return {
    observe: (msg) => { safely(() => observe(msg)); },
    mergeStop: () => { if (current) stopping = true; },
    merge: () => { if (current) joining = true; },
    cancelMerge: () => { stopping = false; joining = false; },
    end(reason) {
      safely(() => { if (current) close(reason); });
      over = true;
    },
  };
}
