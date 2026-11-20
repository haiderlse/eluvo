"""Patch avatar-service: AVATAR_POSE_GAIN scales Ali's head motion while he speaks. Run by build-avatar.sh:
python3 patch_pose_gain.py SRC

Ditto drives the head relative to a stream's first frame: pose = portrait + (model - first) * gain, per key of its
`use_d_keys` setup argument (core/atomic_components/motion_stitch.py). At a gain g other than 1.0 the speaking stream
(`DittoRenderer.stream`) is set up with use_d_keys={"exp": 1, "pitch": g, "yaw": g, "roll": g, "t": g}, the same
argument live/avatar-patch/measure_motion.py measures (gain 1.5: head pose sd and range x1.48). The lips (`exp`) keep
gain 1. The idle loop and the gesture clips are untouched (their own setup has no use_d_keys, and the idle cache key
is unchanged). The value is clamped to 0.5..2.0; a value that is not a number falls back to 1.0 with one log line.
Every edit fails the build if its upstream text is not found exactly once. Safe to run twice (see `apply`).
"""
import os
import sys

SRC = sys.argv[1]

EDITS = [
    ("avatar_service/config.py",
     "def _list(name: str, default: str = \"\") -> list[str]:\n",
     "def _pose_gain() -> float:\n"
     "    \"\"\"AVATAR_POSE_GAIN (patched, Eluvo): head-motion gain while speaking, 0.5..2.0; not a number -> 1.0.\"\"\"\n"
     "    import logging\n"
     "    import math\n"
     "    raw = os.environ.get(\"AVATAR_POSE_GAIN\", \"\").strip()\n"
     "    if not raw:\n"
     "        return 1.0\n"
     "    try:\n"
     "        g = float(raw)\n"
     "        if not math.isfinite(g):\n"
     "            raise ValueError(raw)\n"
     "    except ValueError:\n"
     "        logging.getLogger(\"avatar.config\").warning(\"AVATAR_POSE_GAIN is not a number; using 1.0\")\n"
     "        return 1.0\n"
     "    c = min(2.0, max(0.5, g))\n"
     "    if c != g:\n"
     "        logging.getLogger(\"avatar.config\").warning(\"AVATAR_POSE_GAIN %s is outside 0.5..2.0; using %s\", g, c)\n"
     "    return c\n"
     "\n\n"
     "def _list(name: str, default: str = \"\") -> list[str]:\n"),
    ("avatar_service/config.py",
     "    sampling_steps: int = field(default_factory=lambda: _int(\"AVATAR_SAMPLING_STEPS\", 10))\n",
     "    sampling_steps: int = field(default_factory=lambda: _int(\"AVATAR_SAMPLING_STEPS\", 10))\n"
     "    # head-motion gain while speaking (patched, Eluvo); 1.0 = Ditto's own motion. Not applied to idle or gestures\n"
     "    pose_gain: float = field(default_factory=_pose_gain)\n"),
    ("avatar_service/ditto_engine.py",
     "    def __init__(self, ditto_dir: str, ditto_models: str, data_root: str, sampling_steps: int = 10):\n",
     "    def __init__(self, ditto_dir: str, ditto_models: str, data_root: str, sampling_steps: int = 10,\n"
     "                 pose_gain: float = 1.0):\n"
     "        self.pose_gain = float(pose_gain)   # patched (Eluvo): speaking streams only, see stream()\n"),
    ("avatar_service/ditto_engine.py",
     "\n            kw = dict(online_mode=True, sampling_timesteps=self.steps, emo=avatar.emo if emo is None else emo)\n",
     "\n            kw = dict(online_mode=True, sampling_timesteps=self.steps, emo=avatar.emo if emo is None else emo)\n"
     "            if self.pose_gain != 1.0:   # patched (Eluvo): more head motion while speaking; lips (exp) unchanged\n"
     "                pg = self.pose_gain   # (not `g`: that is the frame counter above)\n"
     "                kw[\"use_d_keys\"] = {\"exp\": 1, \"pitch\": pg, \"yaw\": pg, \"roll\": pg, \"t\": pg}\n"),
    ("avatar_service/service.py",
     "self.renderer = DittoRenderer(self.s.ditto_dir, self.s.ditto_models, self.engines_dir, self.s.sampling_steps)\n",
     "self.renderer = DittoRenderer(self.s.ditto_dir, self.s.ditto_models, self.engines_dir, self.s.sampling_steps,\n"
     "                                              pose_gain=self.s.pose_gain)   # patched (Eluvo)\n"),
    ("avatar_service/service.py",
     "\"data_dir\": self.s.data_dir, \"sampling_steps\": self.s.sampling_steps,\n",
     "\"data_dir\": self.s.data_dir, \"sampling_steps\": self.s.sampling_steps,\n"
     "                \"pose_gain\": self.s.pose_gain,   # patched (Eluvo)\n"),
    ("avatar_service/worker.py",
     "r = DittoRenderer(cfg[\"ditto_dir\"], cfg[\"ditto_models\"], engines, cfg[\"sampling_steps\"])\n",
     "r = DittoRenderer(cfg[\"ditto_dir\"], cfg[\"ditto_models\"], engines, cfg[\"sampling_steps\"],\n"
     "                      pose_gain=cfg.get(\"pose_gain\", 1.0))   # patched (Eluvo)\n"),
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
