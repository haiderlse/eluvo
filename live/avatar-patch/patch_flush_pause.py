"""Patch avatar-service: the silence a stream renders after a sentence is shown as that sentence's closing pause.
Run by build-avatar.sh: python3 patch_flush_pause.py SRC

When no new sentence arrives within 0.15 s, `DittoRenderer.stream` appends silence (the flush) so the last speech
frames leave Ditto's pipeline. Upstream drops those frames ("belong to nobody"), so when the next sentence continues
the same stream the head skips their motion in one frame (a 13-14 px jump, .superpowers/sdd/round1/jerk-diagnosis.md).

- `service._run_turn`: up to TAIL_FRAMES flush frames after a sentence are appended to it as frames past its audio,
  and `Timeline.extend` is told how many there are. TAIL_FRAMES is AVATAR_PIECE_PAUSE_FRAMES (default
  PIECE_PAUSE_DEFAULT, 2..24): the shortest pause that still eases the head back smoothly, since it is latency.
- `Timeline._plan`: the sentence after a closing pause keeps only PAUSE_LEAD_FRAMES (4) of its leading silence,
  audio and video alike (upstream kept all of it for a queued sentence; this Kokoro voice's lead is ~50 ms, so it
  rarely trims anything here).
- `service.speak` keeps only KEEP_TRAIL_FRAMES (120 ms) of a sentence's trailing silence (Kokoro's is ~0.4 s), audio
  and video alike, when AVATAR_TRIM_LEAD_SILENCE is on (the default): the closing pause follows it, and the two added
  up to 0.94 s of silence between sentences (measured). The stream's flush is silence too, so Ditto's lips see the
  same audio.
- `Timeline.extend`: the sentence's closing pause (`Utterance.tail`). The next sentence is placed after it, with
  silence on the audio track (`release` fills the gap), so audio and video stay in sync. It is ignored once playback
  has passed the sentence or a later sentence has been placed (it never makes a pause longer than the frames shown).
- `utterance_end` still fires when the AUDIO ends; the sentence stays on the timeline (and `busy`) through its pause.
  `stop()` sends no second `utterance_end` for a sentence whose audio is over.
Every edit fails the build if its upstream text is not found exactly once. Safe to run twice (see `apply`).
"""
import os
import sys

SRC = sys.argv[1]

EDITS = [
    ("avatar_service/ditto_engine.py",
     "FLUSH_WAIT_S = 0.15\n",
     "FLUSH_WAIT_S = 0.15\n"
     "PIECE_PAUSE_DEFAULT = 6   # patched (Eluvo): see _piece_pause_frames\n"
     "\n"
     "\n"
     "def _piece_pause_frames() -> int:\n"
     "    \"\"\"Patched (Eluvo): AVATAR_PIECE_PAUSE_FRAMES, the flush frames shown after a sentence as its closing pause\n"
     "    (2..24; unset or not a number: PIECE_PAUSE_DEFAULT). The smallest pause over which the head still eases back\n"
     "    smoothly (eye step <= 5 px measured), because every frame of it is latency between the reply's sentences.\"\"\"\n"
     "    raw = os.environ.get(\"AVATAR_PIECE_PAUSE_FRAMES\", \"\").strip()\n"
     "    if not raw:\n"
     "        return PIECE_PAUSE_DEFAULT\n"
     "    try:\n"
     "        v = int(raw)\n"
     "    except ValueError:\n"
     "        log.warning(\"AVATAR_PIECE_PAUSE_FRAMES is not a whole number; using %d\", PIECE_PAUSE_DEFAULT)\n"
     "        return PIECE_PAUSE_DEFAULT\n"
     "    return min(24, max(2, v))\n"
     "\n"
     "\n"
     "TAIL_FRAMES = _piece_pause_frames()   # patched (Eluvo): flush frames shown after a sentence as its closing pause\n"),
    ("avatar_service/session.py",
     "KEEP_LEAD_FRAMES = 3   # keep 120 ms of a sentence's leading silence\n",
     "KEEP_LEAD_FRAMES = 3   # keep 120 ms of a sentence's leading silence\n"
     "# patched (Eluvo): a sentence after a closing pause keeps this much of its lead (the lips' ease-in,\n"
     "# max(KEEP_LEAD_FRAMES, ditto_engine.MOUTH_IN_FRAMES)); the pause itself is the gap between the sentences\n"
     "PAUSE_LEAD_FRAMES = 4\n"
     "KEEP_TRAIL_FRAMES = 3   # patched (Eluvo): trailing silence kept after a sentence's voice (see trim_trailing_silence)\n"
     "\n"
     "\n"
     "def trim_trailing_silence(x: np.ndarray, sr: int, keep_frames: int = KEEP_TRAIL_FRAMES) -> np.ndarray:\n"
     "    \"\"\"Patched (Eluvo): `x` (float mono at `sr`) with at most `keep_frames` video frames of trailing silence.\n"
     "    Kokoro ends a sentence with ~0.4 s of it, and the closing pause follows, so the voice stopped for that silence\n"
     "    plus the pause between two sentences. The stream's flush is silence too, so Ditto sees the same audio.\"\"\"\n"
     "    from .audio import lead_silence_ms\n"
     "    trail_ms = lead_silence_ms(x[::-1], sr, window=max(1, 512 * sr // 48000))   # 512 samples at 48 kHz, as speak\n"
     "    cut = int((trail_ms - keep_frames * 40) * sr / 1000)\n"
     "    return x[: len(x) - cut] if 0 < cut < len(x) else x\n"),
    ("avatar_service/service.py",
     "        a48f = resample(audio, sr, OUT_SR)\n",
     "        if self.s.trim_lead_silence:   # patched (Eluvo): a short trailing silence (session.trim_trailing_silence)\n"
     "            from .session import trim_trailing_silence\n"
     "            audio = trim_trailing_silence(audio, sr)\n"
     "        a48f = resample(audio, sr, OUT_SR)\n"),
    ("avatar_service/session.py",
     "        fresh = not self.utts or self.utts[0] is utt\n"
     "        trim = max(0, lead - KEEP_LEAD_FRAMES) if (fresh and self.trim_lead) else 0\n",
     "        fresh = not self.utts or self.utts[0] is utt\n"
     "        keep = KEEP_LEAD_FRAMES if fresh else None\n"
     "        i = next((k for k, u in enumerate(self.utts) if u is utt), 0)   # by identity (dataclass == compares audio)\n"
     "        if keep is None and i > 0 and self.utts[i - 1].tail > 0:\n"
     "            keep = PAUSE_LEAD_FRAMES   # patched (Eluvo): after a closing pause (audio and video trimmed alike)\n"
     "        trim = max(0, lead - keep) if (keep is not None and self.trim_lead) else 0\n"),
    ("avatar_service/session.py",
     "    trim_frames: int = 0              # leading-silence frames skipped at release\n",
     "    trim_frames: int = 0              # leading-silence frames skipped at release\n"
     "    tail: int = 0                     # patched (Eluvo): closing-pause frames shown after the audio (Timeline.extend)\n"
     "    ended: bool = False               # patched (Eluvo): utterance_end sent\n"),
    ("avatar_service/session.py",
     "\"trimmed_ms\": self.trim_frames * 40, \"start_tick\": self.start_tick,",
     "\"trimmed_ms\": self.trim_frames * 40, \"tail_ms\": self.tail * 40, \"start_tick\": self.start_tick,"),
    ("avatar_service/session.py",
     "                if u.end_tick is not None:\n"
     "                    start = max(start, u.end_tick)\n",
     "                if u.end_tick is not None:\n"
     "                    start = max(start, u.end_tick + u.tail)   # patched (Eluvo): after its closing pause\n"),
    ("avatar_service/session.py",
     "        utt.end_tick = utt.start_tick + total\n",
     "        utt.end_tick = utt.start_tick + total\n"
     "\n"
     "    def extend(self, utt: Utterance, frames: int) -> None:\n"
     "        \"\"\"Patched (Eluvo): the renderer has `frames` frames of this sentence, the ones past its audio being the\n"
     "        stream's closing silence. Show them as the sentence's pause (silence on the audio track) instead of skipping\n"
     "        their head motion. Ignored once playback has left the sentence or a later one is already placed.\"\"\"\n"
     "        i = next((k for k, u in enumerate(self.utts) if u is utt), None)   # identity: == compares the audio\n"
     "        if utt.cancelled or utt.end_tick is None or i is None:\n"
     "            return\n"
     "        if any(u.start_tick is not None for u in self.utts[i + 1:]):\n"
     "            return\n"
     "        utt.tail = max(utt.tail, frames - utt.audio_frames)\n"),
    ("avatar_service/session.py",
     "            for u in self.utts:\n"
     "                u.cancelled = True\n"
     "                ids.append(u.id)\n",
     "            for u in self.utts:\n"
     "                u.cancelled = True\n"
     "                if u.ended:          # patched (Eluvo): its audio is over (closing pause): nothing to cancel\n"
     "                    self.history.append(u.stats())\n"
     "                    continue\n"
     "                u.ended = True\n"
     "                ids.append(u.id)\n"),
    ("avatar_service/session.py",
     "            self.history.append(utt.stats())\n"
     "            self.on_event({\"type\": \"utterance_end\", \"id\": utt.id, \"cancelled\": utt.cancelled})\n",
     "            self.history.append(utt.stats())\n"
     "            if not utt.ended:   # patched (Eluvo): sent when the audio ended, before its closing pause\n"
     "                utt.ended = True\n"
     "                self.on_event({\"type\": \"utterance_end\", \"id\": utt.id, \"cancelled\": utt.cancelled})\n"),
    ("avatar_service/session.py",
     "        while self.utts and self.utts[0].end_tick is not None and t >= self.utts[0].end_tick:\n"
     "            self._drop(self.utts[0])\n"
     "        u = self.utts[0] if self.utts else None\n",
     "        while self.utts and self.utts[0].end_tick is not None and t >= self.utts[0].end_tick + self.utts[0].tail:\n"
     "            self._drop(self.utts[0])\n"
     "        u = self.utts[0] if self.utts else None\n"
     "        if u is not None and u.end_tick is not None and t >= u.end_tick and not u.ended:\n"
     "            u.ended = True      # patched (Eluvo): the audio is over; its closing pause still shows\n"
     "            self.on_event({\"type\": \"utterance_end\", \"id\": u.id, \"cancelled\": u.cancelled})\n"),
    ("avatar_service/service.py",
     "            # frames of the flush silence between sentences belong to nobody\n",
     "            # patched (Eluvo): the flush silence after a sentence is its closing pause, shown rather than skipped\n"
     "            from .ditto_engine import TAIL_FRAMES\n"
     "            prev = max((s for s in segs if s[0] + s[1] <= g), key=lambda s: s[0], default=None)\n"
     "            if prev is not None and not prev[2].cancelled and g < prev[0] + prev[1] + TAIL_FRAMES:\n"
     "                first, _, utt, _ = prev\n"
     "                h, w = img.shape[:2]\n"
     "                utt.frames.append((g - first, img[: h - h % 2, : w - w % 2]))\n"
     "                loop.call_soon_threadsafe(tl.extend, utt, g - first + 1)\n"),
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
