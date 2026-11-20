"""Patch avatar-service: AVATAR_STREAM_LINGER_S keeps one Ditto stream for a whole reply.
Run by build-avatar.sh: python3 patch_stream_linger.py SRC

A speaking stream ends when no new sentence arrives within `linger_s` after its queue ran dry (upstream: a fixed 1.0 s,
counted in wall-clock time from the moment the sentence was handed to Ditto, not from when it is heard). A reply's
second piece often comes 1.4 s or more after the first, so it started a fresh stream and Ali's head snapped back to
the portrait's pose (17-19 px, .superpowers/sdd/round1/jerk-diagnosis.md). With a longer linger the piece continues
the running stream instead.

- `Settings.stream_linger_s` from AVATAR_STREAM_LINGER_S: seconds, clamped to 0..30; unset or not a number -> 1.0
  (upstream behaviour, with one log line for a bad value). live/docker-compose.live.yml sets 4.0.
- `service._run_turn` passes it to `renderer.stream` (in-process or the on-demand worker, which forwards it).
A lingering stream renders nothing while it waits (it blocks on the sentence queue), so it costs no GPU time.
- `service.speak`: a sentence joins the running stream only while the session still has something queued or playing
  (a later piece of the same reply). When nothing is playing, the head is in the idle loop already, so continuing the
  old stream gains nothing and costs time (its hidden flush frames render first: 1.26 s to the first word measured,
  against 0.74 s fresh): the lingering stream is ended at once and the sentence starts a fresh one.

Barge-in: `/stop` cancels the stream, and the stream is now ABORTED (`_abort`: Ditto's stop event, its queues drained
and its idle workers woken) instead of `sdk.close()`, which first rendered every frame still queued. Measured on the
unpatched service: a new turn 0.2 s after `/stop` of a long sentence began speaking 6.5 s later. A stream that ends
normally still closes as before.
Every edit fails the build if its upstream text is not found exactly once. Safe to run twice.
"""
import os
import sys

SRC = sys.argv[1]

EDITS = [
    ("avatar_service/config.py",
     "def _list(name: str, default: str = \"\") -> list[str]:\n",
     "def _stream_linger() -> float:\n"
     "    \"\"\"AVATAR_STREAM_LINGER_S (patched, Eluvo): seconds a speaking stream waits for the next sentence, 0..30.\"\"\"\n"
     "    import logging\n"
     "    import math\n"
     "    raw = os.environ.get(\"AVATAR_STREAM_LINGER_S\", \"\").strip()\n"
     "    if not raw:\n"
     "        return 1.0\n"
     "    try:\n"
     "        v = float(raw)\n"
     "        if not math.isfinite(v):\n"
     "            raise ValueError(raw)\n"
     "    except ValueError:\n"
     "        logging.getLogger(\"avatar.config\").warning(\"AVATAR_STREAM_LINGER_S is not a number; using 1.0\")\n"
     "        return 1.0\n"
     "    return min(30.0, max(0.0, v))\n"
     "\n\n"
     "def _list(name: str, default: str = \"\") -> list[str]:\n"),
    ("avatar_service/config.py",
     "    # frames rendered before an utterance's audio is released (stall-free start; ~330 ms on an RTX 3090)\n",
     "    # patched (Eluvo): seconds a speaking stream waits for the reply's next sentence before it ends (upstream 1.0)\n"
     "    stream_linger_s: float = field(default_factory=_stream_linger)\n"
     "    # frames rendered before an utterance's audio is released (stall-free start; ~330 ms on an RTX 3090)\n"),
    ("avatar_service/ditto_engine.py",
     "class DittoRenderer:\n",
     "def _abort(sdk, timeout: float = 5.0) -> None:\n"
     "    \"\"\"Patched (Eluvo): stop Ditto's worker threads now, without rendering what is still queued (sdk.close()\n"
     "    renders all of it first). Set its stop event, then keep draining its queues and waking idle workers: an empty\n"
     "    feature block for the motion worker (it then checks the stop event), None for the others.\"\"\"\n"
     "    import queue\n"
     "    sdk.stop_event.set()\n"
     "    names = (\"audio2motion_queue\", \"motion_stitch_queue\", \"warp_f3d_queue\", \"decode_f3d_queue\",\n"
     "             \"putback_queue\", \"writer_queue\")\n"
     "    dim = getattr(getattr(sdk, \"wav2feat\", None), \"feat_dim\", None)\n"
     "    end = time.time() + timeout\n"
     "    while any(t.is_alive() for t in sdk.thread_list) and time.time() < end:\n"
     "        for n in names:\n"
     "            q = getattr(sdk, n, None)\n"
     "            if q is None:\n"
     "                continue\n"
     "            try:\n"
     "                while True:\n"
     "                    q.get_nowait()\n"
     "            except queue.Empty:\n"
     "                pass\n"
     "            wake = np.zeros((0, dim), np.float32) if (n == \"audio2motion_queue\" and dim) else None\n"
     "            try:\n"
     "                q.put_nowait(wake)\n"
     "            except queue.Full:\n"
     "                pass\n"
     "        time.sleep(0.005)\n"
     "    if any(t.is_alive() for t in sdk.thread_list):\n"
     "        log.warning(\"Ditto worker threads still running %.0f s after a cancelled stream\", timeout)\n"
     "\n"
     "\n"
     "class DittoRenderer:\n"),
    ("avatar_service/ditto_engine.py",
     "            finally:\n"
     "                sdk.close()\n"
     "\n"
     "    def render_idle(",
     "            finally:\n"
     "                if feed.cancelled:   # patched (Eluvo): /stop frees the renderer now (see _abort)\n"
     "                    _abort(sdk)\n"
     "                else:\n"
     "                    sdk.close()\n"
     "\n"
     "    def render_idle("),
    ("avatar_service/service.py",
     "        sess.timeline.add(utt)\n"
     "        with sess.turn_lock:\n",
     "        playing = sess.timeline.busy   # patched (Eluvo): a later piece of the reply that is playing?\n"
     "        sess.timeline.add(utt)\n"
     "        with sess.turn_lock:\n"
     "            if sess.feed is not None and not playing:\n"
     "                sess.feed.cancel()   # patched (Eluvo): a new turn: end the lingering stream, start a fresh one\n"
     "                sess.feed = None\n"),
    ("avatar_service/service.py",
     "            self.renderer.stream(sess.avatar, feed, on_segment, on_frame, emo=emo)\n",
     "            self.renderer.stream(sess.avatar, feed, on_segment, on_frame, emo=emo,\n"
     "                                 linger_s=self.s.stream_linger_s)   # patched (Eluvo)\n"),
]


def apply(src_root: str, edits) -> None:
    for rel, old, new in edits:
        path = os.path.join(src_root, rel)
        src = open(path).read()
        if new in src:
            print("already patched", rel)
            continue
        if src.count(old) != 1:
            sys.exit(f"{path}: target text not found once; avatar-service changed upstream, review the patch:\n{old}")
        open(path, "w").write(src.replace(old, new))
        print("patched", rel)


apply(SRC, EDITS)
