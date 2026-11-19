#!/usr/bin/env bash
# Download the Ditto model files the service needs into a host folder that is then mounted at /models.
#
#   scripts/download_models.sh /path/to/avatar-models
#
# Fetches only what the TensorRT online pipeline uses (~2.2 GB, Blackwell variant): ditto_cfg/ and the ONNX graphs.
# No shipped TensorRT 8.6 engines: every engine is built from ONNX with TensorRT 10 on the first start.
# Uses a local `hf` CLI if present, otherwise a throwaway python:3.11-slim container.
set -euo pipefail
DEST="${1:?usage: $0 <model-dir>}"
REPO=digital-avatar/ditto-talkinghead
REV="${DITTO_MODELS_REV:-e4a2f60328ee7c32af585ac4b3cce299e4c8e254}"
mkdir -p "$DEST/ditto" "$DEST/avatars"
INCLUDE=(LICENSE README.md "ditto_cfg/v0.4_hubert_cfg_trt_online.pkl" "ditto_cfg/v0.4_hubert_cfg_trt.pkl"
         "ditto_onnx/decoder.onnx" "ditto_onnx/warp_network.onnx" "ditto_onnx/hubert.onnx"
         "ditto_onnx/lmdm_v0.4_hubert.onnx" "ditto_onnx/motion_extractor.onnx" "ditto_onnx/appearance_extractor.onnx"
         "ditto_onnx/stitch_network.onnx" "ditto_onnx/insightface_det.onnx" "ditto_onnx/landmark106.onnx"
         "ditto_onnx/landmark203.onnx" "ditto_onnx/blaze_face.onnx" "ditto_onnx/face_mesh.onnx")
INC=(--include "${INCLUDE[@]}")   # current hf CLI: --include takes all patterns (a repeated flag keeps only the last)
if command -v hf >/dev/null 2>&1; then
  hf download "$REPO" --revision "$REV" --local-dir "$DEST/ditto" "${INC[@]}"
else
  DEST_ABS="$(cd "$DEST" && pwd)"
  docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$DEST_ABS/ditto:/out" python:3.11-slim sh -c \
    'repo="$0"; rev="$1"; shift; pip -q install --user "huggingface_hub[hf_xet]>=0.34" >/dev/null 2>&1 && \
     /tmp/.local/bin/hf download "$repo" --revision "$rev" --local-dir /out "$@"' \
    "$REPO" "$REV" "${INC[@]}"
fi
rm -rf "$DEST/ditto/.cache"
echo "Ditto models in $DEST/ditto ($(du -sh "$DEST/ditto" | cut -f1)). Now add portraits to $DEST/avatars/ (see README)."
