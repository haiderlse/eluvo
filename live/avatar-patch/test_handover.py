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
    assert 1 < len(set(shown)) <= G.Director.PARK_W         # not frozen, and at most PARK_W frames of motion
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


def _eases_out(d, t0):
    shown = run(d, t0, 80)
    n = len(d.a.clips["think"][0])
    assert (100 + n - 1) % 256 in shown                      # plays its ramp out to the end
    end = shown.index((100 + n - 1) % 256)
    assert shown[end + 1] == n                               # then the idle frame it ends on (anchor 0 + n)
    assert d.clip is None and d.parked is None and d.think_at is None


def test_another_state_while_thinking_eases_out_of_the_look():
    d = Director(_assets(anchors=(0,)))
    _thinking(d)
    run(d, 0, 40)
    d.set_state("listening")                                 # e.g. the turn failed
    _eases_out(d, 40)


def test_a_stop_while_thinking_eases_out_of_the_look():
    from test_smooth_motion import _Pool, _Sess, _service
    svc = _service(None)
    svc.pool = _Pool()
    sess = _Sess(Timeline())
    d = sess.director = Director(_assets(anchors=(0,)), busy=lambda: sess.timeline.busy)
    _thinking(d)
    run(d, 0, 40)
    svc.stop(sess)                                           # /stop: a barge-in while the reply is worked out
    assert d.mode == "idle"
    _eases_out(d, 40)


def test_a_stop_after_the_reply_parked_in_the_look_eases_out_of_it():
    from test_smooth_motion import _Pool, _Sess, _service
    svc = _service(None)
    svc.pool = _Pool()
    sess = _Sess(Timeline())
    d = sess.director = Director(_assets(anchors=(0,)), busy=lambda: sess.timeline.busy)
    _thinking(d)
    run(d, 0, 40)
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert d.parked["where"] == "clip"
    run(d, 40, 10)
    svc.stop(sess)
    _eases_out(d, 50)


# ---------------------------------------------------------------- the question tilt, then the look
def _starts(events):
    return [(e["clip"], e["start_ms"] // 40) for e in events if e.get("clip") and "start_ms" in e]


def test_a_question_tilt_then_thinking_plays_the_tilt_and_then_the_look():
    events = []
    d = Director(_assets(anchors=(0,)), on_event=events.append)
    assert d.set_state("probe")["clip"] == "tilt"
    assert d.set_state("silent_thinking")["clip"] == "think"   # a few ms later (server/live/session.mjs)
    assert d.pending["clip"] == "tilt"                       # the tilt is not thrown away
    run(d, 0, 200)
    (c1, t1), (c2, t2) = _starts(events)
    assert (c1, c2) == ("tilt", "think")
    assert t2 >= t1 + len(d.a.clips["tilt"][0])              # the whole tilt, then the look
    assert d.clip is not None and d.clip["name"] == "think"  # held
    lo, hi = d.a.holds["think"]
    assert lo <= d.clip["j"] <= hi


def test_a_reply_during_the_question_tilt_starts_from_the_tilt_and_shows_no_look_afterwards():
    events = []
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0], on_event=events.append)
    d.set_state("probe")
    d.set_state("silent_thinking")
    run(d, 0, 20)                                            # the tilt is on its plateau
    busy[0] = True
    t = d.park()
    assert d.parked["where"] == "clip" and d.clip["name"] == "tilt"
    run(d, 20, 5)
    busy[0] = False
    shown = run(d, 60, 60)
    assert shown[0] == t["exit_idx"] and all(v < 100 for v in shown)
    assert [c for c, _ in _starts(events)] == ["tilt"]


def test_thinking_replaces_a_random_listening_gesture_that_has_not_started():
    d = Director(_assets(anchors=(0,)))
    d.pending = {"clip": "nod", "state": None, "at": 0, "wait_from": None}    # as frame() queues one while listening
    _thinking(d)
    assert d.pending["clip"] == "think"


def test_thinking_asked_twice_does_not_put_the_look_off():
    def first_start(again):
        events = []
        d = Director(_assets(anchors=(0,)), on_event=events.append)
        _thinking(d)
        run(d, 0, 5)
        if again:
            _thinking(d)
        run(d, 5, 60)
        return _starts(events)[0][1]
    assert first_start(True) == first_start(False)


def test_thinking_while_a_reply_is_parked_queues_nothing_and_says_so():
    d = Director(_assets(anchors=(0,)), busy=lambda: True)
    run(d, 0, 10)
    d.park()
    r = d.set_state("silent_thinking")
    assert r["status"] != "pending" and r["clip"] is None and d.pending is None


def test_the_think_clip_follows_the_gesture_scale():
    one, two = G.clip_controls("think", 1.0), G.clip_controls("think", 2.0)
    k = len(one) // 2
    assert two[k]["add_yaw"] == pytest.approx(2 * one[k]["add_yaw"]) and one[k]["add_yaw"] != 0
    assert np.allclose(two[k]["add_exp"], 2 * one[k]["add_exp"])


# ---------------------------------------------------------------- a park that speech never follows
def test_a_render_that_fails_after_the_park_does_not_leave_the_idle_loop_parked():
    busy = [True]
    d = Director(_assets(), busy=lambda: busy[0])
    run(d, 0, 10)
    d.park()
    run(d, 10, 20)
    busy[0] = False                                          # the utterance was dropped; no speech frame was shown
    shown = run(d, 30, 30)                                   # no gap in ticks
    assert d.parked is None
    assert shown[-1] > 10 + G.Director.PARK_W and shown == sorted(shown)    # the idle loop goes on from there
    assert abs(shown[1] - shown[0]) <= 1


def test_a_render_that_fails_after_a_park_in_the_thinking_look_releases_the_look():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0])
    d.set_state("listening")
    _thinking(d)
    run(d, 0, 40)
    busy[0] = True
    d.park()
    run(d, 40, 10)
    busy[0] = False
    _eases_out(d, 50)
    assert d.mode == "listening"


def test_listening_while_parked_in_the_look_with_nothing_to_say_releases_it():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0])
    _thinking(d)
    run(d, 0, 40)
    busy[0] = True
    d.park()
    run(d, 40, 10)
    busy[0] = False
    d.set_state("listening")                                 # the server: the turn failed, no speech
    assert d.parked is None and d.clip["loop"] is False
    _eases_out(d, 50)


def test_listening_while_parked_in_the_look_keeps_it_when_the_reply_is_still_coming():
    d = Director(_assets(anchors=(0,)), busy=lambda: True)
    d.busy = lambda: False
    _thinking(d)
    run(d, 0, 40)
    d.busy = lambda: True
    t = d.park()
    d.set_state("listening")
    assert d.parked is not None
    f = t["exit_idx"]
    assert all(100 + f <= v <= 100 + f + G.Director.PARK_W for v in run(d, 40, 20))


def test_an_utterance_finished_with_no_frames_unparks():
    from test_smooth_motion import _Pool, _Sess, _service
    svc = _service(None)
    svc.pool = _Pool()
    sess = _Sess(Timeline())
    d = sess.director = Director(_assets(anchors=(0,)), busy=lambda: sess.timeline.busy)
    _thinking(d)
    run(d, 0, 40)
    u = svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    run(d, 40, 5)
    sess.timeline.finish(u, 0)                               # the render gave nothing
    assert not sess.timeline.busy
    _eases_out(d, 45)


@pytest.mark.parametrize("fail_at", ["setup", "after_next"])
def test_a_render_that_fails_before_any_frame_drops_its_utterances_and_unparks(fail_at):
    """An exception before `on_segment` (in the SDK's setup, or between taking a sentence and placing it): its
    utterances must leave the timeline, or it stays busy (and the director parked) until the next /stop."""
    from test_smooth_motion import _Pool, _Sess, _service

    class R:
        loaded = True

        def stream(self, avatar, feed, on_segment, on_frame, emo=None, linger_s=1.0):
            if fail_at == "after_next":
                key, _ = feed.next(0)
                feed.current = key                           # as DittoRenderer.stream marks it
            raise RuntimeError("render failed")

    svc = _service(R())
    svc.pool = _Pool()
    sess = _Sess(Timeline())
    d = sess.director = Director(_assets(), busy=lambda: sess.timeline.busy)
    run(d, 0, 10)
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert d.parked is not None
    run(d, 10, 5)
    svc._run_turn(*svc.pool.jobs[-1])
    assert not sess.timeline.busy and sess.feed is None
    run(d, 15, 3)
    assert d.parked is None


def test_the_stream_marks_the_sentence_it_took_before_anything_can_fail():
    from avatar_service.ditto_engine import TurnFeed
    sdk = _SDK()
    feed = TurnFeed()
    feed.motion = {"entry": ("not a pose", None), "exit": np.zeros(6, np.float32), "exit_idx": 0}   # _ease_entry raises
    feed.put(("a", 0.3 * np.ones(10 * 640, np.float32)))
    with pytest.raises(Exception):
        _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    assert feed.current == "a"


# ---------------------------------------------------------------- parking in a clip without a plateau, or past it
def test_a_reply_during_a_nod_parks_on_the_nod_frame_showing_not_after_its_end():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0])
    d.set_state("backchannel")
    run(d, 0, 8)                                             # 8 frames into the nod
    assert d.clip["name"] == "nod"
    j = d.clip["j"]
    busy[0] = True
    t = d.park()
    assert d.parked["where"] == "clip" and t["exit_idx"] == j
    assert np.allclose(t["entry"][0], d.a.clip_poses["nod"][0][j], atol=G.Director.PARK_THR)
    assert np.allclose(t["exit"], d.a.poses[j])
    shown = run(d, 8, 30)
    assert all(100 + j <= v <= 100 + j + G.Director.PARK_W for v in shown)   # waits there, not at the nod's end
    busy[0] = False
    assert run(d, 60, 2) == [j, j + 1]


def test_a_reply_while_the_look_eases_out_parks_on_the_frame_showing_with_what_is_left_of_the_look():
    busy = [False]
    d = Director(_assets(anchors=(0,)), busy=lambda: busy[0])
    _thinking(d)
    run(d, 0, 40)
    d.set_state("listening")
    lo, hi = d.a.holds["think"]
    while d.clip is not None and d.clip["j"] <= hi + 3:
        d.frame(d.tick + 1)
    j = d.clip["j"]
    busy[0] = True
    t = d.park()
    assert t["exit_idx"] == j and t["entry"][1] is not None
    full = np.abs(d.a.clip_exp["think"][hi]).max()
    assert 0 < np.abs(t["entry"][1]).max() < full


# ---------------------------------------------------------------- no recorded poses
def test_without_poses_a_reply_ends_the_thinking_look_instead_of_showing_it_afterwards():
    busy = [False]
    events = []
    a = _assets(anchors=(0,))
    a.poses = None
    d = Director(a, busy=lambda: busy[0], on_event=events.append, listen_interval=(1000.0, 1000.0))
    d.set_state("listening")
    _thinking(d)
    run(d, 0, 3)
    busy[0] = True
    assert d.park() is None
    assert d.pending is None and d.think_at is None and d.mode == "listening"
    busy[0] = False
    shown = run(d, 80, 60)
    assert all(v < 100 for v in shown) and not _starts(events)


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


def _play(ci, motion, n):
    """What Ditto's fade makes of the controls: per frame, (pitch shown, weight of the expression offset)."""
    out, dst = [], None
    for g in range(n):
        c = ci.get(g, {})
        dst = c.get("fade_dst", dst)
        a = c.get("fade_alpha")
        pose = motion if a is None else motion * a + float(dst["pitch"][0]) * (1 - a)
        e = c.get("add_exp")
        out.append((pose, 0.0 if e is None else float(np.abs(e).max())))
    return out


def test_a_piece_shorter_than_the_entry_ease_does_not_snap_the_pose_or_the_look():
    from avatar_service.ditto_engine import ENTRY_FRAMES, TurnFeed
    sdk = _SDK()
    feed = TurnFeed()
    exp = np.full((1, 63), 1.0, np.float32)
    feed.motion = _targets(exp)                              # entry pitch 1, exit pitch 4
    a = np.zeros(4 * 640, np.float32)                        # "Yes.": 1 frame of lead silence, 3 of voice
    a[640:] = 0.3 * np.sin(np.arange(3 * 640) / 5.0)
    assert 4 < ENTRY_FRAMES
    feed.put(("a", a))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    ci = sdk.ctrl_info
    # where the closing pause's ease meets the entry ease: both carry on
    a1 = 0.5 - 0.5 * np.cos(np.pi * 4 / ENTRY_FRAMES)        # the entry ease at frame 4
    c = ci[4]
    al = c["fade_alpha"] / a1                                # the pause's own ease there
    assert 0.5 < al < 1
    assert float(c["fade_dst"]["pitch"][0]) == pytest.approx((al * (1 - a1) * 1 + (1 - al) * 4) / (1 - al * a1), abs=1e-4)
    assert c["fade_dst"]["pitch"].dtype == np.float32 and c["fade_dst"]["t"].shape == (1, 3)
    assert np.allclose(c["add_exp"], exp * (1 - a1) * al, atol=1e-5)
    for motion in (0.0, 1.0, 6.0):                           # whatever the model's own motion is
        shown = _play(ci, motion, max(ci) + 1)             # to the end of the flush (nothing is rendered past it)
        steps = [abs(q[0] - p[0]) for p, q in zip(shown, shown[1:])]
        assert max(steps) < 0.3 * (3 + abs(motion - 1)), (motion, steps)    # 3: entry -> exit; an ease, not a jump
        drops = [p[1] - q[1] for p, q in zip(shown, shown[1:])]
        assert max(drops) < 0.3 and shown[0][1] == pytest.approx(1.0) and shown[-1][1] == 0
        assert shown[-1][0] == pytest.approx(4.0, abs=1e-4)  # it ends on the exit pose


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
import copy
import numpy as np
def bin66_to_degree(pred):
    if pred.ndim > 1 and pred.shape[1] == 66:
        e = np.exp(pred - pred.max(1, keepdims=True))
        return np.sum(e / e.sum(1, keepdims=True) * np.arange(66), axis=1) * 3 - 97.5
    return pred
def ctrl_motion(x_d_info, **kw):
    for kk in ("delta_pitch", "delta_yaw", "delta_roll"):
        if kk in kw:
            x_d_info[kk[6:]] = bin66_to_degree(x_d_info[kk[6:]]) + kw[kk]
    return x_d_info
def fade(x_d_info, dst, alpha, keys=None):
    for k in (x_d_info.keys() if keys is None else keys):
        x_d_info[k] = x_d_info[k] * alpha + dst[k] * (1 - alpha)
    return x_d_info
class MotionStitch:
    overall_ctrl_info = {"delta_pitch": 2}
    d0 = None
    idx = 0
    fade_dst = None
    fade_type = "d0"
    def __call__(self, x_s_info, x_d_info, **kw):
        x = dict(x_d_info)
        kw = {**{k: v for k, v in self.overall_ctrl_info.items() if k not in kw}, **kw}
        x = ctrl_motion(x, **kw)
        if self.fade_type == "d0" and self.fade_dst is None:
            self.fade_dst = copy.deepcopy(x)
        if "fade_alpha" in kw:
            x = fade(x, self.fade_dst, kw["fade_alpha"], kw.get("fade_out_keys"))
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


def _bins(deg):
    """Ditto's pose logits (66 bins of 3 degrees) for an angle that is a bin centre."""
    b = np.full((1, 66), -50.0, np.float32)
    b[0, int(round((deg + 97.5) / 3))] = 50.0
    return b


def test_a_fade_target_frame_fades_in_degrees_from_ditto_s_pose_bins():
    from avatar_service.ditto_engine import FADE_POSE_KEYS, patch_motion_stitch, pose_dst
    m = _fake_ditto_module()
    ms = m.MotionStitch()
    patch_motion_stitch(ms)
    ms.overall_ctrl_info = {}

    def x():
        return {"pitch": _bins(4.5), "yaw": _bins(-1.5), "roll": _bins(1.5),
                "t": np.array([[0.1, 0.2, 0.3]], np.float32), "exp": np.zeros((1, 63), np.float32)}
    dst = pose_dst(np.array([10.5, 4.5, -4.5, 0.3, 0.4, 0.5], np.float32))
    ms.pose_recorder = []
    out, _ = ms({}, x(), fade_dst=dst, fade_alpha=0.25, fade_out_keys=FADE_POSE_KEYS)
    assert float(np.ravel(out["pitch"])[0]) == pytest.approx(0.25 * 4.5 + 0.75 * 10.5, abs=1e-3)     # degrees, linear
    assert float(np.ravel(out["yaw"])[0]) == pytest.approx(0.25 * -1.5 + 0.75 * 4.5, abs=1e-3)
    assert float(np.ravel(out["roll"])[0]) == pytest.approx(0.25 * 1.5 + 0.75 * -4.5, abs=1e-3)
    assert np.allclose(out["t"], 0.25 * np.array([[0.1, 0.2, 0.3]]) + 0.75 * np.array([[0.3, 0.4, 0.5]]), atol=1e-5)
    (p,) = ms.pose_recorder                                  # recorded as rendered (Ditto fades in place): degrees
    assert p[:3] == pytest.approx([9.0, 3.0, -3.0], abs=1e-3)
    out, _ = ms({}, x(), fade_alpha=0.0, fade_out_keys=FADE_POSE_KEYS)     # the target stays set: fully on it
    assert float(np.ravel(out["pitch"])[0]) == pytest.approx(10.5, abs=1e-3)
    ms.pose_recorder = None
    out, _ = ms({}, x())                                     # a plain frame is untouched: still Ditto's bins
    assert np.asarray(out["pitch"]).size == 66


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
