"""Probe the avatar service: WebRTC setup timing, a marker /say, and the 409-busy check.

usage: avatar-probe.py timing | say "<text>" | busy | stop  (token from AVATAR_API_TOKEN, base http://127.0.0.1:4040)

stop: says three sentences, calls /stop once the first has started, and prints the data-channel events (type, id,
cancelled, time; never the text).
"""
import asyncio, json, os, sys, time
import aiohttp
from aiortc import RTCConfiguration, RTCPeerConnection, RTCSessionDescription

BASE = os.environ.get("BASE", "http://127.0.0.1:4040")
H = {"Authorization": f"Bearer {os.environ['AVATAR_API_TOKEN']}"}
LONG = ("I am going to keep talking for quite a while now, so that a second visitor who tries to speak at the same "
        "time has to wait. This sentence goes on and on about the weather, the garden, the trains that run late, "
        "and the cups of tea that go cold on the windowsill while we talk.")


async def api(http, method, path, body=None):
    async with http.request(method, BASE + path, json=body, headers=H) as r:
        return r.status, await r.json(content_type=None)


async def connect(http, client_ice):
    pc = RTCPeerConnection(RTCConfiguration(iceServers=client_ice))
    frames = []
    t0 = time.time()
    st, s = await api(http, "POST", "/v1/sessions", {"avatar": "kim"})
    sid = s["session_id"]
    pc.addTransceiver("video", direction="recvonly")
    pc.addTransceiver("audio", direction="recvonly")
    events = []
    ch = pc.createDataChannel("events")

    @ch.on("message")
    def on_message(msg):
        try:
            e = json.loads(msg)
        except ValueError:
            return
        events.append({k: e[k] for k in ("type", "id", "cancelled") if k in e} | {"t": round(time.time() - t0, 2)})

    @pc.on("track")
    def on_track(track):
        async def pull():
            try:
                while True:
                    await track.recv()
                    if track.kind == "video":
                        frames.append(time.time())
            except Exception:
                pass
        asyncio.ensure_future(pull())

    t1 = time.time()
    await pc.setLocalDescription(await pc.createOffer())
    t2 = time.time()
    _, ans = await api(http, "POST", f"/v1/sessions/{sid}/offer", {"type": "offer", "sdp": pc.localDescription.sdp})
    t3 = time.time()
    await pc.setRemoteDescription(RTCSessionDescription(ans["sdp"], ans["type"]))
    for _ in range(200):
        if pc.connectionState == "connected":
            _, j = await api(http, "GET", f"/v1/sessions/{sid}")
            if j["connection_state"] == "connected":
                break
        await asyncio.sleep(0.05)
    t4 = time.time()
    timing = {"client_gather_s": round(t2 - t1, 2), "server_offer_answer_s": round(t3 - t2, 2),
              "total_setup_s": round(t4 - t0, 2), "state": pc.connectionState}
    pc.events = events
    return pc, sid, frames, timing


async def main(mode):
    async with aiohttp.ClientSession() as http:
        if mode == "timing":
            for client_ice in ([], None):
                pc, sid, frames, timing = await connect(http, client_ice)
                await asyncio.sleep(2)
                now = time.time()
                timing["idle_fps"] = round(sum(1 for t in frames if now - 2 <= t < now) / 2, 1)
                timing["client_ice"] = "none" if client_ice == [] else "aiortc default (Google STUN)"
                print(json.dumps(timing))
                await api(http, "DELETE", f"/v1/sessions/{sid}")
                await pc.close()
        elif mode == "say":
            pc, sid, frames, timing = await connect(http, [])
            print(json.dumps(timing))
            st, j = await api(http, "POST", f"/v1/sessions/{sid}/say", {"text": sys.argv[2]})
            print("say ->", st, {k: j.get(k) for k in ("audio_ms", "utterance_id") if isinstance(j, dict)})
            await asyncio.sleep(j.get("audio_ms", 3000) / 1000 + 1.5 if isinstance(j, dict) else 4)
            await api(http, "DELETE", f"/v1/sessions/{sid}")
            await pc.close()
        elif mode == "busy":
            a = await connect(http, [])
            b = await connect(http, [])
            st, j = await api(http, "POST", f"/v1/sessions/{a[1]}/say", {"text": LONG})
            print("session A say ->", st, "audio_ms", j.get("audio_ms"))
            await asyncio.sleep(1.0)
            st2, j2 = await api(http, "POST", f"/v1/sessions/{b[1]}/say", {"text": "Can I talk now?"})
            print("session B say while A speaks ->", st2, j2)
            for pc, sid, *_ in (a, b):
                await api(http, "DELETE", f"/v1/sessions/{sid}")
                await pc.close()
        elif mode == "stop":
            pc, sid, frames, timing = await connect(http, [])
            print(json.dumps(timing))
            for text in ("This is the first of three sentences, and it runs for a few seconds.",
                         "This is the second sentence, which should never be heard.",
                         "And this third one should never be heard either."):
                st, j = await api(http, "POST", f"/v1/sessions/{sid}/say", {"text": text})
                print("say ->", st, {k: j.get(k) for k in ("utterance_id", "audio_ms") if isinstance(j, dict)})
            for _ in range(200):
                if any(e["type"] == "utterance_start" for e in pc.events):
                    break
                await asyncio.sleep(0.05)
            await asyncio.sleep(0.5)
            st, j = await api(http, "POST", f"/v1/sessions/{sid}/stop")
            print("stop ->", st, j)
            await asyncio.sleep(3)
            for e in pc.events:
                print(json.dumps(e))
            await api(http, "DELETE", f"/v1/sessions/{sid}")
            await pc.close()


asyncio.run(main(sys.argv[1]))
