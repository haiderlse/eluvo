#!/usr/bin/env python3
"""Render one sentence per Ditto emotion class (emo 0..7) and save a mid-utterance frame of each, plus a labelled
contact sheet, so the owner can choose AVATAR_EMO_MAP. Runs inside the avatar image (it has aiortc), as a real
WebRTC client of the running service:

  docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD/live:/live" -e AVATAR_API_TOKEN \
    --entrypoint python eluvo-avatar:blackwell /live/emo-renders.py --out /live/data/emo

Writes emo-0.png .. emo-7.png and sheet.png. It also prints, per class, the fps measured while speaking.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time

import aiohttp
import cv2
import numpy as np

sys.path.insert(0, "/app/scripts")
from smoke_test import Client  # noqa: E402  (the avatar-service's own WebRTC test client)
from aiortc.mediastreams import MediaStreamError  # noqa: E402


class FrameClient(Client):
    """Smoke-test client that also keeps every decoded video frame with its arrival time."""

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.frames: list[tuple[float, np.ndarray]] = []
        self.keep = False

    async def _pull(self, track):
        try:
            while True:
                f = await track.recv()
                now = time.time()
                if track.kind == "video":
                    self.video_t.append(now)
                    self.video_size = (f.width, f.height)
                    if self.keep:
                        self.frames.append((now, f.to_ndarray(format="bgr24")))
        except MediaStreamError:
            pass


def label(img: np.ndarray, text: str) -> np.ndarray:
    out = img.copy()
    cv2.rectangle(out, (0, 0), (out.shape[1], 44), (0, 0, 0), -1)
    cv2.putText(out, text, (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2, cv2.LINE_AA)
    return out


async def main(a) -> int:
    os.makedirs(a.out, exist_ok=True)
    token = os.environ.get("AVATAR_API_TOKEN", "")
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    results = {}
    async with aiohttp.ClientSession() as http:
        c = FrameClient(http, a.base, headers)
        try:
            if await c.connect(a.avatar) != "connected":
                print("WebRTC did not connect", file=sys.stderr)
                return 1
            await asyncio.sleep(2)
            tiles = []
            for emo in range(8):
                c.events.clear()
                c.frames.clear()
                c.keep = True
                t_say = time.time()
                await c.api("POST", f"/v1/sessions/{c.sid}/say", {"text": a.text, "emo": emo})
                while not any(e["type"] == "utterance_end" for e in c.events):
                    if time.time() - t_say > 60:
                        raise RuntimeError(f"emo {emo}: no utterance_end within 60 s")
                    await asyncio.sleep(0.1)
                c.keep = False
                start = next(e["t"] for e in c.events if e["type"] == "utterance_start")
                end = next(e["t"] for e in c.events if e["type"] == "utterance_end")
                mid = start + (end - start) / 2
                t, frame = min(c.frames, key=lambda tf: abs(tf[0] - mid))
                cv2.imwrite(os.path.join(a.out, f"emo-{emo}.png"), frame)
                tiles.append(label(frame, f"emo {emo}"))
                results[emo] = {"speaking_fps": round(c.fps(start, end), 1), "utterance_s": round(end - start, 2)}
                print(json.dumps({"emo": emo, **results[emo]}), flush=True)
                await asyncio.sleep(1.0)
            h = min(t.shape[0] for t in tiles)
            tiles = [cv2.resize(t, (round(t.shape[1] * h / t.shape[0]), h)) for t in tiles]
            rows = [np.hstack(tiles[i:i + 4]) for i in (0, 4)]
            sheet = np.vstack(rows)
            scale = min(1.0, 2400 / sheet.shape[1])
            sheet = cv2.resize(sheet, (round(sheet.shape[1] * scale), round(sheet.shape[0] * scale)))
            cv2.imwrite(os.path.join(a.out, "sheet.png"), sheet)
        finally:
            await c.close()
    print(json.dumps({"video_size": c.video_size, "per_emo": results}))
    return 0


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="http://127.0.0.1:4040")
    p.add_argument("--avatar", default="ali")
    p.add_argument("--text", default="That sounds like a lot. Tell me more.")
    p.add_argument("--out", default="/live/data/emo")
    sys.exit(asyncio.run(main(p.parse_args())))
