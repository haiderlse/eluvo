"""Patch Ditto (antgroup/ditto-talkinghead) for TensorRT 10. Run at image build: python patch_ditto_trt10.py /opt/ditto

Ditto's TRTWrapper never loads the grid-sample 3D plugin; it relied on its TensorRT 8.6 engines carrying it. A
TensorRT 10 engine that is not version-compatible does not embed plugin code, so the plugin creator must be
registered (by loading the library) before the warp_network engine is deserialized. DITTO_TRT_PLUGINS
(colon-separated paths) overrides the default /opt/trt10/libgrid_sample_3d_plugin.so.
"""
import os
import sys

path = os.path.join(sys.argv[1], "core", "utils", "tensorrt_utils.py")
src = open(path).read()
anchor = 'trt.init_libnvinfer_plugins(logger, "")\n'
if src.count(anchor) != 1:
    sys.exit(f"{path}: anchor not found once; Ditto changed upstream, review the patch")
src = src.replace(anchor, anchor + (
    'for _plugin in os.environ.get("DITTO_TRT_PLUGINS", "/opt/trt10/libgrid_sample_3d_plugin.so").split(":"):\n'
    '    if _plugin and os.path.isfile(_plugin):\n'
    '        ctypes.CDLL(_plugin)\n'))
open(path, "w").write(src)
print("patched", path)
