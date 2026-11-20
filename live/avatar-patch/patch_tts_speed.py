"""Patch avatar-service: Ali can speak faster or slower. Run by build-avatar.sh: python3 patch_tts_speed.py SRC

- `POST /v1/sessions/{id}/say` takes an optional `speed` (a number, 0.8..1.3; anything else is 400 `invalid_speed`).
- An `avatars.json` entry takes an optional `speed`, the default for that avatar (an invalid one is ignored, with one
  log line).
- The TTS request body gets `speed` only when it is set and not 1.0 (Kokoro-FastAPI's OpenAI-compatible
  /v1/audio/speech accepts it). The start-up and session TTS warm-ups do not send it.
Every edit fails the build if its upstream text is not found exactly once. Safe to run twice (see `apply`).
"""
import os
import sys

SRC = sys.argv[1]

EDITS = [
    ("avatar_service/tts.py",
     "class TtsError(RuntimeError):\n    pass\n",
     "class TtsError(RuntimeError):\n    pass\n"
     "\n\n"
     "SPEED_MIN, SPEED_MAX = 0.8, 1.3   # patched (Eluvo): accepted speech speeds\n"
     "\n\n"
     "def valid_speed(v) -> bool:\n"
     "    return isinstance(v, (int, float)) and not isinstance(v, bool) and SPEED_MIN <= v <= SPEED_MAX\n"),
    ("avatar_service/tts.py",
     "                     timeout_s: int = 30) -> tuple[np.ndarray, int, int]:\n",
     "                     timeout_s: int = 30, speed: float | None = None) -> tuple[np.ndarray, int, int]:\n"),
    ("avatar_service/tts.py",
     "    body = {\"model\": model, \"voice\": voice, \"input\": text, \"response_format\": \"wav\"}\n",
     "    body = {\"model\": model, \"voice\": voice, \"input\": text, \"response_format\": \"wav\"}\n"
     "    if speed is not None and float(speed) != 1.0:   # patched (Eluvo)\n"
     "        body[\"speed\"] = float(speed)\n"),
    ("avatar_service/avatars.py",
     "from dataclasses import asdict, dataclass\n",
     "from dataclasses import asdict, dataclass\n"
     "from typing import Optional\n"
     "\n"
     "from .tts import valid_speed   # patched (Eluvo)\n"),
    ("avatar_service/avatars.py",
     "    emo: int = 4        # Ditto emotion class 0..7 (4 = the model's default)\n",
     "    emo: int = 4        # Ditto emotion class 0..7 (4 = the model's default)\n"
     "    speed: Optional[float] = None   # patched (Eluvo): default speech speed 0.8..1.3; None = the TTS default\n"),
    ("avatar_service/avatars.py",
     "def load_catalog(avatars_dir: str) -> dict[str, Avatar]:\n",
     "def _speed(aid: str, v) -> Optional[float]:\n"
     "    if v is None:\n"
     "        return None\n"
     "    if valid_speed(v):\n"
     "        return float(v)\n"
     "    import logging\n"
     "    logging.getLogger(\"avatar.avatars\").warning(\"avatar %s: speed must be a number 0.8..1.3; ignored\", aid)\n"
     "    return None\n"
     "\n\n"
     "def load_catalog(avatars_dir: str) -> dict[str, Avatar]:\n"),
    ("avatar_service/avatars.py",
     "out[aid] = Avatar(aid, img, m.get(\"name\", aid.title()), m.get(\"voice\", \"af_heart\"), int(m.get(\"emo\", 4)))\n",
     "out[aid] = Avatar(aid, img, m.get(\"name\", aid.title()), m.get(\"voice\", \"af_heart\"), int(m.get(\"emo\", 4)),\n"
     "                                 _speed(aid, m.get(\"speed\")))   # patched (Eluvo)\n"),
    ("avatar_service/server.py",
     "from .tts import TtsError, synthesize\n",
     "from .tts import TtsError, synthesize, valid_speed\n"),
    ("avatar_service/server.py",
     "        raise ServiceError(400, \"invalid_emo\", \"emo must be an integer 0..7\")\n",
     "        raise ServiceError(400, \"invalid_emo\", \"emo must be an integer 0..7\")\n"
     "    speed = body.get(\"speed\")   # patched (Eluvo)\n"
     "    if speed is not None and not valid_speed(speed):\n"
     "        raise ServiceError(400, \"invalid_speed\", \"speed must be a number 0.8..1.3\")\n"),
    ("avatar_service/server.py",
     "                                                 body.get(\"voice\") or sess.voice, text, svc.s.tts_timeout_s)\n",
     "                                                 body.get(\"voice\") or sess.voice, text, svc.s.tts_timeout_s,\n"
     "                                                 speed=speed if speed is not None else sess.avatar.speed)\n"),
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
