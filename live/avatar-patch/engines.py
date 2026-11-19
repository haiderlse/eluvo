"""GPU-specific TensorRT engines for Ditto (Blackwell / TensorRT 10 variant).

Upstream copies Ditto's shipped TensorRT 8.6 engines and rebuilds only two of them. TensorRT 8.6 cannot target
sm_120 (RTX 50-series), so here EVERY engine is built from Ditto's ONNX files with TensorRT 10. The result is cached
per (compute capability, TensorRT version) in the data volume. Build settings follow Ditto's own
`scripts/cvt_onnx_to_trt.py` (Apache-2.0, antgroup/ditto-talkinghead) minus the hardware-compatibility level.
"""
from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
import time

log = logging.getLogger("avatar.engines")

# engine file (as named in Ditto's cfg pkl) -> (onnx name, fp16, optimisation level)
ENGINES = {
    "insightface_det_fp16.engine": ("insightface_det", True, 3),
    "landmark106_fp16.engine": ("landmark106", True, 3),
    "landmark203_fp16.engine": ("landmark203", True, 3),
    "blaze_face_fp16.engine": ("blaze_face", True, 3),
    "face_mesh_fp16.engine": ("face_mesh", True, 3),
    "appearance_extractor_fp16.engine": ("appearance_extractor", True, 3),
    "motion_extractor_fp32.engine": ("motion_extractor", False, 3),
    "stitch_network_fp16.engine": ("stitch_network", True, 3),
    "hubert_fp32.engine": ("hubert", False, 3),
    "lmdm_v0.4_hubert_fp32.engine": ("lmdm_v0.4_hubert", False, 3),
    # per-frame hot spots: the slow, thorough search
    "decoder_fp16.engine": ("decoder", True, 5),
    "warp_network_fp16.engine": ("warp_network", True, 5),
}
NEEDS_PLUGIN = {"warp_network"}
# dynamic-shape profiles (min, opt, max), as in Ditto's converter
PROFILES = {"hubert": {"input_values": ((1, 3240), (1, 6480), (1, 12960))}}
PLUGIN_PATHS = ("/opt/trt10/libgrid_sample_3d_plugin.so",)
MARKER = "engines.json"


def _gpu_key() -> tuple[str, str]:
    import tensorrt as trt
    import torch
    major, minor = torch.cuda.get_device_capability(0)
    return f"sm{major}{minor}-trt{trt.__version__}", torch.cuda.get_device_name(0)


def _plugin_path() -> str:
    for p in PLUGIN_PATHS:
        if os.path.isfile(p):
            return p
    raise FileNotFoundError(f"TensorRT 10 grid-sample plugin not found in {PLUGIN_PATHS}")


def _build(onnx_path: str, engine_path: str, plugin: str | None, fp16: bool = True, level: int = 3) -> None:
    import tensorrt as trt
    logger = trt.Logger(trt.Logger.WARNING)
    trt.init_libnvinfer_plugins(logger, "")
    builder = trt.Builder(logger)
    if plugin:
        builder.get_plugin_registry().load_library(plugin)
    network = builder.create_network(0)   # TensorRT 10: always explicit batch
    parser = trt.OnnxParser(network, logger)
    if not parser.parse_from_file(onnx_path):
        errs = "; ".join(str(parser.get_error(i)) for i in range(parser.num_errors))
        raise RuntimeError(f"ONNX parse failed for {onnx_path}: {errs}")
    config = builder.create_builder_config()
    config.builder_optimization_level = level
    name = os.path.basename(onnx_path)[:-5]
    profile = builder.create_optimization_profile()
    dynamic = False
    for i in range(network.num_inputs):
        t = network.get_input(i)
        if any(d < 0 for d in t.shape):
            dynamic = True
            if t.name in PROFILES.get(name, {}):
                lo, opt, hi = PROFILES[name][t.name]
            else:   # polygraphy's default for an unspecified dynamic dim is 1
                lo = opt = hi = tuple(1 if d < 0 else d for d in t.shape)
            profile.set_shape(t.name, lo, opt, hi)
    if dynamic:
        config.add_optimization_profile(profile)
    if fp16:
        config.set_flag(trt.BuilderFlag.FP16)
    if plugin:
        # grid-sample plugin layers must stay fp32 (same as Ditto's converter)
        config.set_flag(getattr(trt.BuilderFlag, "OBEY_PRECISION_CONSTRAINTS",
                                getattr(trt.BuilderFlag, "PREFER_PRECISION_CONSTRAINTS", None)))
        skip = {"SHAPE", "ASSERTION", "SHUFFLE", "IDENTITY", "CONSTANT", "CONCATENATION", "GATHER", "SLICE",
                "CONDITION", "CONDITIONAL_INPUT", "CONDITIONAL_OUTPUT", "FILL", "NON_ZERO", "ONE_HOT"}
        for i in range(network.num_layers):
            layer = network.get_layer(i)
            if str(layer.type)[10:] not in skip and "GridSample" in layer.name:
                layer.precision = trt.float32
        config.plugins_to_serialize = [plugin]
    blob = builder.build_serialized_network(network, config)
    if blob is None:
        raise RuntimeError(f"TensorRT build failed for {onnx_path}")
    tmp = engine_path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(blob)
    os.replace(tmp, engine_path)


def _build_isolated(onnx_path: str, engine_path: str, plugin: str | None, fp16: bool, level: int,
                    attempts: int = 3) -> None:
    """Build in a fresh process, with retries (a CUDA error in one tactic poisons the whole context)."""
    for i in range(1, attempts + 1):
        cmd = [sys.executable, "-m", "avatar_service.engines", onnx_path, engine_path, plugin or "",
               "1" if fp16 else "0", str(level)]
        rc = subprocess.run(cmd).returncode
        if rc == 0 and os.path.isfile(engine_path):
            return
        log.warning("engine build attempt %d/%d failed (rc=%s) for %s", i, attempts, rc, os.path.basename(onnx_path))
    raise RuntimeError(f"TensorRT build failed {attempts} times for {onnx_path}")


def ensure_engines(ditto_models: str, data_dir: str, native: bool = True) -> str:
    """Return a Ditto `data_root` with every engine; build the missing ones from ONNX (once per GPU type)."""
    onnx = os.path.join(ditto_models, "ditto_onnx")
    key, gpu = _gpu_key()
    out = os.path.join(data_dir, "engines", key)
    marker = os.path.join(out, MARKER)
    if os.path.isfile(marker):
        log.info("using cached engines %s (%s)", out, gpu)
        return out
    os.makedirs(out, exist_ok=True)
    built = {}
    for engine, (name, fp16, level) in ENGINES.items():
        target, stamp = os.path.join(out, engine), os.path.join(out, engine + ".native")
        if os.path.isfile(stamp) and os.path.isfile(target):
            continue   # finished by an earlier (interrupted) start
        t = time.time()
        log.info("building %s engine for %s (takes minutes, once per GPU type)", name, gpu)
        plugin = _plugin_path() if name in NEEDS_PLUGIN else None
        _build_isolated(os.path.join(onnx, f"{name}.onnx"), target, plugin, fp16, level)
        open(stamp, "w").close()
        built[name] = round(time.time() - t, 1)
        log.info("built %s in %.0f s", engine, built[name])
    with open(marker, "w") as f:
        json.dump({"gpu": gpu, "key": key, "built_sec": built, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}, f)
    return out


if __name__ == "__main__":  # python -m avatar_service.engines ONNX ENGINE PLUGIN FP16 LEVEL  (used by _build_isolated)
    logging.basicConfig(level=logging.INFO)
    a = sys.argv
    _build(a[1], a[2], a[3] or None, a[4] == "1", int(a[5]))
