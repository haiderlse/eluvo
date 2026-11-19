# Task 1.7 report
RED: session/live-client tests failed (missing exports wantsLook, parseFrameEvery, FRAME_MAX; 3 fail). GREEN: 349 pass, 0 fail.
- live-media.js: FRAME_MAX 512, FRAME_QUALITY 0.6 (exported); scaleSize default 512.
- session.mjs: LOOK_REQUESTS/wantsLook, parseFrameEvery, parseFrameHello; options frameEvery/frameHello default from env (read once per session, same way speedMap defaults), so ws.mjs/server.mjs unchanged. Count increments after a non-empty transcript; hello uses frameHello.
- brain-claude-code.mjs confirmed unchanged: framed reply renews the process (pre-spawned, fresh=true, history replayed once); next unframed turn replays then clears fresh; the following one reuses it. Tests at brain.test.mjs 362/381/388.
- Two existing session tests now pass frameEvery: 1 (they pinned a frame on turn 1). Old 640x480 scaleSize case changed to 400x300.
- README and .env.example updated; quest.html rebuilt. Older docs under docs/superpowers still mention 768/0.7 (not edited).
