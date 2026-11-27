// The activities a session's screens name (ACTIVITY_NAMES in journey/session.mjs), one screen pattern per file.
//   draw(doc, view, io) -> { node, update(view) }
//     io: { answer(key, value, at), leave(), hooks (as for a step's blocks), now, fallback (what takes focus last) }
//   ownHead: the activity draws its own heading, so the frame draws none
import { drawWatch } from './watch.mjs';
import { drawOne } from './one.mjs';
import { drawFew } from './few.mjs';
import { drawPodium } from './podium.mjs';
import { drawReveal } from './reveal.mjs';
import { drawCommit } from './commit.mjs';
import { drawBuild } from './build.mjs';

export const ACTIVITIES = Object.freeze({
  watch: Object.freeze({ draw: drawWatch, ownHead: true }),
  one: Object.freeze({ draw: drawOne, ownHead: false }),
  few: Object.freeze({ draw: drawFew, ownHead: false }),
  podium: Object.freeze({ draw: drawPodium, ownHead: false }),
  reveal: Object.freeze({ draw: drawReveal, ownHead: true }),
  commit: Object.freeze({ draw: drawCommit, ownHead: false }),
  build: Object.freeze({ draw: drawBuild, ownHead: false }),
});
