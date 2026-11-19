"""Patch avatar-service so a call starts without a 5 s wait. Run by build-avatar.sh: python3 patch_ice_servers.py SRC

Upstream's offer() passes None to RTCPeerConnection when AVATAR_ICE_SERVERS is empty. aiortc then falls back to
Google's STUN server, and aioice waits up to 5 s for it from every host address (12 on this machine). An empty list
means "no STUN": host candidates only, gathered at once, which is all a browser on the same LAN needs. A configured
AVATAR_ICE_SERVERS (a TURN server for stage 2) is still used exactly as before. Safe to run twice.
"""
import os
import sys

path = os.path.join(sys.argv[1], "avatar_service", "server.py")
src = open(path).read()
old = "cfg = RTCConfiguration([RTCIceServer(u) for u in svc.s.ice_servers]) if svc.s.ice_servers else None\n"
new = ("# patched (Eluvo): always a list; [] means no STUN (aiortc only uses Google's STUN for None)\n"
       "    cfg = RTCConfiguration([RTCIceServer(u) for u in svc.s.ice_servers])\n")
if new in src:
    print("already patched", path)
    sys.exit(0)
if src.count(old) != 1:
    sys.exit(f"{path}: ICE line not found once; avatar-service changed upstream, review the patch")
open(path, "w").write(src.replace(old, new))
print("patched", path)
