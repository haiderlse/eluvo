#!/usr/bin/env bash
# Build the avatar service image for Blackwell GPUs (RTX 50-series, sm_120) as eluvo-avatar:blackwell.
#
#   bash live/build-avatar.sh
#
# 1. Clones stone-shi-org/avatar-service at a pinned commit (reset and cleaned on every run, so it is repeatable).
# 2. Overlays live/avatar-patch/: a CUDA 12.8 + TensorRT 10.13 Dockerfile on the Kokoro cu128 image, an engines.py
#    that builds every TensorRT engine from ONNX on first start, a Ditto patch that loads the grid-sample plugin,
#    an entrypoint and model download script to match, patch_ice_servers.py (no 5 s STUN wait per call),
#    patch_pose_gain.py (AVATAR_POSE_GAIN: more head motion while speaking), patch_tts_speed.py (speech speed), and
#    patch_flush_pause.py, patch_stream_linger.py, patch_boundary_fade.py (no head jumps between sentences or into and
#    out of speaking), with their tests (test_*.py, copied into the clone's tests/).
# 3. Fills the wheelhouse (every Python wheel, the TensorRT wheels and the nvcc .debs the build needs), hash-verified,
#    with live/avatar-patch/fetch-wheels.sh (aria2c, 16 IPv4 connections per file; a no-op when complete).
# 4. Builds with the wheelhouse as the `wheels` build context, so the build itself downloads no Python package.
#
# Env: ELUVO_CACHE (default ~/.cache/eluvo), ELUVO_WHEELHOUSE (default $ELUVO_CACHE/wheelhouse; about 3.4 GB),
#      WHEELHOUSE_PROGRESS (progress log, default stderr).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CACHE="${ELUVO_CACHE:-$HOME/.cache/eluvo}"
SRC="$CACHE/avatar-service"
AVATAR_SERVICE_SHA="bb7276f9d73cc5524dd9ab5ceca1d3fa7e229ae6"   # pinned upstream commit
WHEELHOUSE="${ELUVO_WHEELHOUSE:-$CACHE/wheelhouse}"
PATCH="$HERE/avatar-patch"

mkdir -p "$CACHE"
[ -d "$SRC/.git" ] || git clone https://github.com/stone-shi-org/avatar-service "$SRC"
git -C "$SRC" cat-file -e "$AVATAR_SERVICE_SHA^{commit}" 2>/dev/null \
  || git -C "$SRC" fetch -q origin "$AVATAR_SERVICE_SHA" 2>/dev/null || git -C "$SRC" fetch -q origin
git -C "$SRC" checkout -q -f "$AVATAR_SERVICE_SHA"
git -C "$SRC" clean -fdq

cp "$PATCH/Dockerfile"           "$SRC/Dockerfile"
cp "$PATCH/engines.py"           "$SRC/avatar_service/engines.py"
cp "$PATCH/entrypoint.sh"        "$SRC/scripts/entrypoint.sh"
cp "$PATCH/download_models.sh"   "$SRC/scripts/download_models.sh"
cp "$PATCH/patch_ditto_trt10.py" "$SRC/scripts/patch_ditto_trt10.py"
python3 "$PATCH/patch_ice_servers.py" "$SRC"
python3 "$PATCH/patch_pose_gain.py" "$SRC"
python3 "$PATCH/patch_tts_speed.py" "$SRC"
python3 "$PATCH/patch_flush_pause.py" "$SRC"     # these three in this order: each builds on the one before
python3 "$PATCH/patch_stream_linger.py" "$SRC"
python3 "$PATCH/patch_boundary_fade.py" "$SRC"
cp "$PATCH"/test_*.py "$SRC/tests/"

echo "==> wheelhouse $WHEELHOUSE"
bash "$PATCH/fetch-wheels.sh" "$WHEELHOUSE" "${WHEELHOUSE_PROGRESS:-/dev/stderr}" \
  "$PATCH/wheels-trt.txt" "$PATCH/wheels-deps.txt" "$PATCH/debs-cuda.txt"

echo "==> building eluvo-avatar:blackwell from avatar-service ${AVATAR_SERVICE_SHA:0:7} (Kokoro cu128 base, TensorRT 10.13)"
DOCKER_BUILDKIT=1 docker build --progress=plain --build-context wheels="$WHEELHOUSE" \
  --build-arg GIT_SHA="${AVATAR_SERVICE_SHA:0:7}-blackwell" -t eluvo-avatar:blackwell "$SRC"
echo "==> done. Models (once): bash $SRC/scripts/download_models.sh $HERE/models"
