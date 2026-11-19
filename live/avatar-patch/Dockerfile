# Blackwell (sm_120) build of avatar-service. Replaces the upstream Dockerfile (applied by live/build-avatar.sh).
#
# Why this differs from upstream:
#  - upstream: CUDA 12.1 + TensorRT 8.6.1. TensorRT 8.6 cannot target sm_120, so none of its engines run on an
#    RTX 50-series card. Here: CUDA 12.8, torch 2.8 (cu128) and TensorRT 10.13.3.
#  - the shipped TensorRT 8.6 engines and the 8.6 grid-sample plugin are useless on TensorRT 10, so every engine is
#    rebuilt from ONNX on first start (patched avatar_service/engines.py) and the grid-sample 3D plugin is compiled
#    from source here against TensorRT 10 with sm_120 added.
#  - the runtime base is the Kokoro GPU image (see below), so nothing from Docker Hub is needed.

ARG KOKORO_BASE=ghcr.io/remsky/kokoro-fastapi-gpu@sha256:9af56c4aecc3ee152da9919f6b7f58db38d363f43a9bdb4fbb4cf07a35824264
ARG TRT_VERSION=10.13.3.9
ARG TRT_OSS_TAG=v10.13.3
ARG GSP_REF=f964750b8ce8d5453251a4036572d471a4c395e1

# ---- runtime -------------------------------------------------------------------------------------------
# Base = the Kokoro GPU image already pulled for the TTS service (Ubuntu 24.04, Python 3.12 uv-venv at /app/.venv,
# torch 2.8.0+cu128 with bundled cuDNN 9.10). Sharing its layers avoids a second 4 GB torch download and ~9 GB of
# disk. COUPLING: this image depends on that exact Kokoro digest; bump both together.
FROM ${KOKORO_BASE}
ARG TRT_VERSION
ARG TRT_OSS_TAG
ARG GSP_REF
ARG DITTO_REPO=https://github.com/antgroup/ditto-talkinghead.git
ARG DITTO_REF=c3e47eee2e626500017a0556b470d6d4182f85e8
ARG GIT_SHA=unknown

USER root
ENV DEBIAN_FRONTEND=noninteractive PIP_NO_CACHE_DIR=1 PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH= HOME=/root

RUN apt-get update \
 && apt-get install -y --no-install-recommends git build-essential libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/* \
 && python -m ensurepip --upgrade

# torch / numpy come from the base. NOTHING Python is downloaded during the build: every wheel (TensorRT's libs wheel
# alone is 3.1 GB) comes from a pre-fetched, hash-verified wheelhouse passed as the `wheels` build context
# (live/build-avatar.sh fills it with live/avatar-patch/fetch-wheels.sh). Single connections to PyPI stall on this
# line, so a pip download inside the build loses the whole step. The tensorrt-cu12 sdist is a thin wrapper; with its
# two submodules already installed from the wheelhouse it builds offline (--no-build-isolation, `wheel` from /wheels).
# cuda-python 12.8: Ditto uses the legacy `from cuda import cuda, cudart, nvrtc` API.
ARG PIP_OFFLINE="--no-index --find-links /wheels"
RUN --mount=type=bind,from=wheels,target=/wheels \
    python -m pip install ${PIP_OFFLINE} --only-binary :all: wheel \
      "tensorrt_cu12_libs==${TRT_VERSION}" "tensorrt_cu12_bindings==${TRT_VERSION}" \
 && python -m pip install ${PIP_OFFLINE} --no-build-isolation "tensorrt-cu12==${TRT_VERSION}" \
 && python -m pip install ${PIP_OFFLINE} --only-binary :all: \
      "cuda-python==12.8.0" polygraphy colored \
      librosa==0.11.0 tqdm filetype imageio imageio-ffmpeg \
      opencv-python-headless==4.10.0.84 scikit-image cython \
 && python -c "import importlib.metadata as m; print('tensorrt', m.version('tensorrt_cu12'))"

COPY scripts/patch_ditto_trt10.py /tmp/patch_ditto_trt10.py
RUN git clone --filter=blob:none "$DITTO_REPO" /opt/ditto \
 && git -C /opt/ditto checkout -q "$DITTO_REF" \
 && rm -rf /opt/ditto/.git /opt/ditto/example \
 && python /tmp/patch_ditto_trt10.py /opt/ditto \
 && cd /opt/ditto && python -c "import core.utils.blend"   # pre-build the pyximport extension (~/.pyxbld)

# Grid-sample 3D TensorRT plugin: the shipped .so is built for TensorRT 8.6. Compile the upstream source against
# TensorRT 10 headers with sm_120 added. nvcc 12.8 comes as .debs from NVIDIA's ubuntu2404 repo and cmake as a wheel,
# both from the wheelhouse (live/avatar-patch/debs-cuda.txt, wheels-deps.txt); the pip nvcc wheel has no nvcc binary.
# The toolchain is removed again in the same layer. Sources come from GitHub (fast on this line).
RUN --mount=type=bind,from=wheels,target=/wheels \
    dpkg -i /wheels/cuda-cccl-12-8_*.deb /wheels/cuda-crt-12-8_*.deb /wheels/cuda-nvvm-12-8_*.deb \
            /wheels/cuda-nvcc-12-8_*.deb /wheels/cuda-driver-dev-12-8_*.deb /wheels/cuda-cudart-dev-12-8_*.deb \
 && python -m pip install ${PIP_OFFLINE} --only-binary :all: cmake==3.31.6 \
 && TRTLIB="$(python -c 'import tensorrt_libs,os;print(os.path.dirname(tensorrt_libs.__file__))')" \
 && ln -sf "$TRTLIB/libnvinfer.so.10" "$TRTLIB/libnvinfer.so" \
 && git clone -q --depth 1 --branch "${TRT_OSS_TAG}" --filter=blob:none --sparse https://github.com/NVIDIA/TensorRT.git /tmp/trt-oss \
 && git -C /tmp/trt-oss sparse-checkout set include \
 && git clone -q https://github.com/SeanWangJS/grid-sample3d-trt-plugin.git /tmp/gsp \
 && git -C /tmp/gsp checkout -q "${GSP_REF}" \
 && sed -i 's/"70;80;86;89"/"80;86;89;120"/; /add_subdirectory(test)/d; /enable_testing()/d' /tmp/gsp/CMakeLists.txt \
 && cmake -S /tmp/gsp -B /tmp/gsp/build -DCMAKE_BUILD_TYPE=Release \
      -DCMAKE_CUDA_COMPILER=/usr/local/cuda-12.8/bin/nvcc \
      -DCMAKE_CXX_FLAGS="-I/tmp/trt-oss/include -Wno-deprecated-declarations" \
      -DCMAKE_SHARED_LINKER_FLAGS="-L$TRTLIB" \
 && cmake --build /tmp/gsp/build -j"$(nproc)" \
 && mkdir -p /opt/trt10 && cp /tmp/gsp/build/libgrid_sample_3d_plugin.so /opt/trt10/ \
 && rm -rf /tmp/gsp /tmp/trt-oss \
 && python -m pip uninstall -y cmake \
 && dpkg --purge cuda-nvcc-12-8 cuda-nvvm-12-8 cuda-crt-12-8 cuda-cudart-dev-12-8 cuda-driver-dev-12-8 cuda-cccl-12-8

WORKDIR /app
RUN rm -rf /app/* 
COPY requirements.txt .
RUN --mount=type=bind,from=wheels,target=/wheels python -m pip install ${PIP_OFFLINE} --only-binary :all: -r requirements.txt
COPY avatar_service ./avatar_service
COPY scripts ./scripts
COPY tests ./tests
RUN chmod +x scripts/*.sh && echo "$GIT_SHA" > /app/version.txt

LABEL org.opencontainers.image.source="https://github.com/stone-shi-org/avatar-service" \
      org.opencontainers.image.revision="$GIT_SHA" \
      org.opencontainers.image.licenses="Apache-2.0"

ENV AVATAR_MODELS_DIR=/models AVATAR_DATA_DIR=/data DITTO_DIR=/opt/ditto AVATAR_PORT=8000
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=1800s --retries=3 \
  CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('AVATAR_PORT','8000'), timeout=4)"
CMD []
ENTRYPOINT ["/app/scripts/entrypoint.sh"]
