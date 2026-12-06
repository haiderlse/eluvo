"""Records Kim, the avatar already built for her calls, saying a clip's sentences: her face and her voice, as they
arrive from the avatar service on this computer. Nothing leaves the computer, and no sentence is printed.

Runs inside the avatar's own image (it has the WebRTC client), against the running service:

  docker run --rm --network host --user "$(id -u):$(id -g)" -v "<work folder>:/work" -v "$PWD/tools/clips:/tools:ro" \
    -e AVATAR_API_TOKEN --entrypoint python eluvo-avatar:blackwell -I /tools/kim.py /work 0.95 pp vl gl …

Reads /work/beats-<id>.json (written by make.mjs), writes film-<id>.avi, voice-<id>.wav and timeline-<id>.json there.
The service tells when each sentence starts and ends; a word's time inside its sentence is shared out by its length.
The avatar speaks for one caller at a time: while this runs, someone on a call with Kim waits.
"""
import asyncio
import json
import os
import sys
import time
import wave
from pathlib import Path

import aiohttp
import cv2
import numpy as np

sys.path.insert(0, "/app/scripts")
from aiortc.mediastreams import MediaStreamError  # noqa: E402
from smoke_test import Client  # noqa: E402  (the avatar service's own WebRTC test client)

WORK = Path(sys.argv[1])
SPEED = float(sys.argv[2])
BASE = os.environ.get("BASE", "http://127.0.0.1:4040")
LEAD_IN = 0.35   # quiet before her first word
TAIL = 0.5
REPLY = 0.9      # about how long the service takes to start a sentence: taken off the gap asked for


class Recorder(Client):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.film, self.sound, self.keep, self.rate, self.channels = [], [], False, 48000, 1

    async def _pull(self, track):
        try:
            while True:
                f = await track.recv()
                now = time.time()
                if track.kind == "video":
                    self.video_t.append(now)
                    if self.keep:
                        self.film.append((now, f.to_ndarray(format="bgr24")))
                else:
                    self.rate, self.channels = f.sample_rate, len(f.layout.channels)
                    if self.keep:
                        a = f.to_ndarray()
                        self.sound.append(a.T if f.format.is_planar else a.reshape(-1, self.channels))
        except MediaStreamError:
            pass


def shared(text, start, end):
    words = text.split(" ")
    total = sum(len(w) + 1 for w in words)
    out, t = [], start
    for w in words:
        d = (end - start) * (len(w) + 1) / total
        out.append([round(t, 2), round(t + d, 2)])
        t += d
    return out


async def one(c, clip):
    beats = json.loads((WORK / f"beats-{clip}.json").read_text(encoding="utf8"))
    c.film.clear(); c.sound.clear(); c.events.clear()
    c.keep = True
    t0 = time.time()
    await asyncio.sleep(0.3)
    marks = []
    for n, b in enumerate(beats):
        ended = sum(1 for e in c.events if e["type"] == "utterance_end")
        asked = time.time()
        await c.api("POST", f"/v1/sessions/{c.sid}/say", {"text": b["say"], "speed": SPEED})
        while sum(1 for e in c.events if e["type"] == "utterance_end") <= ended:
            if time.time() - asked > 90:
                raise SystemExit(f"{clip}: sentence {n} did not end")
            await asyncio.sleep(0.03)
        start = [e["t"] for e in c.events if e["type"] == "utterance_start"][-1]
        end = [e["t"] for e in c.events if e["type"] == "utterance_end"][-1]
        marks.append((start - t0, end - t0))
        last = n == len(beats) - 1
        gap = TAIL if last and not b.get("own") else b["gap"] if last or b.get("own") else max(0.05, b["gap"] - REPLY)
        await asyncio.sleep(max(0.0, gap - (time.time() - end)))
    c.keep = False
    t1 = time.time()
    film, sound = list(c.film), list(c.sound)
    cut = max(0.0, marks[0][0] - LEAD_IN)
    h, w = film[0][1].shape[:2]
    out = cv2.VideoWriter(str(WORK / f"film-{clip}.avi"), cv2.VideoWriter_fourcc(*"MJPG"), 25, (w, h))
    for _, frame in film:
        out.write(frame)
    out.release()
    pcm = np.concatenate(sound).astype(np.int16)
    with wave.open(str(WORK / f"voice-{clip}.wav"), "wb") as f:
        f.setnchannels(c.channels); f.setsampwidth(2); f.setframerate(c.rate); f.writeframes(pcm.tobytes())
    parts = [{"line": b["line"], "text": b["text"], "own": bool(b.get("own")), "times": shared(b["text"], s - cut, e - cut)}
             for b, (s, e) in zip(beats, marks)]
    seconds = round(min(t1 - t0, len(film) / 25, len(pcm) / c.rate) - cut, 2)
    (WORK / f"timeline-{clip}.json").write_text(json.dumps(
        {"voice": "kim", "speed": SPEED, "film": True, "cut": round(cut, 3), "seconds": seconds, "parts": parts}, ensure_ascii=False), encoding="utf8")
    print(clip, seconds, "seconds,", len(parts), "sentences,", len(film), "frames", flush=True)


async def main():
    headers = {"Authorization": "Bearer " + os.environ["AVATAR_API_TOKEN"]}
    async with aiohttp.ClientSession() as http:
        c = Recorder(http, BASE, headers)
        try:
            if await c.connect("kim") != "connected":
                raise SystemExit("the avatar did not connect")
            await asyncio.sleep(2.5)
            for clip in sys.argv[3:]:
                await one(c, clip)
                await asyncio.sleep(1.0)
        finally:
            await c.close()


if __name__ == "__main__":
    asyncio.run(main())
