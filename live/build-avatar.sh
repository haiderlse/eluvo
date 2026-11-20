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
#    out of speaking), patch_handover.py (the head moves continuously between speaking, idle and gestures; a
#    thinking look; word endings never trimmed), with their tests (test_*.py, copied into the clone's tests/).
#    The patch chain then runs a second time and must change nothing (each patch is idempotent), or the build stops.
# 3. Checks the wheelhouse (every Python wheel, the TensorRT wheels and the nvcc .debs the build needs, hash-verified).
#    An incomplete one stops the build, unless ELUVO_FETCH_WHEELS=1: then live/avatar-patch/fetch-wheels.sh fills it
#    (aria2c, 16 IPv4 connections per file, about 3.4 GB; first-time setup, see live/README.md).
# 4. Builds with the wheelhouse as the `wheels` build context, so the build itself downloads no Python package.
#
# Env: ELUVO_CACHE (default ~/.cache/eluvo), ELUVO_WHEELHOUSE (default $ELUVO_CACHE/wheelhouse; about 3.4 GB),
#      ELUVO_FETCH_WHEELS=1 (download what the wheelhouse lacks), WHEELHOUSE_PROGRESS (progress log, default stderr).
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
patch_chain() {
  python3 "$PATCH/patch_ice_servers.py" "$SRC"
  python3 "$PATCH/patch_pose_gain.py" "$SRC"
  python3 "$PATCH/patch_tts_speed.py" "$SRC"
  python3 "$PATCH/patch_flush_pause.py" "$SRC"     # these three in this order: each builds on the one before
  python3 "$PATCH/patch_stream_linger.py" "$SRC"
  python3 "$PATCH/patch_boundary_fade.py" "$SRC"
  python3 "$PATCH/patch_handover.py" "$SRC"       # after patch_boundary_fade.py: builds on its easing
}
patch_chain
once="$(git -C "$SRC" diff | sha256sum)"
patch_chain >/dev/null                            # idempotent: a second run must be a no-op
[ "$(git -C "$SRC" diff | sha256sum)" = "$once" ] || { echo "ERROR: the patch chain is not idempotent (a second run changed $SRC)" >&2; exit 1; }
echo "==> patch chain applied; a second run changed nothing"
cp "$PATCH"/test_*.py "$SRC/tests/"

LISTS=("$PATCH/wheels-trt.txt" "$PATCH/wheels-deps.txt" "$PATCH/debs-cuda.txt")
# files of the lists that are not in the wheelhouse, complete and hash-verified (same test as fetch-wheels.sh)
wheelhouse_missing() {
  cat "${LISTS[@]}" | grep -v '^[[:space:]]*#' | awk 'NF>=2 {n=$1; sub(/.*\//,"",n); print n, $2}' |
  while read -r name sha; do
    f="$WHEELHOUSE/$name" c="$WHEELHOUSE/.verified/$name"
    if [ -f "$f" ] && [ ! -e "$f.aria2" ]; then
      [ -f "$c" ] && [ "$(cat "$c")" = "$sha $(stat -c '%s %Y' "$f")" ] && continue
      echo "$sha  $f" | sha256sum -c --status 2>/dev/null && continue
    fi
    echo "$name"
  done
}
echo "==> wheelhouse $(readlink -f "$WHEELHOUSE" 2>/dev/null || echo "$WHEELHOUSE")"
missing="$(wheelhouse_missing)"
if [ -n "$missing" ]; then
  if [ "${ELUVO_FETCH_WHEELS:-0}" != 1 ]; then
    echo "ERROR: the wheelhouse is incomplete: $(echo "$missing" | wc -l) file(s) missing or unverified, e.g. $(echo "$missing" | head -1)." >&2
    echo "       Point ELUVO_WHEELHOUSE at a complete one, or set ELUVO_FETCH_WHEELS=1 to download them (about 3.4 GB;" >&2
    echo "       first-time setup, live/README.md)." >&2
    exit 1
  fi
  bash "$PATCH/fetch-wheels.sh" "$WHEELHOUSE" "${WHEELHOUSE_PROGRESS:-/dev/stderr}" "${LISTS[@]}"
fi

echo "==> building eluvo-avatar:blackwell from avatar-service ${AVATAR_SERVICE_SHA:0:7} (Kokoro cu128 base, TensorRT 10.13)"
DOCKER_BUILDKIT=1 docker build --progress=plain --build-context wheels="$WHEELHOUSE" \
  --build-arg GIT_SHA="${AVATAR_SERVICE_SHA:0:7}-blackwell" -t eluvo-avatar:blackwell "$SRC"
echo "==> done. Models (once): bash $SRC/scripts/download_models.sh $HERE/models"
