"""Tests for the Eluvo smooth-motion patches (copied into avatar-service/tests by live/build-avatar.sh).

patch_flush_pause.py (F1): the silence a stream renders after a sentence is shown as its closing pause.
patch_stream_linger.py (F2): AVATAR_STREAM_LINGER_S keeps one stream for a whole reply.
patch_boundary_fade.py (F3): the head eases back to the start pose over that pause and out again, and the video
cross-fades between the idle loop and speech.
"""
import math
import threading
import time

import numpy as np
import pytest

from avatar_service.audio import SAMPLES_PER_FRAME
from avatar_service.session import Timeline, Utterance

IDLE = np.zeros((2, 2, 3), np.uint8)


@pytest.fixture(autouse=True)
def _short_close_wait(monkeypatch):
    """The stub SDKs below mostly emit no frames: don't wait 30 s for a closing pause that never comes."""
    from avatar_service import ditto_engine
    if hasattr(ditto_engine, "CLOSE_WAIT_S"):
        monkeypatch.setattr(ditto_engine, "CLOSE_WAIT_S", 0.2)


def frame(i):
    return np.full((2, 2, 3), i % 250 + 1, np.uint8)


def utt(frames=10):
    return Utterance(text="hi", audio48=np.ones(frames * SAMPLES_PER_FRAME, np.int16))


def feed(tl, u, n):
    for _ in range(n):
        u.frames.append((u.rendered, frame(u.rendered)))
        u.rendered += 1
        tl.frame_ready(u)


def tail(tl, u, n, base=100):
    """The renderer's closing silence: frames audio_frames .. audio_frames + n - 1."""
    for i in range(u.audio_frames, u.audio_frames + n):
        u.frames.append((i, frame(base + i)))
        tl.extend(u, i + 1)


def play(tl, n, idle=lambda t: IDLE):
    return [tl.next_video(idle) for _ in range(n)]


# ---------------------------------------------------------------- F1: the closing pause
def test_closing_pause_is_shown_and_the_next_sentence_starts_after_it():
    events = []
    tl = Timeline(preroll=1, on_event=events.append)
    a, b = utt(5), utt(4)
    tl.add(a)
    tl.add(b)
    feed(tl, a, 5)
    tl.finish(a, 5)
    tail(tl, a, 3)
    assert a.tail == 3
    feed(tl, b, 1)
    assert b.start_tick == a.end_tick + 3
    # the pause is silence on the audio track: b's audio starts exactly at its start tick
    assert sum(len(x) for x in tl.audio_q) == b.start_tick * SAMPLES_PER_FRAME + len(b.audio48)
    shown = play(tl, a.end_tick + 4)
    assert [int(f[0, 0, 0]) for f in shown[a.end_tick:a.end_tick + 3]] == [int(frame(100 + i)[0, 0, 0]) for i in (5, 6, 7)]
    assert int(shown[b.start_tick][0, 0, 0]) == int(frame(0)[0, 0, 0])
    ends = [e for e in events if e["type"] == "utterance_end"]
    assert ends == [{"type": "utterance_end", "id": a.id, "cancelled": False}]   # once, when the audio ended
    assert a.stats()["tail_ms"] == 120


def test_utterance_end_fires_when_the_audio_ends_not_after_the_pause():
    events = []
    tl = Timeline(preroll=1, on_event=events.append)
    a = utt(4)
    tl.add(a)
    feed(tl, a, 4)
    tl.finish(a, 4)
    tail(tl, a, 5)
    play(tl, a.end_tick)
    assert not [e for e in events if e["type"] == "utterance_end"]
    play(tl, 1)                                     # tick end_tick: the audio is over
    assert events[-1] == {"type": "utterance_end", "id": a.id, "cancelled": False}
    assert tl.busy                                  # the pause is still showing: no gesture clip starts over it
    play(tl, 5)
    assert not tl.busy and sum(e["type"] == "utterance_end" for e in events) == 1


def test_pause_is_not_extended_once_the_next_sentence_is_placed_or_playback_moved_on():
    tl = Timeline(preroll=1)
    a, b = utt(5), utt(4)
    tl.add(a)
    tl.add(b)
    feed(tl, a, 5)
    tl.finish(a, 5)
    feed(tl, b, 1)                                  # b placed right after a
    tail(tl, a, 3)
    assert a.tail == 0 and b.start_tick == a.end_tick
    c = utt(3)
    tl2 = Timeline(preroll=1)
    tl2.add(c)
    feed(tl2, c, 3)
    tl2.finish(c, 3)
    play(tl2, c.end_tick + 2)                       # c is over and gone
    tail(tl2, c, 3)
    assert c.tail == 0


def test_stop_during_the_pause_does_not_end_the_sentence_twice():
    events = []
    tl = Timeline(preroll=1, on_event=events.append)
    a = utt(3)
    tl.add(a)
    feed(tl, a, 3)
    tl.finish(a, 3)
    tail(tl, a, 6)
    play(tl, a.end_tick + 2)
    tl.stop()
    assert sum(e["type"] == "utterance_end" for e in events) == 1 and not tl.busy


class _Loop:
    def call_soon_threadsafe(self, fn, *a):
        fn(*a)


class _Sess:
    def __init__(self, tl):
        self.timeline, self.id, self.avatar, self.feed = tl, "ses_test", None, None
        self.turn_lock = threading.Lock()


def _service(renderer, **settings):
    from avatar_service.config import Settings
    from avatar_service.service import AvatarService
    svc = AvatarService.__new__(AvatarService)
    svc.s = Settings(**settings)
    svc.loop, svc.renderer = _Loop(), renderer
    return svc


def test_service_shows_the_flush_frames_as_the_sentence_closing_pause():
    from avatar_service.ditto_engine import TAIL_FRAMES, TurnFeed

    tl = Timeline(preroll=1)
    a, b = utt(4), utt(3)
    tl.add(a)
    tl.add(b)

    class R:
        def stream(self, avatar, feed, on_segment, on_frame, emo=None, linger_s=1.0):
            on_segment(a, 0, 4)
            for g in range(4):
                on_frame(g, frame(g))
            for g in range(4, 4 + TAIL_FRAMES + 5):     # flush: more silence than the pause shows
                on_frame(g, frame(50 + g))
            first = 4 + TAIL_FRAMES + 5
            on_segment(b, first, 3)
            for g in range(first, first + 3):
                on_frame(g, frame(g))

    _service(R())._run_turn(_Sess(tl), TurnFeed(), None)
    assert a.tail == TAIL_FRAMES
    assert b.start_tick == a.end_tick + TAIL_FRAMES
    assert [i for i, _ in a.frames][-1] == 4 + TAIL_FRAMES - 1


# ---------------------------------------------------------------- F2: one stream per reply
def test_stream_linger_is_configurable(monkeypatch):
    from avatar_service.config import Settings
    monkeypatch.delenv("AVATAR_STREAM_LINGER_S", raising=False)
    assert Settings().stream_linger_s == 1.0             # upstream behaviour unless set
    monkeypatch.setenv("AVATAR_STREAM_LINGER_S", "4.0")
    assert Settings().stream_linger_s == 4.0
    monkeypatch.setenv("AVATAR_STREAM_LINGER_S", "500")
    assert Settings().stream_linger_s == 30.0            # clamped
    monkeypatch.setenv("AVATAR_STREAM_LINGER_S", "soon")
    assert Settings().stream_linger_s == 1.0             # not a number


def test_service_streams_with_the_configured_linger(monkeypatch):
    from avatar_service.ditto_engine import TurnFeed
    monkeypatch.setenv("AVATAR_STREAM_LINGER_S", "4.0")
    seen = []

    class R:
        def stream(self, avatar, feed, on_segment, on_frame, emo=None, linger_s=1.0):
            seen.append(linger_s)

    svc = _service(R())
    svc._run_turn(_Sess(Timeline()), TurnFeed(), None)
    assert seen == [4.0]


# ---------------------------------------------------------------- F3: easing in and out
def _emitted(audio_frames: int) -> int:
    """Frames Ditto's online pipeline has emitted once `audio_frames` frames of audio are in (no close):
    HuBERT chunks of 5 need 2 future frames (+80 samples) after a 3-frame prefix; the motion model takes features in
    blocks of 10 and emits a block once the next one is in."""
    chunks = max(0, math.floor((audio_frames - 7.125) / 5) + 1)
    appended = (5 * chunks) // 10 * 10
    return max(0, appended - 10)


def test_flush_is_long_enough_that_the_whole_pause_is_rendered_at_once():
    from avatar_service.ditto_engine import TAIL_FRAMES, flush_len
    for end in range(0, 400):
        n = flush_len(end)
        assert _emitted(end + n) >= end + TAIL_FRAMES, end
        assert _emitted(end + n - 1) < end + TAIL_FRAMES or n == TAIL_FRAMES, end   # and no longer than needed
        assert TAIL_FRAMES <= n <= TAIL_FRAMES + 22


class _SDK:
    """Ditto's StreamSDK as far as DittoRenderer.stream uses it: records the audio and the per-frame controls."""

    def __init__(self):
        self.samples = 0
        self.setup_kw = None

    def setup(self, src, out, **kw):
        self.setup_kw = kw
        self.ctrl_info = {}

        class W:
            cb = None

            def close(self):
                pass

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
    from avatar_service.ditto_engine import DittoRenderer
    r = DittoRenderer.__new__(DittoRenderer)
    r.sdk, r.lock, r.steps, r.pose_gain = sdk, threading.Lock(), 10, 1.5
    return r


class _Avatar:
    image, emo = "/nowhere.png", 4


def test_stream_eases_the_head_back_over_the_pause_and_out_again_for_the_next_sentence():
    from avatar_service.ditto_engine import (DITTO_SR, FADE_IN_FRAMES, FADE_POSE_KEYS, MOUTH_IN_FRAMES, TAIL_FRAMES,
                                             TurnFeed, flush_len)
    sdk = _SDK()
    feed = TurnFeed()
    segs = []
    first_n = 65
    feed.put(("a", np.zeros(first_n * 640, np.float32)))

    def later():
        time.sleep(0.4)                                 # after the flush
        feed.put(("b", np.zeros(20 * 640, np.float32)))

    threading.Thread(target=later).start()
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: segs.append((k, f, n)), lambda g, img: None, linger_s=0.6)
    assert sdk.setup_kw.get("fade_type") == "d0"
    L = flush_len(first_n)
    assert segs[0] == ("a", 0, first_n) and segs[1] == ("b", first_n + L, 20)
    ci = sdk.ctrl_info
    assert not any(g in ci for g in range(first_n))                 # speech untouched
    out = [ci[g]["fade_alpha"] for g in range(first_n, first_n + L)]
    assert 0.95 < out[0] < 1 and out[TAIL_FRAMES - 1] == 0 and all(a == 0 for a in out[TAIL_FRAMES:])
    assert all(x >= y for x, y in zip(out, out[1:]))                # eases out monotonically
    assert all(ci[g]["mouth_alpha"] == ci[g]["fade_alpha"] for g in range(first_n, first_n + L))   # lips close too
    assert all(tuple(ci[g]["fade_out_keys"]) == FADE_POSE_KEYS for g in range(first_n, first_n + L))
    s = first_n + L
    inn = [ci[g]["fade_alpha"] for g in range(s, s + FADE_IN_FRAMES)]
    assert 0 < inn[0] < 0.05 and all(x < y for x, y in zip(inn, inn[1:])) and inn[-1] > 0.95
    assert s + FADE_IN_FRAMES not in ci                              # then the model's own motion
    assert [ci[g]["mouth_alpha"] for g in range(s + MOUTH_IN_FRAMES, s + FADE_IN_FRAMES)] == [1.0] * (FADE_IN_FRAMES - MOUTH_IN_FRAMES)
    # the closing flush of the second sentence eases out too
    e = s + 20
    assert ci[e + TAIL_FRAMES - 1]["fade_alpha"] == 0


def test_first_sentence_of_a_stream_starts_at_the_start_pose_without_a_fade_in():
    from avatar_service.ditto_engine import TurnFeed
    sdk = _SDK()
    feed = TurnFeed()
    feed.put(("a", np.zeros(10 * 640, np.float32)))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    assert not any(g in sdk.ctrl_info for g in range(10))


def test_crossfade_from_idle_into_speech_and_back():
    tl = Timeline(preroll=1, xfade_in=4, xfade_out=6)
    idle = lambda t: np.full((2, 2, 3), 200, np.uint8)   # noqa: E731
    a = utt(10)
    tl.add(a)
    for i in range(10):
        a.frames.append((i, np.full((2, 2, 3), 100, np.uint8)))
        a.rendered += 1
        tl.frame_ready(a)
    tl.finish(a, 10)
    shown = [int(f[0, 0, 0]) for f in play(tl, a.end_tick + 8, idle)]
    s = a.start_tick
    assert shown[s - 1] == 200
    assert shown[s:s + 5] == [round(100 * w + 200 * (1 - w)) for w in (0.2, 0.4, 0.6, 0.8)] + [100]
    e = a.end_tick
    assert shown[e:e + 7] == [round(200 * w + 100 * (1 - w)) for w in (1 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7)] + [200]


def test_no_crossfade_by_default():
    tl = Timeline(preroll=1)
    a = utt(3)
    tl.add(a)
    feed(tl, a, 3)
    shown = play(tl, a.start_tick + 1)
    assert int(shown[a.start_tick][0, 0, 0]) == int(frame(0)[0, 0, 0])


def test_queued_sentence_not_placed_yet_holds_the_pause_frame_instead_of_flashing_idle():
    tl = Timeline(preroll=1, xfade_in=4, xfade_out=6, hold=3)
    a, b = utt(3), utt(3)
    tl.add(a)
    tl.add(b)
    feed(tl, a, 3)
    tl.finish(a, 3)
    tail(tl, a, 2)
    shown = play(tl, a.end_tick + 2)
    last = shown[-1]
    held = play(tl, 3)                              # b is queued but has no frame yet
    assert all(f is last for f in held)
    nxt = play(tl, 1)[0]                            # held too long: back to the idle loop, cross-faded
    assert 0 < int(nxt[0, 0, 0]) < int(last[0, 0, 0])



def test_a_cancelled_stream_is_aborted_not_drained():
    """/stop must free the renderer at once: upstream's sdk.close() renders every queued frame first (6 s measured
    for a long sentence), which delayed the next turn."""
    import queue
    from avatar_service.ditto_engine import TurnFeed

    class SDK(_SDK):
        def setup(self, src, out, **kw):
            super().setup(src, out, **kw)
            self.closed = False
            self.stop_event = threading.Event()
            self.audio2motion_queue = queue.Queue(maxsize=2)
            self.motion_stitch_queue = self.warp_f3d_queue = self.decode_f3d_queue = queue.Queue(maxsize=2)
            self.putback_queue = self.writer_queue = queue.Queue(maxsize=2)
            q = self.warp_f3d_queue

            def worker():   # like Ditto's: blocks on a full downstream queue until it is drained or stopped
                while not self.stop_event.is_set():
                    q.put(1)
            self.thread_list = [threading.Thread(target=worker, daemon=True)]
            self.thread_list[0].start()

        def close(self):
            self.closed = True

    sdk = SDK()
    feed = TurnFeed()
    feed.put(("a", np.zeros(40 * 640, np.float32)))
    threading.Timer(0.1, feed.cancel).start()
    t = time.time()
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=5.0)
    assert time.time() - t < 1.0
    assert sdk.stop_event.is_set() and not sdk.closed and not sdk.thread_list[0].is_alive()


def test_a_stream_that_ends_normally_still_closes_cleanly():
    from avatar_service.ditto_engine import TurnFeed
    sdk = _SDK()
    closed = []
    sdk.close = lambda: closed.append(True)
    feed = TurnFeed()
    feed.put(("a", np.zeros(10 * 640, np.float32)))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    assert closed == [True]


class _Pool:
    def __init__(self):
        self.jobs = []

    def submit(self, fn, *a):
        self.jobs.append(a)


def _speaking_service():
    svc = _service(None)
    svc.pool = _Pool()
    return svc


def test_a_sentence_joins_the_running_stream_while_something_is_still_playing():
    from avatar_service.ditto_engine import TurnFeed
    svc = _speaking_service()
    sess = _Sess(Timeline())
    sess.timeline.add(utt(5))                       # the previous piece is still queued or playing
    old = sess.feed = TurnFeed()
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert sess.feed is old and not old.cancelled and len(old.items) == 1 and not svc.pool.jobs


def test_a_new_turn_after_the_reply_has_played_starts_a_fresh_stream_at_once():
    """A lingering stream would first render its hidden flush frames: measured 1.26 s to the first word, against
    0.74 s for a fresh stream. With nothing playing, the head is in the idle loop anyway."""
    from avatar_service.ditto_engine import TurnFeed
    svc = _speaking_service()
    sess = _Sess(Timeline())
    old = sess.feed = TurnFeed()                    # lingering, nothing on the timeline
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert old.cancelled and sess.feed is not old and len(svc.pool.jobs) == 1


def test_the_blink_plan_does_not_advance_over_the_hidden_part_of_a_flush():
    """Frames past TAIL_FRAMES of a flush are rendered but never shown; if Ditto's scripted blinks advanced over them,
    the next sentence could open mid-blink (eyes snapping shut in one frame, seen on the live service)."""
    from avatar_service.ditto_engine import TAIL_FRAMES, flush_len, patch_motion_stitch, _ease_out

    class MS:
        overall_ctrl_info, d0, recorder, idx = {}, None, None, 0

        def __call__(self, x_s_info, x_d_info, **kw):
            used = self.idx
            self.idx += 1
            return used, kw

    ms = MS()
    patch_motion_stitch(ms)

    class S:
        ctrl_info = {}

    s = S()
    n = flush_len(65)
    _ease_out(s, 65, n)
    assert not any(s.ctrl_info[65 + i].get("hold_eye") for i in range(TAIL_FRAMES))
    assert all(s.ctrl_info[65 + i]["hold_eye"] for i in range(TAIL_FRAMES, n))
    x = {"exp": np.zeros((1, 63), np.float32)}
    used = [ms({}, x, **s.ctrl_info[65 + i])[0] for i in range(n)]
    assert used[:TAIL_FRAMES] == list(range(TAIL_FRAMES))
    assert used[TAIL_FRAMES:] == [TAIL_FRAMES] * (n - TAIL_FRAMES) and ms.idx == TAIL_FRAMES
    assert "hold_eye" not in ms({}, x, hold_eye=True)[1]       # consumed, never passed on to Ditto


class _EmittingSDK(_SDK):
    """Emits frames as Ditto's online pipeline would (see _emitted), and has the parts _abort uses."""

    def setup(self, src, out, **kw):
        import queue
        super().setup(src, out, **kw)
        self.chunks, self.sent, self.closed = 0, 0, False
        self.stop_event = threading.Event()
        self.thread_list = []
        self.audio2motion_queue = queue.Queue()

    def run_chunk(self, chunk, chunksize):
        self.chunks += 1
        n = max(0, (5 * self.chunks) // 10 * 10 - 10)
        while self.sent < n:
            self.writer.cb(np.zeros((2, 2, 3), np.uint8))
            self.sent += 1

    def close(self):
        self.closed = True


def test_a_stream_that_ends_skips_rendering_its_hidden_flush_frames():
    """Once the closing pause is out, the rest of the flush is never shown: rendering it at close kept the renderer
    busy ~0.5 s, which delayed a new turn that arrived just then (1.37 s to the first word instead of 0.75 s)."""
    from avatar_service.ditto_engine import TAIL_FRAMES, TurnFeed
    sdk = _EmittingSDK()
    shown = []
    feed = TurnFeed()
    feed.put(("a", np.zeros(65 * 640, np.float32)))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: shown.append(g), linger_s=0.05)
    assert max(shown) >= 65 + TAIL_FRAMES - 1          # the whole pause was rendered
    assert sdk.stop_event.is_set() and not sdk.closed


def test_a_stream_still_closes_normally_if_the_pause_never_came_out(monkeypatch):
    from avatar_service import ditto_engine
    monkeypatch.setattr(ditto_engine, "CLOSE_WAIT_S", 0.2)
    sdk = _EmittingSDK()
    sdk.run_chunk = lambda chunk, cs: None              # nothing emitted (a stalled GPU)
    feed = ditto_engine.TurnFeed()
    feed.put(("a", np.zeros(65 * 640, np.float32)))
    _renderer(sdk).stream(_Avatar(), feed, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    assert sdk.closed and not sdk.stop_event.is_set()
