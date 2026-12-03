"""Says short lines in the clips' voice (the server plan, part 4). Started by server/voice/speaker.mjs and kept running.

Usage: python say.py <voice> <speed>   (server/voice/speaker.mjs runs it with the voice folder's own Python)
In, one line of JSON at a time:  {"id": 1, "text": "To help customers in a busy cafe."}
Out: {"ready": true} once the voice is loaded; then for each line {"id": 1, "bytes": N} followed by N bytes of WAV
(mono, 24 kHz, 16 bit), or {"id": 1, "error": "failed"}.
Nothing is written to disk and nothing is printed of what was said. Needs kokoro and numpy (a virtual environment is
enough; nothing leaves the computer). espeak-ng keeps its data path in a 160-character buffer: when the folder this
runs in holds a short link named `esd` to espeakng_loader's espeak-ng-data, it is used (as tools/clips/speak.py does).
"""
import io
import json
import os
import sys
import wave

VOICE = sys.argv[1] if len(sys.argv) > 1 else 'bf_emma'
SPEED = float(sys.argv[2]) if len(sys.argv) > 2 else 0.9
SR = 24000
MOST_SECONDS = 40

# Nothing a library prints may land among the answers: the answers get a pipe of their own (a copy of the one we were
# given), and what was "standard output" for everything else, C libraries included, is pointed at standard error.
out = os.fdopen(os.dup(1), 'wb')
os.dup2(2, 1)
sys.stdout = sys.stderr

if os.path.exists('esd'):
    import espeakng_loader  # noqa: E402

    espeakng_loader.get_data_path = lambda: 'esd'

import numpy as np  # noqa: E402
from kokoro import KPipeline  # noqa: E402


def tell(obj, sound=b''):
    out.write((json.dumps(obj) + '\n').encode('utf8'))
    out.write(sound)
    out.flush()


def trim(audio, level=0.004):
    loud = np.nonzero(np.abs(audio) > level)[0]
    if loud.size == 0:
        return audio
    pad = int(0.06 * SR)
    return audio[max(0, loud[0] - pad):min(len(audio), loud[-1] + pad)]


def speak(pipe, text):
    parts = []
    for result in pipe(text, voice=VOICE, speed=SPEED):
        chunk = result.audio.numpy() if hasattr(result.audio, 'numpy') else np.asarray(result.audio)
        parts.append(chunk)
    audio = trim(np.concatenate(parts).astype(np.float32))[:MOST_SECONDS * SR]
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype('<i2')
    held = io.BytesIO()
    with wave.open(held, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return held.getvalue()


def main():
    pipe = KPipeline(lang_code='a' if VOICE.startswith('a') else 'b', repo_id='hexgrad/Kokoro-82M')
    tell({'ready': True})
    for line in sys.stdin:
        try:
            asked = json.loads(line)
        except ValueError:
            continue
        try:
            sound = speak(pipe, str(asked['text']))
            tell({'id': asked['id'], 'bytes': len(sound)}, sound)
        except Exception:  # one line it could not say is not a reason to stop
            tell({'id': asked.get('id') if isinstance(asked, dict) else None, 'error': 'failed'})


if __name__ == '__main__':
    main()
