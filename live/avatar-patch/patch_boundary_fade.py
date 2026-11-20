"""Patch avatar-service: Ali's head eases into and out of speaking instead of snapping.
Run by build-avatar.sh after patch_flush_pause.py: python3 patch_boundary_fade.py SRC

Measured before (.superpowers/sdd/round1/jerk-diagnosis.md): the idle loop and the speech stream were cut together
with no blend. The head ends a reply pitched 4-6 degrees up and snapped back to the idle pose (18-26 px), and jumped
8-9 px when he began.

In Ditto's motion (`DittoRenderer.stream`):
- Every flush (the silence appended when no sentence is waiting) is now `flush_len(end)` frames: just enough that
  Ditto's online pipeline emits all of the sentence and TAIL_FRAMES of pause at once. (HuBERT needs 2 future frames
  and works in chunks of 5; the motion model emits a block of 10 only once the next block is in. A 12-frame flush
  left the sentence's last frames inside the pipeline until the next sentence or the end of the stream, which with
  a long linger froze the video at the end of a sentence.)
- Over the sentence's own trailing silence (at most MAX_EASE_TRAIL frames: still inside Ditto's pipeline when the
  flush is decided) and the first TAIL_FRAMES of the flush, the head eases (cosine) back to the stream's first pose,
  Ditto's own `fade_type="d0"` with `fade_out_keys` pitch, yaw, roll and t, and the lips close to the portrait's mouth
  (`mouth_alpha`, as in the idle loop). Starting where the voice stops makes the ease longer and gentler at no cost
  in latency (a 6-frame pause alone peaked at 6 px at the end of a reply, measured). No blink starts over the shown
  pause and one in progress is cut short (`eye_open`): a blink there ghosted in the dissolve into the idle loop. The
  rest of the flush is held at that pose and never shown, and Ditto's scripted blinks do not advance over it
  (`hold_eye`; otherwise the next sentence could open mid-blink, seen live). When the
  stream ends, it waits for the pause to be out and then stops (patch_stream_linger.py `_abort`) instead of rendering
  those hidden frames: they kept the renderer busy ~0.5 s, delaying a new turn that came just then.
- A sentence that follows a flush eases out of that pose again over FADE_IN_FRAMES (its lips over MOUTH_IN_FRAMES),
  from its first shown frame: the lead frames `Timeline._plan` trims (all but PAUSE_LEAD_FRAMES) hold the pose. The
  first sentence of a stream gets no ease-in.
In the video (`Timeline.next_video`, set up by `service.create_session`):
- Switching between the idle loop and speech cross-fades: KEEP_LEAD_FRAMES (3) frames into speech (the lead silence
  that is kept, so the first word is not delayed and not blended), 6 frames back into the idle loop.
- When the next sentence is queued but not yet placed, the pause's last frame is held for up to 10 frames (400 ms)
  instead of flashing the idle loop.
Upstream behaviour is unchanged by default (`Timeline(xfade_in=0, xfade_out=0, hold=0)`).
Every edit fails the build if its upstream text is not found exactly once. Safe to run twice (see `apply`).
"""
import os
import sys

SRC = sys.argv[1]

EDITS = [
    ("avatar_service/ditto_engine.py",
     "TAIL_FRAMES = _piece_pause_frames()   # patched (Eluvo): flush frames shown after a sentence as its closing pause\n",
     "TAIL_FRAMES = _piece_pause_frames()   # patched (Eluvo): flush frames shown after a sentence as its closing pause\n"
     "FADE_POSE_KEYS = (\"pitch\", \"yaw\", \"roll\", \"t\")   # patched (Eluvo): eased to the stream's first pose in a pause\n"
     "FADE_IN_FRAMES = 12   # patched (Eluvo): the head eases out of that pose again when the next sentence starts\n"
     "MOUTH_IN_FRAMES = 4   # patched (Eluvo): ... and the lips, faster\n"
     "CLOSE_WAIT_S = 30.0   # patched (Eluvo): at a stream's end, wait this long for its closing pause, then sdk.close()\n"
     "MAX_EASE_TRAIL = 6   # patched (Eluvo): at most this many frames of a sentence's trailing silence join the ease back\n"
     "from .session import PAUSE_LEAD_FRAMES   # noqa: E402  patched (Eluvo): see _ease_in\n"
     "\n"
     "\n"
     "def flush_len(end: int, tail: int = TAIL_FRAMES) -> int:\n"
     "    \"\"\"Patched (Eluvo): frames of silence to append after stream frame `end` so that Ditto's online pipeline emits\n"
     "    every frame before `end + tail` now, not when the stream closes. HuBERT chunk k (5 frames) needs audio up to\n"
     "    frame 5k + 7.125 (3 past frames of prefix, 2 future, +80 samples); the motion model takes features in blocks\n"
     "    of 10 and emits a block once the next one is in. So `need` features need `need + 3` frames of audio.\"\"\"\n"
     "    need = -(-(end + tail) // 10) * 10 + 10\n"
     "    return max(tail, need + 3 - end)\n"
     "\n"
     "\n"
     "def _ease_out(sdk, first: int, n: int, tail: int = TAIL_FRAMES) -> None:\n"
     "    \"\"\"Patched (Eluvo): over a flush, ease the head (Ditto fade_type d0) and lips back to the stream's first frame.\"\"\"\n"
     "    for i in range(n):\n"
     "        a = 0.0 if i + 1 >= tail else 0.5 + 0.5 * math.cos(math.pi * (i + 1) / tail)\n"
     "        # eyes: open over the shown pause (a blink there ghosts in the dissolve into the idle loop); frames past\n"
     "        # the pause are never shown: the blink plan holds, or the next sentence may open mid-blink\n"
     "        p = sdk.ctrl_info.get(first + i, {})   # a short sentence still easing in: carry on from where it is\n"
     "        sdk.ctrl_info[first + i] = {\"fade_alpha\": a * p.get(\"fade_alpha\", 1.0), \"fade_out_keys\": FADE_POSE_KEYS,\n"
     "                                    \"mouth_alpha\": a * p.get(\"mouth_alpha\", 1.0),\n"
     "                                    **({\"hold_eye\": True} if i >= tail else {\"eye_open\": True})}\n"
     "\n"
     "\n"
     "def _wait_emitted(sdk, g: list, n: int) -> bool:\n"
     "    \"\"\"Patched (Eluvo): wait until frames 0..n-1 of the stream are out (False: timeout or a failed worker).\"\"\"\n"
     "    end = time.time() + CLOSE_WAIT_S\n"
     "    while g[0] < n:\n"
     "        stop = getattr(sdk, \"stop_event\", None)\n"
     "        if time.time() > end or getattr(sdk, \"worker_exception\", None) is not None or (stop and stop.is_set()):\n"
     "            return False\n"
     "        time.sleep(0.005)\n"
     "    return True\n"
     "\n"
     "\n"
     "def _lead_frames(a16: np.ndarray) -> int:\n"
     "    \"\"\"Patched (Eluvo): whole frames of leading silence, as `service.speak` measures it on the 48 kHz audio.\"\"\"\n"
     "    from .audio import OUT_SR, lead_silence_ms\n"
     "    return lead_silence_ms(a16, DITTO_SR, window=512 * DITTO_SR // OUT_SR) // 40\n"
     "\n"
     "\n"
     "def _trail_frames(a16: np.ndarray) -> int:\n"
     "    \"\"\"Patched (Eluvo): frames of trailing silence (at most MAX_EASE_TRAIL) the pause's ease may start over. They\n"
     "    are still inside Ditto's pipeline when a flush is decided (it holds back at least ~13 frames until more audio\n"
     "    comes), so their controls can still be set.\"\"\"\n"
     "    from .audio import OUT_SR, lead_silence_ms\n"
     "    ms = lead_silence_ms(a16[::-1], DITTO_SR, window=512 * DITTO_SR // OUT_SR)\n"
     "    return min(MAX_EASE_TRAIL, int(round(ms / 40)))\n"
     "\n"
     "\n"
     "def _ease_in(sdk, first: int, skip: int = 0) -> None:\n"
     "    \"\"\"Patched (Eluvo): a sentence after a flush eases out of the first pose into the model's own motion, from its\n"
     "    first shown frame: the `skip` frames before it are its trimmed lead (Timeline._plan keeps PAUSE_LEAD_FRAMES),\n"
     "    never shown, held at that pose with the blink plan held.\"\"\"\n"
     "    for i in range(skip):\n"
     "        sdk.ctrl_info[first + i] = {\"fade_alpha\": 0.0, \"fade_out_keys\": FADE_POSE_KEYS, \"mouth_alpha\": 0.0,\n"
     "                                    \"hold_eye\": True}\n"
     "    for i in range(FADE_IN_FRAMES):\n"
     "        a = 0.5 - 0.5 * math.cos(math.pi * (i + 1) / (FADE_IN_FRAMES + 1))\n"
     "        m = 0.5 - 0.5 * math.cos(math.pi * (i + 1) / (MOUTH_IN_FRAMES + 1)) if i < MOUTH_IN_FRAMES else 1.0\n"
     "        sdk.ctrl_info[first + skip + i] = {\"fade_alpha\": a, \"fade_out_keys\": FADE_POSE_KEYS, \"mouth_alpha\": m}\n"),
    ("avatar_service/ditto_engine.py",
     "            alpha = kw.pop(\"mouth_alpha\", self.mouth_alpha)\n",
     "            alpha = kw.pop(\"mouth_alpha\", self.mouth_alpha)\n"
     "            hold_eye = kw.pop(\"hold_eye\", False)   # patched (Eluvo): see _ease_out\n"
     "            if kw.pop(\"eye_open\", False):          # patched (Eluvo): a shown pause: no blink starts, and one in\n"
     "                hold_eye = True                      # progress is cut short (its plan skipped to the open eye)\n"
     "                plan = getattr(self, \"delta_eye_idx_list\", None)\n"
     "                if getattr(self, \"drive_eye\", False) and getattr(self, \"delta_eye_arr\", None) is not None and plan:\n"
     "                    for _ in range(len(plan)):\n"
     "                        if plan[self.idx % len(plan)] == 0:\n"
     "                            break\n"
     "                        self.idx += 1\n"
     "            idx0 = self.idx\n"),
    ("avatar_service/ditto_engine.py",
     "            return super().__call__(x_s_info, x_d_info, **kw)\n",
     "            out = super().__call__(x_s_info, x_d_info, **kw)\n"
     "            if hold_eye:\n"
     "                self.idx = idx0   # patched (Eluvo): the blink plan does not advance over a hidden frame\n"
     "            return out\n"),
    ("avatar_service/ditto_engine.py",
     "            with contextlib.redirect_stdout(io.StringIO()):\n"
     "                sdk.setup(avatar.image, \"/tmp/avatar-unused.mp4\", **kw)\n"
     "            sdk.writer_pbar.disable = True\n"
     "            sdk.writer.cb = emit\n"
     "            sdk.setup_Nd(N_d=-1)",
     "            kw[\"fade_type\"] = \"d0\"   # patched (Eluvo): pauses ease back to the stream's first pose (_ease_out)\n"
     "            with contextlib.redirect_stdout(io.StringIO()):\n"
     "                sdk.setup(avatar.image, \"/tmp/avatar-unused.mp4\", **kw)\n"
     "            sdk.writer_pbar.disable = True\n"
     "            sdk.writer.cb = emit\n"
     "            sdk.setup_Nd(N_d=-1)"),
    ("avatar_service/ditto_engine.py",
     "                            buf = np.concatenate([buf, np.zeros(FLUSH_FRAMES * SAMPLES_PER_VIDEO_FRAME, np.float32)])\n"
     "                            frames_in += FLUSH_FRAMES\n",
     "                            n_flush = flush_len(frames_in)   # patched (Eluvo): emits the whole pause now\n"
     "                            shown_end = frames_in + TAIL_FRAMES\n"
     "                            # the ease starts where the voice stopped: over the sentence's own trailing silence\n"
     "                            _ease_out(sdk, frames_in - trail, n_flush + trail, TAIL_FRAMES + trail)\n"
     "                            buf = np.concatenate([buf, np.zeros(n_flush * SAMPLES_PER_VIDEO_FRAME, np.float32)])\n"
     "                            frames_in += n_flush\n"),
    ("avatar_service/ditto_engine.py",
     "                    on_segment(key, frames_in, n)\n"
     "                    buf = np.concatenate([buf, a16])\n",
     "                    if flushed and frames_in > 0:   # patched (Eluvo): after a pause, ease out of the first pose\n"
     "                        _ease_in(sdk, frames_in, max(0, _lead_frames(a16) - PAUSE_LEAD_FRAMES))\n"
     "                    shown_end, trail = None, min(n, _trail_frames(a16))\n"
     "                    on_segment(key, frames_in, n)\n"
     "                    buf = np.concatenate([buf, a16])\n"),
    ("avatar_service/ditto_engine.py",
     "            pos, frames_in, flushed = 0, 0, True\n",
     "            pos, frames_in, flushed = 0, 0, True\n"
     "            shown_end = None   # patched (Eluvo): frames to emit before the rest of the flush may be skipped\n"
     "            trail = 0          # patched (Eluvo): trailing-silence frames of the last sentence (see _trail_frames)\n"),
    ("avatar_service/ditto_engine.py",
     "                    _abort(sdk)\n"
     "                else:\n"
     "                    sdk.close()\n",
     "                    _abort(sdk)\n"
     "                elif shown_end is not None and _wait_emitted(sdk, g, shown_end):\n"
     "                    _abort(sdk)   # patched (Eluvo): the pause is out; the rest of the flush is never shown\n"
     "                else:\n"
     "                    sdk.close()\n"),
    ("avatar_service/session.py",
     "    def __init__(self, preroll: int = 8, on_event: Callable[[dict], None] = lambda e: None, trim_lead: bool = True):\n",
     "    def __init__(self, preroll: int = 8, on_event: Callable[[dict], None] = lambda e: None, trim_lead: bool = True,\n"
     "                 xfade_in: int = 0, xfade_out: int = 0, hold: int = 0):\n"
     "        # patched (Eluvo): cross-fade frames idle -> speech and speech -> idle; frames to hold a pause's last frame\n"
     "        # while the next sentence is queued but not placed yet (0 = upstream: hard cuts)\n"
     "        self.xfade_in, self.xfade_out, self.hold = xfade_in, xfade_out, hold\n"
     "        self._src: Optional[str] = None   # \"idle\" | \"speech\": what the last shown frame came from\n"
     "        self._xf: Optional[list] = None   # [from_frame, n, j] of a running cross-fade\n"
     "        self._held = 0\n"),
    ("avatar_service/session.py",
     "        if u is None or u.start_tick is None or t < u.start_tick + u.trim_frames:\n"
     "            f = idle(t)\n"
     "            if f is not None:\n"
     "                self.last_frame = f\n"
     "            return self.last_frame\n",
     "        if u is None or u.start_tick is None or t < u.start_tick + u.trim_frames:\n"
     "            if self._src == \"speech\" and u is not None and self._held < self.hold:\n"
     "                self._held += 1   # patched (Eluvo): the next sentence is on its way: hold, don't flash idle\n"
     "                return self.last_frame\n"
     "            return self._show(idle(t), \"idle\")\n"),
    ("avatar_service/session.py",
     "        if frame is not None:\n"
     "            self.last_frame = frame\n"
     "        return self.last_frame               # missing: hold the previous frame\n",
     "        if frame is not None:\n"
     "            return self._show(frame, \"speech\")   # patched (Eluvo)\n"
     "        return self.last_frame               # missing: hold the previous frame\n"
     "\n"
     "    def _show(self, f: Optional[np.ndarray], src: str) -> Optional[np.ndarray]:\n"
     "        \"\"\"Patched (Eluvo): show `f`, cross-fading from the last frame when the source changes (idle <-> speech).\"\"\"\n"
     "        if f is None:\n"
     "            return self.last_frame\n"
     "        if src != self._src:\n"
     "            n = self.xfade_in if src == \"speech\" else self.xfade_out\n"
     "            prev = self.last_frame\n"
     "            self._xf = [prev, n, 0] if (self._src is not None and n > 0 and prev is not None) else None\n"
     "            self._src = src\n"
     "        if src == \"speech\":\n"
     "            self._held = 0\n"
     "        if self._xf is not None:\n"
     "            a, n, j = self._xf\n"
     "            if a.shape == f.shape:\n"
     "                import cv2\n"
     "                w = (j + 1) / (n + 1)\n"
     "                f = cv2.addWeighted(f, w, a, 1.0 - w, 0)\n"
     "            self._xf = [a, n, j + 1] if j + 1 < n else None\n"
     "        self.last_frame = f\n"
     "        return f\n"),
    ("avatar_service/service.py",
     "                       Timeline(preroll=self.s.preroll_frames, trim_lead=self.s.trim_lead_silence))\n",
     "                       Timeline(preroll=self.s.preroll_frames, trim_lead=self.s.trim_lead_silence,\n"
     "                                xfade_in=KEEP_LEAD_FRAMES, xfade_out=6, hold=10))   # patched (Eluvo): no hard cuts\n"),
    ("avatar_service/service.py",
     "from .session import Timeline, Utterance\n",
     "from .session import KEEP_LEAD_FRAMES, Timeline, Utterance   # patched (Eluvo)\n"),
]


def apply(src_root: str, edits, tag: str) -> None:
    """Each edit leaves a marker line at the end of its file, so a second run (of this script or of the whole chain,
    whose later scripts rewrite text this one inserted) is a no-op."""
    for i, (rel, old, new) in enumerate(edits):
        path = os.path.join(src_root, rel)
        src = open(path).read()
        mark = f"# eluvo-patch: {tag} edit {i}\n"
        if mark in src:
            print("already patched", rel)
            continue
        if src.count(old) != 1:
            sys.exit(f"{path}: target text not found once; avatar-service changed upstream, review the patch:\n{old}")
        src = src.replace(old, new)
        open(path, "w").write(src + ("" if src.endswith("\n") else "\n") + mark)
        print("patched", rel)


apply(SRC, EDITS, os.path.basename(__file__))
