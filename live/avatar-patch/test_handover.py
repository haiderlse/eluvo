"""Tests for patch_handover.py (copied into avatar-service/tests by live/build-avatar.sh).

The head moves continuously at every hand-over: idle <-> speech, idle <-> gesture, and the thinking look <-> idle or
speech. Every idle and gesture frame's head pose (as rendered) is kept with the idle cache; the director parks on a
known frame while speech is being prepared; the speech stream starts from that frame's pose (and expression) and eases
back to the idle frame the director resumes from. Also: a trailing-silence trim that never touches the voice.
"""
import random
import sys
import types

import numpy as np
import pytest

from avatar_service import gestures as G
from avatar_service.gestures import Director, IdleAssets
from avatar_service.session import Timeline, Utterance
from avatar_service.audio import SAMPLES_PER_FRAME


def img(v):
    return np.full((4, 4, 3), v % 256, np.uint8)


def val(f):
    return int(f[0, 0, 0])


def _assets(n=120, anchors=(5,), names=("nod", "tilt", "think"), blink=None, poses=None):
    """Idle frame i has value i and pose (0.01*i, 0, 0, 0, 0, 0); clip frame j of anchor index ai has value
    100 + 50*ai + j (mod 256) and the idle pose plus 10 in pitch. Controls are the real clip controls."""
    from avatar_service.gestures import clip_controls
    frames = [img(i) for i in range(n)]
    ctrls = {c: clip_controls(c) for c in names}
    clips = {c: [[img(100 + 50 * ai + j) for j in range(len(ctrls[c]))] for ai in range(len(anchors))] for c in names}
    cost = np.full((len(anchors), n), 50.0, np.float32)
    for ai, a in enumerate(anchors):
        cost[ai, a] = 0.0
    a = IdleAssets(frames, clips, list(anchors), cost)
    if poses is None:
        poses = np.zeros((n, 6), np.float32)
        poses[:, 0] = 0.01 * np.arange(n)
    a.poses = poses
    a.blink = np.zeros(n, bool) if blink is None else blink
    a.clip_poses = {c: [np.array([poses[an + j] + [10, 0, 0, 0, 0, 0] for j in range(len(ctrls[c]))], np.float32)
                        for an in anchors] for c in names}
    G.attach_controls(a, ctrls)
    return a


def run(d, t0, n):
    return [val(d.frame(t)) for t in range(t0, t0 + n)]


# ---------------------------------------------------------------- the clip and its controls
def test_think_clip_is_a_gentle_look_up_and_aside_that_starts_and_ends_at_rest():
    c = G.clip_controls("think")
    assert "think" in G.CLIP_NAMES and 40 <= len(c) <= 60
    lo, hi = G.hold_range(c)
    assert lo <= 12 and hi - lo >= 24                     # a plateau to hold while thinking
    peak = c[(lo + hi) // 2]
    e = peak["add_exp"].reshape(21, 3)
    assert e[11, 1] < 0 and e[15, 1] < 0                    # pupils up (the editor's pupil_y > 0)
    assert e[11, 0] != 0 and e[15, 0] != 0                  # and aside
    assert e[1, 1] > 0 and e[2, 1] < 0                      # a slight brow raise
    assert abs(peak["add_roll"]) <= 4 and abs(peak["add_yaw"]) <= 5 and abs(peak["add_pitch"]) <= 3   # small head move
    for k, v in c[0].items():
        assert np.allclose(v, 0)


def test_hold_range_only_for_clips_with_a_plateau():
    assert G.hold_range(G.clip_controls("nod")) is None     # a dip: nothing to hold
    lo, hi = G.hold_range(G.clip_controls("tilt"))
    assert 0 < lo < hi < 34


# ---------------------------------------------------------------- parking on the idle loop
def test_park_on_the_idle_loop_returns_its_pose_and_waits_close_to_it():
    d = Director(_assets(), busy=lambda: True)
    run(d, 0, 10)                                           # shown idle frames 0..9; next is 10
    t = d.park()
    assert t["exit_idx"] == 10
    assert np.allclose(t["exit"], d.a.poses[10]) and t["entry"][1] is None
    shown = run(d, 10, 40)                                  # until speech starts, a small window around frame 10
    assert shown[0] == 10 and min(shown) >= 10 and max(shown) <= 10 + G.Director.PARK_W
    assert len(set(shown)) > 1                              # not frozen
    win = [d.a.poses[i] for i in set(shown)]
    assert all(abs(p[0] - t["entry"][0][0]) <= G.Director.PARK_THR for p in win)
    assert d.park() is t                                    # a second piece of the reply: the same targets


def test_park_skips_a_blink():
    blink = np.zeros(120, bool)
    blink[10:14] = True
    d = Director(_assets(blink=blink), busy=lambda: True)
    run(d, 0, 10)
    t = d.park()
    assert t["exit_idx"] == 14
    shown = run(d, 10, 20)
    assert shown[:4] == [10, 11, 12, 13] and all(14 <= v <= 14 + G.Director.PARK_W for v in shown[4:])


def test_after_speech_the_idle_loop_resumes_exactly_at_the_parked_frame():
    busy = [True]
    d = Director(_assets(), busy=lambda: busy[0])
    run(d, 0, 10)
    t = d.park()
    run(d, 10, 7)
    busy[0] = False                                         # speech played ticks 17..49 (no idle frames asked)
    assert run(d, 50, 3) == [t["exit_idx"], t["exit_idx"] + 1, t["exit_idx"] + 2]
    assert d.parked is None


def test_between_two_pieces_the_idle_loop_waits_at_the_pose_the_first_eased_to():
    busy = [True]
    d = Director(_assets(), busy=lambda: busy[0])
    run(d, 0, 10)
    t = d.park()
    run(d, 10, 7)
    shown = run(d, 50, 10)                                  # piece 1 is over, piece 2 is still coming (busy)
    assert shown[0] == t["exit_idx"] and all(t["exit_idx"] <= v <= t["exit_idx"] + G.Director.PARK_W for v in shown)
    t2 = d.park()                                           # piece 2 in a new stream: starts from there
    assert np.allclose(t2["entry"][0], t2["exit"]) and t2["exit_idx"] == t["exit_idx"]


def test_unpark_after_a_stop_lets_the_idle_loop_go_on():
    d = Director(_assets(), busy=lambda: True)
    run(d, 0, 10)
    d.park()
    run(d, 10, 3)
    d.unpark()
    d.busy = lambda: False
    shown = run(d, 13, 15)
    assert shown == sorted(shown) and shown[-1] > 10 + G.Director.PARK_W   # plays on


def test_no_poses_no_parking():
    a = _assets()
    a.poses = None
    d = Director(a, busy=lambda: True)
    run(d, 0, 5)
    assert d.park() is None


# ---------------------------------------------------------------- the thinking look
def _thinking(d, at=0):
    r = d.set_state("silent_thinking")
    assert r["clip"] == "think"
    return r


def test_thinking_shows_the_think_clip_after_a_short_delay_and_holds_it():
    events = []
    d = Director(_assets(anchors=(0,)), on_event=events.append)
    _thinking(d)
    shown = run(d, 0, 120)
    starts = [e for e in events if e.get("clip") == "think"]
    first = starts[0]["start_ms"] // 40
    assert first >= G.Director.THINK_DELAY                    # not before ~300 ms: a quick reply shows no flicker
    assert shown[first + G.Director.XFADE] == 100 + G.Director.XFADE     # the clip, from its first frame
    lo, hi = d.a.holds["think"]
    held = shown[first + hi + 5:]
    assert held and all(100 + lo <= v <= 100 + hi for v in held)   # held on its plateau, not ended


def test_thinking_that_ends_quickly_shows_nothing():
    d = Director(_assets(anchors=(0,)), busy=lambda: False)
    _thinking(d)
    run(d, 0, 3)
    d.set_state("listening")
    assert all(v < 100 for v in run(d, 3, 40))


def test_speech_during_the_think_hold_parks_in_it_and_starts_from_its_pose_and_look():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0])
    _thinking(d)
    run(d, 0, 40)                                            # well into the plateau
    busy[0] = True
    j = d.clip["j"]
    t = d.park()
    lo, hi = d.a.holds["think"]
    f = t["exit_idx"]                                        # the idle frame under the parked think frame
    assert lo <= f <= hi
    assert t["entry"][1] is not None and np.abs(t["entry"][1]).max() > 0     # the look (eyes, brow) carries over
    assert t["entry"][0][0] == pytest.approx(d.a.poses[f][0] + 10, abs=G.Director.PARK_THR)
    assert np.allclose(t["exit"], d.a.poses[f])              # speech ends on the plain idle frame
    shown = run(d, 40, 30)
    assert all(100 + f <= v <= 100 + f + G.Director.PARK_W for v in shown)   # waits inside the think hold
    busy[0] = False
    assert run(d, 100, 2) == [f, f + 1]                      # after speech: the idle loop, from that frame


def test_speech_before_the_think_clip_started_cancels_it():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0])
    _thinking(d)
    run(d, 0, 3)
    busy[0] = True
    t = d.park()
    assert t["entry"][1] is None and all(v < 100 for v in run(d, 3, 30))
    assert d.pending is None


def test_a_stop_while_thinking_eases_out_of_the_look():
    d = Director(_assets(anchors=(0,)))
    _thinking(d)
    run(d, 0, 40)
    d.set_state("listening")                                 # e.g. the turn failed
    shown = run(d, 40, 80)
    n = len(d.a.clips["think"][0])
    assert (100 + n - 1) % 256 in shown                      # plays its ramp out to the end
    end = shown.index((100 + n - 1) % 256)
    assert shown[end + 1] == n                               # then the idle frame it ends on (anchor 0 + n)


def test_the_look_is_released_after_a_long_think():
    d = Director(_assets(anchors=(0,)))
    _thinking(d)
    shown = run(d, 0, G.Director.THINK_MAX + 200)
    assert shown[-1] < 100                                   # back to the idle loop


def test_after_a_think_and_a_reply_the_mode_goes_back_to_what_it_was():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0], rng=random.Random(1))
    d.set_state("listening")
    _thinking(d)
    run(d, 0, 40)
    busy[0] = True
    d.park()
    run(d, 40, 5)
    busy[0] = False
    run(d, 90, 2)
    assert d.mode == "listening"


def test_a_pending_gesture_turns_the_idle_loop_round_to_reach_its_splice_frame_sooner():
    d = Director(_assets(anchors=(0,)))
    run(d, 0, 20)                                            # at idle frame 20, moving away from anchor 0
    d.set_state("backchannel")
    shown = run(d, 20, 30)
    assert shown[:3] == [20, 19, 18]                         # turned round


# ---------------------------------------------------------------- the stream: entry and exit poses
class _SDK:
    def __init__(self):
        self.setup_kw = None

    def setup(self, src, out, **kw):
        self.setup_kw = kw
        self.ctrl_info = {}

        class W:
            cb = None

        class P:
            disable = False

        self.writer, self.writer_pbar = W(), P()

    def setup_Nd(self, N_d=-1, **kw):
        pass

    def run_chunk(self, chunk, chunksize):
        pass

    def close(self):
        pass


def _renderer(sdk):
    import threading
    from avatar_service.ditto_engine import DittoRenderer
    r = DittoRenderer.__new__(DittoRenderer)
    r.sdk, r.lock, r.steps, r.pose_gain = sdk, threading.Lock(), 10, 1.5
    return r


class _Avatar:
    image, emo = "/nowhere.png", 4


def _targets(entry_exp=None):
    entry = np.array([1, 2, 3, 0.01, 0.02, 0.03], np.float32)
    exit_ = np.array([4, 5, 6, 0.04, 0.05, 0.06], np.float32)
    return {"entry": (entry, entry_exp), "exit": exit_, "exit_idx": 7}


def test_a_new_stream_starts_at_the_parked_pose_and_eases_into_speech():
    from avatar_service.ditto_engine import FADE_IN_FRAMES, FADE_POSE_KEYS, TurnFeed
    sdk = _SDK()
    feed = TurnFeed()
    exp = np.full((1, 63), 0.001, np.float32)
    feed.motion = _targets(exp)
    a = np.zeros(40 * 640, np.float32)
    a[640:] = 0.3 * np.sin(np.arange(39 * 640) / 5.0)       # 1 frame of lead silence: nothing trimmed
    feed.put(("a", a))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    ci = sdk.ctrl_info
    first = ci[0]
    assert first["fade_alpha"] == 0 and tuple(first["fade_out_keys"]) == FADE_POSE_KEYS
    dst = first["fade_dst"]
    assert dst["pitch"].dtype == np.float32 and dst["t"].shape == (1, 3)
    assert float(dst["pitch"][0]) == 1 and float(dst["yaw"][0]) == 2 and float(dst["roll"][0]) == 3
    assert np.allclose(first["add_exp"], exp)
    al = [ci[g]["fade_alpha"] for g in range(FADE_IN_FRAMES)]
    assert all(x < y for x, y in zip(al, al[1:])) and al[-1] > 0.95
    assert np.allclose(ci[5]["add_exp"], exp * (1 - ci[5]["fade_alpha"]))
    assert "mouth_alpha" not in first or first["mouth_alpha"] == 1.0    # the lips start at rest anyway
    # the closing pause eases to the exit pose
    end = max(g for g in ci if ci[g].get("fade_alpha") == 0.0 and "fade_dst" in ci[g])
    assert float(ci[end]["fade_dst"]["pitch"][0]) == 4 and float(ci[end]["fade_dst"]["roll"][0]) == 6


def test_a_stream_without_targets_is_unchanged():
    from avatar_service.ditto_engine import TurnFeed
    sdk = _SDK()
    feed = TurnFeed()
    feed.put(("a", np.zeros(10 * 640, np.float32)))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    assert not any(g in sdk.ctrl_info for g in range(10))
    assert not any("fade_dst" in c for c in sdk.ctrl_info.values())


# ---------------------------------------------------------------- the motion stitch: degrees, targets, recording
def _fake_ditto_module():
    """A module shaped like Ditto's motion_stitch: a module-level ctrl_motion called by MotionStitch.__call__."""
    m = types.ModuleType("fake_motion_stitch")
    src = '''
import numpy as np
def ctrl_motion(x_d_info, **kw):
    for kk in ("delta_pitch", "delta_yaw", "delta_roll"):
        if kk in kw:
            x_d_info[kk[6:]] = np.asarray(x_d_info[kk[6:]], np.float32).reshape(-1)[:1] + kw[kk]
    return x_d_info
class MotionStitch:
    overall_ctrl_info = {"delta_pitch": 2}
    d0 = None
    idx = 0
    fade_dst = None
    def __call__(self, x_s_info, x_d_info, **kw):
        x = dict(x_d_info)
        kw = {**{k: v for k, v in self.overall_ctrl_info.items() if k not in kw}, **kw}
        x = ctrl_motion(x, **kw)
        self.idx += 1
        self.last_kw = kw
        return x, self.fade_dst
'''
    exec(src, m.__dict__)
    sys.modules[m.__name__] = m
    m.MotionStitch.__module__ = m.__name__
    return m


def test_the_motion_stitch_always_works_in_degrees_and_records_the_rendered_pose():
    from avatar_service.ditto_engine import patch_motion_stitch
    m = _fake_ditto_module()
    ms = m.MotionStitch()
    patch_motion_stitch(ms)
    x = {"pitch": np.array([1.0], np.float32), "yaw": np.array([0.5], np.float32), "roll": np.array([0.0], np.float32),
         "t": np.array([[0.1, 0.2, 0.3]], np.float32), "exp": np.zeros((1, 63), np.float32)}
    ms.pose_recorder = []
    ms({}, x)
    assert ms.last_kw["delta_pitch"] == 2 and ms.last_kw["delta_yaw"] == 0 and ms.last_kw["delta_roll"] == 0
    (p,) = ms.pose_recorder
    assert p.shape == (6,) and p[0] == pytest.approx(3.0) and p[1] == pytest.approx(0.5)
    assert p[3:] == pytest.approx([0.1, 0.2, 0.3])
    dst = {"pitch": np.array([9.0], np.float32)}
    _, used = ms({}, x, fade_dst=dst)
    assert used is dst and "fade_dst" not in ms.last_kw     # set on the stitcher, not passed on to Ditto


# ---------------------------------------------------------------- the service: targets go with the stream
def test_speak_parks_the_director_and_hands_its_targets_to_a_new_stream():
    from test_smooth_motion import _Pool, _Sess, _service
    svc = _service(None)
    svc.pool = _Pool()
    sess = _Sess(Timeline())
    sess.director = Director(_assets(), busy=lambda: sess.timeline.busy)
    run(sess.director, 0, 10)
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert sess.feed.motion["exit_idx"] == 10
    svc.stop(sess)
    assert sess.director.parked is None


def test_a_new_turn_during_the_closing_pause_starts_from_the_pose_the_pause_eases_to():
    from test_smooth_motion import _Pool, _Sess, _service
    svc = _service(None)
    svc.pool = _Pool()
    sess = _Sess(Timeline())
    d = sess.director = Director(_assets(anchors=(0,)), busy=lambda: sess.timeline.busy)
    d.set_state("silent_thinking")
    run(d, 0, 40)
    u = svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert sess.feed.motion["entry"][1] is not None          # from the thinking look
    u.started, u.ended = True, True                          # it played; its closing pause is showing
    sess.timeline._src = "speech"
    sess.feed = None
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "y", 1, None)
    m = sess.feed.motion
    assert m["entry"][1] is None and np.allclose(m["entry"][0], m["exit"])


# ---------------------------------------------------------------- the idle cache keeps the poses
def test_idle_cache_stores_and_loads_the_poses(tmp_path):
    from avatar_service.service import IdleLoops
    from avatar_service.gestures import clip_controls

    class Av:
        id, emo = "x", 4
        image = str(tmp_path / "x.png")

    import cv2
    cv2.imwrite(Av.image, np.zeros((4, 4, 3), np.uint8))
    ctrls = {"nod": clip_controls("nod"), "think": clip_controls("think")}
    loops = IdleLoops(str(tmp_path), 2, True, ctrls, 1)
    a = _assets(n=80, anchors=(0,), names=("nod", "think"))
    loops.store(Av, a)
    assert IdleLoops.VERSION >= 3
    fresh = IdleLoops(str(tmp_path), 2, True, ctrls, 1)
    assert fresh.load_cached(Av)
    b = fresh.assets["x"]
    assert np.allclose(b.poses, a.poses) and b.blink.shape == (80,)
    assert np.allclose(b.clip_poses["think"][0], a.clip_poses["think"][0])
    assert b.holds["think"] == G.hold_range(ctrls["think"]) and b.clip_exp["think"].shape == (len(ctrls["think"]), 63)


# ---------------------------------------------------------------- word endings
def test_trailing_trim_keeps_soft_endings_and_160_ms_after_the_voice():
    from avatar_service.session import trim_trailing_silence
    sr = 24000
    voice = 0.3 * np.sin(np.arange(sr) / 3.0).astype(np.float32)                 # 1 s of voice (-13 dBFS)
    soft = 0.003 * np.sin(np.arange(sr // 10) / 2.0).astype(np.float32)            # 100 ms soft ending (-53 dBFS)
    x = np.concatenate([voice, soft, np.zeros(sr // 2, np.float32)])
    y = trim_trailing_silence(x, sr)
    assert len(y) >= len(voice) + len(soft)                                         # the soft ending is never cut
    assert len(y) >= len(voice) + 0.15 * sr                                         # >= 150 ms after the voice
    assert len(y) <= len(voice) + len(soft) + 0.2 * sr                              # the true silence goes
    assert abs(float(y[-1])) < 1e-4                                                  # ends at zero: no click


def test_trailing_trim_leaves_audio_without_trailing_silence_alone():
    from avatar_service.session import trim_trailing_silence
    sr = 24000
    x = 0.3 * np.sin(np.arange(sr) / 3.0).astype(np.float32)
    assert len(trim_trailing_silence(x, sr)) == len(x)
