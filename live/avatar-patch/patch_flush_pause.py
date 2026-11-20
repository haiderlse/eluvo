"""Patch avatar-service: the silence a stream renders after a sentence is shown as that sentence's closing pause.
Run by build-avatar.sh: python3 patch_flush_pause.py SRC

When no new sentence arrives within 0.15 s, `DittoRenderer.stream` appends silence (the flush) so the last speech
frames leave Ditto's pipeline. Upstream drops those frames ("belong to nobody"), so when the next sentence continues
the same stream the head skips their motion in one frame (a 13-14 px jump, .superpowers/sdd/round1/jerk-diagnosis.md).

- `service._run_turn`: up to TAIL_FRAMES (12, 480 ms) flush frames after a sentence are appended to it as frames past
  its audio, and `Timeline.extend` is told how many there are.
- `Timeline.extend`: the sentence's closing pause (`Utterance.tail`). The next sentence is placed after it, with
  silence on the audio track (`release` fills the gap), so audio and video stay in sync. It is ignored once playback
  has passed the sentence or a later sentence has been placed (it never makes a pause longer than the frames shown).
- `utterance_end` still fires when the AUDIO ends; the sentence stays on the timeline (and `busy`) through its pause.
  `stop()` sends no second `utterance_end` for a sentence whose audio is over.
Every edit fails the build if its upstream text is not found exactly once. Safe to run twice.
"""
import os
import sys

SRC = sys.argv[1]

EDITS = [
    ("avatar_service/ditto_engine.py",
     "FLUSH_WAIT_S = 0.15\n",
     "FLUSH_WAIT_S = 0.15\n"
     "TAIL_FRAMES = 12   # patched (Eluvo): flush frames shown after a sentence as its closing pause (480 ms)\n"),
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
     "        if utt.cancelled or utt.end_tick is None or utt not in self.utts:\n"
     "            return\n"
     "        if any(u.start_tick is not None for u in self.utts[self.utts.index(utt) + 1:]):\n"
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
