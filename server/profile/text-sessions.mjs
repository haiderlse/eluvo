// Typed-chat sessions: one open text session per person, saved as it happens. A session ends after
// 30 minutes with no message, or when the page closes. Turn text is saved as it is and never logged;
// nothing in this file logs anything. Sessions and stories are found by the person's id in the
// store; no id comes from the page.
import { spokenText, parseState, mergeStoryState } from './story.mjs';

const IDLE_MS = 30 * 60 * 1000;
const kindOf = (mode) => (mode === 'free' ? 'free' : 'quest');
const notOwner = () => new Error('not_owner');

// onStarting(userId): a new session is about to open. onEnded(sessionId): one has ended.
export function createTextSessions({ store, now = Date.now, idleMs = IDLE_MS, onEnded = () => {}, onStarting = () => {} }) {
  const openOf = (userId) => store.openSessionsOf(userId, 'text');
  const idle = (session) => now() - Date.parse(store.lastTurnAt(session.id) ?? session.startedAt) >= idleMs;

  function end(session, reason) {
    store.endSession(session.id, reason);
    onEnded(session.id);
  }

  // The person's open text session in this mode, or a new one. An idle one is ended first (idle),
  // and so is one left open in the other mode (mode_switch).
  function sessionFor(user, { mode = 'quest', persona = 'kim' } = {}) {
    const kind = kindOf(mode);
    let found = null;
    for (const session of openOf(user.id)) {
      if (idle(session)) end(session, 'idle');
      else if (session.mode !== kind || found) end(session, 'mode_switch');
      else found = session;
    }
    if (found) return found.id;
    onStarting(user.id);
    const story = store.currentStory(user.id, kind);
    return store.openSession({ userId: user.id, mode: kind, channel: 'text', persona, storyId: story.id });
  }

  // One message and its reply: the person's words as sent, what the guide said without its
  // markers, and the story state the reply carries, saved together or not at all. The session must
  // be this person's own open text session; if it ended while the reply was being written, the
  // turns go into a new one. Gives back the id of the session they were saved in.
  function record(sessionId, { userId, userText, rawReply }) {
    let session = store.sessionById(sessionId);
    if (!session || session.userId !== userId || session.channel !== 'text') throw notOwner();
    if (session.endedAt !== null) {
      const user = store.userById(userId);
      if (!user) throw new Error('no_user');
      session = store.sessionById(sessionFor(user, { mode: session.mode, persona: session.persona ?? undefined }));
    }
    const story = store.currentStory(userId, session.mode);
    const said = spokenText(rawReply);
    const next = parseState(rawReply);
    store.transaction(() => {
      store.addTurn(session.id, 'user', userText, { typed: true });
      if (said) store.addTurn(session.id, 'assistant', said);
      if (next) {
        const merged = mergeStoryState(story.state, next, session.mode);
        store.saveStoryState(story.id, merged);
        store.setSessionState(session.id, merged);
      }
    });
    return session.id;
  }

  function endFor(userId, reason) {
    for (const session of openOf(userId)) end(session, reason);
  }

  // Ends one session, when it is this person's own open text session. True when it ended it.
  function endOne(userId, sessionId, reason) {
    const session = typeof sessionId === 'string' ? store.sessionById(sessionId) : null;
    if (!session || session.userId !== userId || session.channel !== 'text' || session.endedAt !== null) return false;
    end(session, reason);
    return true;
  }

  // Every text session with no message for idleMs is ended.
  function sweep() {
    for (const session of store.openSessions({ channel: 'text' })) if (idle(session)) end(session, 'idle');
  }

  return { sessionFor, record, endFor, endOne, sweep };
}
