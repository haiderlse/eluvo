#!/usr/bin/env python3
"""Measure how much Ali's head and face move under different Ditto settings (one factor at a time).

Runs in a SEPARATE, temporary container from the avatar image, next to the live service (which it never calls or
changes). It loads its own Ditto renderer the way the service does (`ensure_engines` + `DittoRenderer`, the cached
engines read-only), renders one fixed sentence per variant and writes, under --out:

  <variant>/f25.png f50.png f75.png   frames at 25 / 50 / 75 % of the utterance
  <variant>/motion.npz                raw per-frame motion (Ditto's audio->motion output) and the effective one
  <variant>/clip.mp4                  3.6 s face crop (unlocked masks and pose gain 2.0 only)
  sheet-*.png, plot-pose.png          labelled contact sheets and a head-pose plot
  results.json, results.md            the numbers

The audio is synthesised once per voice by the running Kokoro and kept in memory only (never written to disk).
See live/README.md "Measuring motion" for the docker command.
"""
from __future__ import annotations

import argparse
import contextlib
import copy
import io
import json
import math
import os
import random
import sys
import time
import urllib.request

import cv2
import numpy as np

sys.path.insert(0, "/app")
from avatar_service.audio import DITTO_SR, decode_wav, resample  # noqa: E402
from avatar_service.ditto_engine import CHUNK, LIP_KP, DittoRenderer, motion_poses  # noqa: E402
from avatar_service.engines import ensure_engines  # noqa: E402

TEXT = ("Yeah, that sounds like a lot to carry this week. I reckon most people would feel stuck in that spot. "
        "So what's one small thing you could try before Friday?")
EYE_KP = (11, 13, 15, 16, 18)
UPPER_KP = tuple(k for k in range(21) if k not in LIP_KP)          # brows, cheeks, eyes (everything but the lips)
BROW_CHEEK_KP = tuple(k for k in UPPER_KP if k not in EYE_KP)
FACE_CROP = (380, 20, 900, 620)     # x0, y0, x1, y1 on the 1280x720 portrait: head and beard
CLIP_FRAMES = 90                    # 3.6 s at 25 fps
BASE = {"emo": 4, "steps": 10, "gain": None, "voice": "bm_daniel", "masks": "current", "seed": 0}


def variants() -> dict[str, dict]:
    v = {f"emo{e}": {"emo": e} for e in range(8)}                 # emo4 is the baseline
    v["emo-default-track"] = {"emo": "default"}
    v.update({f"gain{g}": {"gain": g} for g in (1.0, 1.5, 2.0)})
    v.update({f"steps{s}": {"steps": s} for s in (5, 20)})
    v.update({f"voice-{n}": {"voice": n} for n in ("bm_george", "am_michael")})
    v.update({f"unlocked-emo{e}": {"emo": e, "masks": "unlocked"} for e in (4, 3, 5, 6)})
    v.update({f"seed{s}": {"seed": s} for s in (1, 2)})           # baseline again with other noise: the noise floor
    return {k: {**BASE, **x} for k, x in v.items()}


CLIP_VARIANTS = {"unlocked-emo4", "unlocked-emo3", "unlocked-emo5", "unlocked-emo6", "gain2.0", "emo4"}


def synth(url: str, voice: str, max_s: float) -> np.ndarray:
    body = json.dumps({"model": "kokoro", "input": TEXT, "voice": voice, "response_format": "wav"}).encode()
    req = urllib.request.Request(f"{url}/v1/audio/speech", body, {"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        x, sr = decode_wav(r.read())
    a16 = resample(x, sr, DITTO_SR)
    return a16[: int(max_s * DITTO_SR)]


def unlocked_masks() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The model drives every expression keypoint except the eyes; the eyes keep the scripted blink plan."""
    eye = np.zeros((21, 3), np.float32)
    eye[list(EYE_KP)] = 1
    eye = eye.reshape(1, -1)
    return 1 - eye, eye.copy(), eye.copy()     # fix_exp_a1 (driven), fix_exp_a2 (source), fix_exp_a3 (blink delta)


class EffectiveRecorder:
    """Wraps motion_stitch.ctrl_motion, which runs after the s/d mix, the masks and the pose gain: what is rendered."""

    def __init__(self, msmod):
        self.frames: list[dict] | None = None
        orig = msmod.ctrl_motion

        def wrapped(x_d_info, **kw):
            out = orig(x_d_info, **kw)
            if self.frames is not None:
                self.frames.append(copy.deepcopy({k: out[k] for k in ("pitch", "yaw", "roll", "t", "exp")}))
            return out

        msmod.ctrl_motion = wrapped


def render_variant(r: DittoRenderer, image: str, a16: np.ndarray, var: dict, keep: set[int],
                   clip: range | None) -> dict:
    """The service's `_render` (same chunking, online mode), with this variant's setup kwargs and masks."""
    sdk, ms = r.sdk, r.sdk.motion_stitch
    kw = dict(online_mode=True, sampling_timesteps=var["steps"])
    if var["emo"] != "default":
        kw["emo"] = var["emo"]
    if var["gain"] is not None:
        g = var["gain"]
        kw["use_d_keys"] = {"exp": 1, "pitch": g, "yaw": g, "roll": g, "t": g}
    random.seed(var["seed"])            # blink plan
    np.random.seed(var["seed"])         # diffusion noise
    frames, clip_frames, n = {}, [], [0]

    def emit(img):
        i = n[0]
        n[0] += 1
        if i in keep:
            frames[i] = np.ascontiguousarray(img)
        if clip is not None and i in clip:
            x0, y0, x1, y1 = FACE_CROP
            clip_frames.append(cv2.resize(img[y0:y1, x0:x1], ((x1 - x0) * 3 // 4, (y1 - y0) * 3 // 4)))

    with contextlib.redirect_stdout(io.StringIO()):
        sdk.setup(image, "/tmp/avatar-unused.mp4", **kw)
    sdk.writer_pbar.disable = True
    sdk.writer.cb = emit
    if var["masks"] == "unlocked":
        ms.fix_exp_a1, ms.fix_exp_a2, ms.fix_exp_a3 = unlocked_masks()
    sdk.setup_Nd(N_d=math.ceil(len(a16) / DITTO_SR * 25))
    a = np.concatenate([np.zeros(CHUNK[0] * 640, np.float32), a16.astype(np.float32)])
    split = int(sum(CHUNK) * 0.04 * DITTO_SR) + 80
    t0 = time.time()
    try:
        for i in range(0, len(a), CHUNK[1] * 640):
            ch = a[i:i + split]
            if len(ch) < split:
                ch = np.pad(ch, (0, split - len(ch)))
            sdk.run_chunk(ch, CHUNK)
    finally:
        sdk.close()
    return {"frames": frames, "clip": clip_frames, "n": n[0], "seconds": time.time() - t0}


def _deg(x) -> float:
    x = np.asarray(x, np.float64).reshape(-1)
    if x.size != 66:
        return float(x[0])
    e = np.exp(x - x.max())
    return float((e / e.sum() * np.arange(66)).sum() * 3 - 97.5)


def activity(exp: np.ndarray, kps) -> float:
    """Mean absolute frame-to-frame change of the given keypoints' expression offsets (x 1000)."""
    e = exp.reshape(len(exp), 21, 3)[:, list(kps)]
    return float(np.abs(np.diff(e, axis=0)).mean() * 1000) if len(e) > 1 else 0.0


def metrics(raw: list, eff: list[dict], n_frames: int, seconds: float) -> tuple:
    """(numbers, effective pose (N, 3), effective exp (N, 63), raw exp (N, 63))."""
    pose = np.array([[_deg(d["pitch"]), _deg(d["yaw"]), _deg(d["roll"])] for d in eff])
    exp = np.concatenate([d["exp"].reshape(1, 63) for d in eff])
    raw_exp = np.concatenate([d["exp"].reshape(1, 63) for d, _ in raw])
    out = {"frames": n_frames, "fps": round(n_frames / seconds, 1)}
    for i, k in enumerate(("pitch", "yaw", "roll")):
        out[f"{k}_sd"] = round(float(pose[:, i].std()), 3)
        out[f"{k}_range"] = round(float(np.ptp(pose[:, i])), 3)
    out["jitter"] = round(float(np.abs(np.diff(pose, 2, axis=0)).mean()), 4)   # deg/frame^2, mean of 3 axes
    out["upper_face"] = round(activity(exp, UPPER_KP), 4)
    out["brow_cheek"] = round(activity(exp, BROW_CHEEK_KP), 4)
    out["eyes"] = round(activity(exp, EYE_KP), 4)
    out["lips"] = round(activity(exp, LIP_KP), 4)
    out["model_upper_face"] = round(activity(raw_exp, UPPER_KP), 4)   # what the model predicts, masked or not
    return out, pose, exp, raw_exp


def label(img: np.ndarray, text: str) -> np.ndarray:
    out = img.copy()
    cv2.rectangle(out, (0, 0), (out.shape[1], 30), (0, 0, 0), -1)
    cv2.putText(out, text, (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
    return out


def sheet(out_dir: str, name: str, cols: list[str], titles: list[str] | None = None) -> str | None:
    """Columns = variants, rows = the 25 / 50 / 75 % frames, face crop, BGR PNG."""
    x0, y0, x1, y1 = FACE_CROP
    rows = []
    for tag in ("f25", "f50", "f75"):
        tiles = []
        for c, title in zip(cols, titles or cols):
            p = os.path.join(out_dir, c, f"{tag}.png")
            if not os.path.isfile(p):
                return None
            img = cv2.imread(p)[y0:y1, x0:x1]
            tiles.append(label(cv2.resize(img, ((x1 - x0) * 3 // 4, (y1 - y0) * 3 // 4)), f"{title}  {tag[1:]}%"))
        rows.append(np.hstack(tiles))
    path = os.path.join(out_dir, name)
    cv2.imwrite(path, np.vstack(rows))
    return path


def plot_pose(out_dir: str, poses: dict[str, np.ndarray], names: list[str]) -> str:
    """Pitch / yaw / roll over time for a few variants (one panel per axis)."""
    colors = [(60, 60, 60), (40, 120, 230), (30, 30, 200), (60, 170, 60), (180, 90, 200), (200, 160, 40)]
    w, h, pad = 1000, 220, 40
    img = np.full((3 * h + 40, w, 3), 255, np.uint8)
    names = [n for n in names if n in poses]
    for ax, axis in enumerate(("pitch", "yaw", "roll")):
        top = ax * h + 40
        vals = np.concatenate([poses[n][:, ax] for n in names])
        lo, hi = float(vals.min()) - 0.2, float(vals.max()) + 0.2
        cv2.putText(img, f"{axis} (deg) {lo:.1f}..{hi:.1f}", (pad, top + 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5,
                    (0, 0, 0), 1, cv2.LINE_AA)
        cv2.rectangle(img, (pad, top + 22), (w - 10, top + h - 10), (200, 200, 200), 1)
        for n, col in zip(names, colors):
            y = poses[n][:, ax]
            xs = pad + np.arange(len(y)) * (w - 10 - pad) / max(1, len(y) - 1)
            ys = top + h - 10 - (y - lo) / (hi - lo) * (h - 32)
            cv2.polylines(img, [np.stack([xs, ys], 1).astype(np.int32)], False, col, 1, cv2.LINE_AA)
    for i, (n, col) in enumerate(zip(names, colors)):
        cv2.putText(img, n, (pad + i * 160, 26), cv2.FONT_HERSHEY_SIMPLEX, 0.5, col, 1, cv2.LINE_AA)
    path = os.path.join(out_dir, "plot-pose.png")
    cv2.imwrite(path, img)
    return path


COLS = ("frames", "fps", "pitch_sd", "yaw_sd", "roll_sd", "pitch_range", "yaw_range", "roll_range", "jitter",
        "upper_face", "brow_cheek", "eyes", "lips", "model_upper_face")


def write_results(out_dir: str, results: dict, meta: dict) -> None:
    with open(os.path.join(out_dir, "results.json"), "w") as f:
        json.dump({"meta": meta, "variants": results}, f, indent=1)
    lines = ["# Motion measurement", "", "Settings: " + json.dumps(meta), "",
             "| variant | " + " | ".join(COLS) + " |", "|---" * (len(COLS) + 1) + "|"]
    for k, m in results.items():
        lines.append(f"| {k} | " + " | ".join(str(m.get(c, "")) for c in COLS) + " |")
    lines += ["", "pose in degrees (sd, range = max - min); jitter = mean |2nd difference| of pitch/yaw/roll "
              "(deg/frame^2); activity columns = mean |frame-to-frame change| of expression offsets x 1000 "
              "(upper_face: every non-lip keypoint incl. eyes; brow_cheek: non-lip, non-eye; model_upper_face: "
              "the motion model's raw prediction before Ditto's masks)."]
    with open(os.path.join(out_dir, "results.md"), "w") as f:
        f.write("\n".join(lines) + "\n")


def run(a) -> None:
    os.makedirs(a.out, exist_ok=True)
    allv = variants()
    todo = {k: v for k, v in allv.items() if not a.only or k in a.only.split(",")}
    engines = ensure_engines("/models/ditto", a.data)
    r = DittoRenderer("/opt/ditto", "/models/ditto", engines, 10)
    import core.atomic_components.motion_stitch as msmod   # Ditto's module (on sys.path after DittoRenderer)
    eff = EffectiveRecorder(msmod)
    audio = {v: synth(a.kokoro, v, a.max_seconds) for v in sorted({x["voice"] for x in todo.values()})}
    meta = {"portrait": a.portrait, "audio_s": {v: round(len(x) / DITTO_SR, 2) for v, x in audio.items()},
            "base": BASE, "eye_kp": EYE_KP, "lip_kp": LIP_KP}
    render_variant(r, a.portrait, np.zeros(DITTO_SR, np.float32), BASE, set(), None)   # warm-up (TRT contexts)
    results, poses = {}, {}
    for name, var in todo.items():
        a16 = audio[var["voice"]]
        n = math.ceil(len(a16) / 640)
        keep = {round(n * q) for q in (0.25, 0.5, 0.75)}
        clip = range(int(n * 0.3), int(n * 0.3) + CLIP_FRAMES) if name in CLIP_VARIANTS else None
        r.sdk.motion_stitch.recorder, eff.frames = [], []
        out = render_variant(r, a.portrait, a16, var, keep, clip)
        raw, effective = r.sdk.motion_stitch.recorder, eff.frames
        r.sdk.motion_stitch.recorder, eff.frames = None, None
        m, pose, exp, raw_exp = metrics(raw, effective, out["n"], out["seconds"])
        d = os.path.join(a.out, name)
        os.makedirs(d, exist_ok=True)
        for i, q in zip(sorted(keep), ("f25", "f50", "f75")):
            if i in out["frames"]:
                cv2.imwrite(os.path.join(d, f"{q}.png"), cv2.cvtColor(out["frames"][i], cv2.COLOR_RGB2BGR))
        np.savez_compressed(os.path.join(d, "motion.npz"), raw_pose=motion_poses(raw), raw_exp=raw_exp,
                            pose=pose, exp=exp)
        if out["clip"]:
            import imageio
            imageio.mimwrite(os.path.join(d, "clip.mp4"), [c for c in out["clip"]], fps=25, quality=7,
                             macro_block_size=1)
        results[name], poses[name] = {**var, **m}, pose
        print(f"{name}: " + " ".join(f"{k}={m[k]}" for k in COLS), flush=True)
        write_results(a.out, results, meta)
    sheet(a.out, "sheet-emo-current-masks.png", ["emo3", "emo4", "emo5", "emo6"])
    sheet(a.out, "sheet-emo-unlocked.png", ["unlocked-emo3", "unlocked-emo4", "unlocked-emo5", "unlocked-emo6"])
    sheet(a.out, "sheet-emo-all.png", [f"emo{e}" for e in range(8)] + ["emo-default-track"],
          [f"emo{e}" for e in range(8)] + ["default"])
    sheet(a.out, "sheet-pose-gain.png", ["gain1.0", "gain1.5", "gain2.0"])
    sheet(a.out, "sheet-steps.png", ["steps5", "emo4", "steps20"], ["steps5", "steps10", "steps20"])
    sheet(a.out, "sheet-voice.png", ["emo4", "voice-bm_george", "voice-am_michael"],
          ["bm_daniel", "bm_george", "am_michael"])
    plot_pose(a.out, poses, ["emo4", "gain1.5", "gain2.0", "unlocked-emo4", "emo-default-track", "seed1"])


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--out", default="/out")
    p.add_argument("--data", default="/data", help="the avatar data dir (engines are read from <data>/engines)")
    p.add_argument("--portrait", default="/models/avatars/ali.png")
    p.add_argument("--kokoro", default="http://127.0.0.1:8880")
    p.add_argument("--max-seconds", type=float, default=10.0, help="cut the sentence to this length")
    p.add_argument("--only", default="", help="comma-separated variant names (default: all)")
    p.add_argument("--list", action="store_true", help="print the variants and exit")
    a = p.parse_args()
    if a.list:
        for k, v in variants().items():
            print(k, v)
        return 0
    run(a)
    uid = os.environ.get("HOST_UID")
    if uid:   # files written as root inside the container: hand them back to the host user
        for root, dirs, files in os.walk(a.out):
            for x in [root] + [os.path.join(root, f) for f in files]:
                os.chown(x, int(uid), int(os.environ.get("HOST_GID", uid)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
