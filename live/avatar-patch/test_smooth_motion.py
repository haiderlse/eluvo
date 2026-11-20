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
    svc.loop, svc.renderer, svc.sessions = _Loop(), renderer, {}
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
    assert out[0] == pytest.approx(0.5 + 0.5 * math.cos(math.pi / TAIL_FRAMES)) and out[TAIL_FRAMES - 1] == 0 and all(a == 0 for a in out[TAIL_FRAMES:])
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
    assert all(s.ctrl_info[65 + i]["hold_eye"] for i in range(TAIL_FRAMES, n))
    ms.idx = 5
    x = {"exp": np.zeros((1, 63), np.float32)}
    used = [ms({}, x, **s.ctrl_info[65 + i])[0] for i in range(n)]
    assert used == [5] * n and ms.idx == 5                     # no blink plan: the eyes simply hold
    assert "hold_eye" not in ms({}, x, hold_eye=True)[1]       # consumed, never passed on to Ditto


# ---------------------------------------------------------------- round 2
def test_piece_pause_frames_is_configurable(monkeypatch):
    from avatar_service import ditto_engine
    monkeypatch.delenv("AVATAR_PIECE_PAUSE_FRAMES", raising=False)
    default = ditto_engine._piece_pause_frames()
    assert default == ditto_engine.PIECE_PAUSE_DEFAULT and 4 <= default <= 8   # short: the reply's latency matters
    monkeypatch.setenv("AVATAR_PIECE_PAUSE_FRAMES", "8")
    assert ditto_engine._piece_pause_frames() == 8
    monkeypatch.setenv("AVATAR_PIECE_PAUSE_FRAMES", "500")
    assert ditto_engine._piece_pause_frames() == 24                       # clamped
    monkeypatch.setenv("AVATAR_PIECE_PAUSE_FRAMES", "0")
    assert ditto_engine._piece_pause_frames() == 2                        # the ease needs a frame or two
    monkeypatch.setenv("AVATAR_PIECE_PAUSE_FRAMES", "soon")
    assert ditto_engine._piece_pause_frames() == default


def test_a_piece_after_a_closing_pause_keeps_only_a_short_lead():
    """Its lead silence is trimmed to PAUSE_LEAD_FRAMES (the lips' ease-in), audio and video alike: before, the pause
    and the full ~300 ms lead added up to ~0.8 s between sentences."""
    from avatar_service.session import KEEP_LEAD_FRAMES, PAUSE_LEAD_FRAMES
    from avatar_service.ditto_engine import MOUTH_IN_FRAMES
    assert PAUSE_LEAD_FRAMES == max(KEEP_LEAD_FRAMES, MOUTH_IN_FRAMES)
    tl = Timeline(preroll=8)
    a, b = utt(5), utt(12)
    b.lead_silence_ms = 300                          # 7 frames
    tl.add(a)
    tl.add(b)
    feed(tl, a, 5)
    tl.finish(a, 5)
    tail(tl, a, 3)
    feed(tl, b, PAUSE_LEAD_FRAMES)                   # the kept lead counts toward the pre-roll
    assert b.trim_frames == 7 - PAUSE_LEAD_FRAMES
    assert b.start_tick + b.trim_frames == a.end_tick + a.tail          # right after the pause
    queued = sum(len(x) for x in tl.audio_q)
    assert queued == (b.start_tick + b.trim_frames) * SAMPLES_PER_FRAME + len(b.audio48) - b.trim_frames * SAMPLES_PER_FRAME
    shown = play(tl, b.start_tick + b.trim_frames + 1)
    assert int(shown[-1][0, 0, 0]) == int(frame(b.trim_frames)[0, 0, 0])   # the first kept frame, in sync


def test_a_piece_with_no_pause_before_it_keeps_its_whole_lead():
    tl = Timeline(preroll=1)
    a, b = utt(5), utt(12)
    b.lead_silence_ms = 300
    tl.add(a)
    tl.add(b)
    feed(tl, a, 5)
    tl.finish(a, 5)
    feed(tl, b, 1)                                   # no flush between them (back to back): upstream behaviour
    assert b.trim_frames == 0 and b.start_tick == a.end_tick


def test_after_a_pause_the_ease_in_starts_where_the_kept_lead_starts():
    """The trimmed lead frames are never shown: they hold the eased-back pose (no blink), and the head and lips ease
    out from the first frame that is shown."""
    from avatar_service.ditto_engine import FADE_IN_FRAMES, MOUTH_IN_FRAMES, TurnFeed, flush_len
    from avatar_service.session import PAUSE_LEAD_FRAMES
    sdk = _SDK()
    feed_ = TurnFeed()
    segs = []
    feed_.put(("a", np.zeros(65 * 640, np.float32)))
    voice = np.zeros(30 * 640, np.float32)
    voice[300 * 16:] = 0.3 * np.sin(np.arange(len(voice) - 300 * 16) / 5.0)   # 300 ms of silence, then a voice

    def later():
        time.sleep(0.4)
        feed_.put(("b", voice))

    threading.Thread(target=later).start()
    _renderer(sdk).stream(_Avatar(), feed_, lambda k, f, n: segs.append((k, f, n)), lambda g, img: None, linger_s=0.6)
    s = segs[1][1]
    skip = 300 // 40 - PAUSE_LEAD_FRAMES
    ci = sdk.ctrl_info
    for g in range(s, s + skip):
        assert ci[g]["fade_alpha"] == 0 and ci[g]["mouth_alpha"] == 0 and ci[g]["hold_eye"]
    inn = [ci[g]["fade_alpha"] for g in range(s + skip, s + skip + FADE_IN_FRAMES)]
    assert 0 < inn[0] < 0.05 and inn[-1] > 0.95 and all(x < y for x, y in zip(inn, inn[1:]))
    assert ci[s + skip + MOUTH_IN_FRAMES]["mouth_alpha"] == 1.0
    assert s + skip + FADE_IN_FRAMES not in ci
    assert segs[1][1] == 65 + flush_len(65)


def test_no_blink_starts_in_a_shown_pause_and_one_in_progress_is_cut_short():
    """A blink in the closing pause showed as ghosted eyes in the dissolve into the idle loop."""
    from avatar_service.ditto_engine import TAIL_FRAMES, _ease_out, flush_len, patch_motion_stitch

    class MS:
        overall_ctrl_info, d0, recorder, idx = {}, None, None, 0
        drive_eye, delta_eye_arr = True, np.zeros((5, 1))
        delta_eye_idx_list = [0, 0, 0, 1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4] + [0] * 40

        def __call__(self, x_s_info, x_d_info, **kw):
            used = self.delta_eye_idx_list[self.idx % len(self.delta_eye_idx_list)]
            self.idx += 1
            return used, kw

    s = type("S", (), {"ctrl_info": {}})()
    n = flush_len(65)
    _ease_out(s, 65, n)
    assert all(s.ctrl_info[65 + i]["eye_open"] for i in range(TAIL_FRAMES))
    x = {"exp": np.zeros((1, 63), np.float32)}
    for start, want_idx in ((0, 0), (4, 7), (20, 20)):   # open; mid-blink (skips to its end); about to blink
        ms = MS()
        patch_motion_stitch(ms)
        ms.idx = start
        used = [ms({}, x, **s.ctrl_info[65 + i])[0] for i in range(n)]
        assert used == [0] * n, start                 # eyes open over the whole pause and the hidden flush
        assert ms.idx == want_idx, start              # the plan resumes from there for the next sentence
        assert "eye_open" not in ms({}, x, eye_open=True)[1]


def test_a_new_turn_during_the_closing_pause_starts_a_fresh_stream():
    """The pause alone is not 'busy': a new turn that came during it joined the old stream and started late
    (1.26 s against 0.74 s)."""
    from avatar_service.ditto_engine import TurnFeed
    svc = _speaking_service()
    sess = _Sess(Timeline())
    prev = utt(5)
    sess.timeline.add(prev)
    prev.ended = True                                # its audio is over; only its closing pause still shows
    old = sess.feed = TurnFeed()
    svc.speak(sess, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert old.cancelled and sess.feed is not old and len(svc.pool.jobs) == 1


def test_a_new_stream_ends_other_sessions_lingering_streams_but_not_a_playing_one():
    """One render thread: another session's lingering stream would hold it for up to the linger time."""
    from avatar_service.ditto_engine import TurnFeed
    svc = _speaking_service()
    idle, paused, playing, me = (_Sess(Timeline()) for _ in range(4))
    for x in (idle, paused, playing):
        x.feed = TurnFeed()
    u = utt(5)
    paused.timeline.add(u)
    u.ended = True
    playing.timeline.add(utt(5))
    svc.sessions = {"i": idle, "p": paused, "y": playing, "m": me}
    fi, fp, fy = idle.feed, paused.feed, playing.feed
    svc.speak(me, np.zeros(24000, np.float32), 24000, "x", 1, None)
    assert fi.cancelled and idle.feed is None
    assert fp.cancelled and paused.feed is None
    assert not fy.cancelled and playing.feed is fy


def test_abort_waits_for_a_slow_worker_after_its_give_up_time():
    """A worker still alive after the timeout must never read the next stream's queues: wait for it."""
    import queue
    from avatar_service.ditto_engine import _abort

    class SDK:
        pass

    sdk = SDK()
    sdk.stop_event = threading.Event()
    sdk.audio2motion_queue = queue.Queue()

    def worker():   # ignores the stop event for a while (a long TensorRT call, say)
        time.sleep(0.5)
    sdk.thread_list = [threading.Thread(target=worker, daemon=True)]
    sdk.thread_list[0].start()
    _abort(sdk, timeout=0.05)
    assert not sdk.thread_list[0].is_alive()


def test_the_first_voiced_frame_of_a_turn_is_not_blended_with_the_idle_loop():
    """The cross-fade into speech lasts exactly the lead silence that is kept (KEEP_LEAD_FRAMES)."""
    import inspect
    from avatar_service.service import AvatarService
    from avatar_service.session import KEEP_LEAD_FRAMES
    assert "xfade_in=KEEP_LEAD_FRAMES" in inspect.getsource(AvatarService.create_session)
    tl = Timeline(preroll=1, xfade_in=KEEP_LEAD_FRAMES)
    idle = lambda t: np.full((2, 2, 3), 200, np.uint8)   # noqa: E731
    a = utt(20)
    a.lead_silence_ms = 280                          # 7 frames: 4 trimmed, 3 kept
    tl.add(a)
    for i in range(20):
        a.frames.append((i, np.full((2, 2, 3), 100, np.uint8)))
        a.rendered += 1
        tl.frame_ready(a)
    shown = [int(f[0, 0, 0]) for f in play(tl, a.start_tick + 10, idle)]
    first_voiced = a.start_tick + 7
    assert shown[first_voiced] == 100 and shown[first_voiced - 1] != 100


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


def test_a_sentence_keeps_only_a_short_trailing_silence():
    """Kokoro ends each sentence with ~0.4 s of silence; the closing pause follows it, so between two sentences the
    voice stopped for trailing silence + pause + lead (0.94 s measured). Keep KEEP_TRAIL_FRAMES of it (audio and
    video alike: the renderer gets the same, shorter audio)."""
    from avatar_service.session import KEEP_TRAIL_FRAMES
    svc = _speaking_service()
    sess = _Sess(Timeline())
    sr = 24000
    voice = 0.3 * np.sin(np.arange(sr) / 3.0).astype(np.float32)           # 1 s of voice
    audio = np.concatenate([voice, np.zeros(sr // 2, np.float32)])           # + 0.5 s of silence
    u = svc.speak(sess, audio, sr, "x", 1, None)
    kept_ms = len(u.audio48) / 48 - 1000
    assert abs(kept_ms - KEEP_TRAIL_FRAMES * 40) <= 15, kept_ms
    (_, fed), = sess.feed.items
    assert abs(len(fed) / 16 - len(u.audio48) / 48) < 1                       # the renderer gets the same audio
    svc2 = _service(None, trim_lead_silence=False)                            # the silence-trimming switch, off
    svc2.pool = _Pool()
    u2 = svc2.speak(_Sess(Timeline()), audio, sr, "x", 1, None)
    assert len(u2.audio48) == 1500 * 48


def test_the_ease_back_starts_where_the_voice_stops_not_where_the_audio_does():
    """The sentence's own trailing silence (KEEP_TRAIL_FRAMES after trimming) is eased over too: a longer, gentler
    ease at no cost in latency. Those frames are still inside Ditto's pipeline when the flush is decided."""
    from avatar_service.ditto_engine import MAX_EASE_TRAIL, TAIL_FRAMES, TurnFeed, flush_len
    sdk = _SDK()
    feed_ = TurnFeed()
    a = np.zeros(65 * 640, np.float32)
    a[: 62 * 640] = 0.3 * np.sin(np.arange(62 * 640) / 5.0)   # voice, then 3 frames of silence
    feed_.put(("a", a))
    _renderer(sdk).stream(_Avatar(), feed_, lambda k, f, n: None, lambda g, img: None, linger_s=0.05)
    ci = sdk.ctrl_info
    assert MAX_EASE_TRAIL >= 3
    trail = [g for g in range(55, 65) if g in ci]
    assert trail == [62, 63, 64]                                     # the voice itself is untouched
    out = [ci[g]["fade_alpha"] for g in range(62, 65 + flush_len(65))]
    assert out[0] < 1 and out[3 + TAIL_FRAMES - 1] == 0 and all(x >= y for x, y in zip(out, out[1:]))
    assert 0 < out[3 + TAIL_FRAMES - 2]                              # one ease over trail + pause, not two
    assert all(ci[g].get("eye_open") for g in range(62, 65 + TAIL_FRAMES))
    assert all(ci[g].get("hold_eye") for g in range(65 + TAIL_FRAMES, 65 + flush_len(65)))
