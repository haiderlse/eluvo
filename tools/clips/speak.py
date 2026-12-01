"""Speaks a clip's sentences with a local Kokoro voice and notes when each word is said.

Usage: python -I speak.py <work folder> <voice> <speed> <clip id>...
Reads <work folder>/beats-<id>.json (written by make.mjs), writes voice-<id>.wav and timeline-<id>.json there.
Needs kokoro, soundfile and numpy (a virtual environment is enough; nothing leaves the computer).
espeak-ng keeps its data path in a 160-character buffer: when the path is longer, put a short link named `esd` to
espeakng_loader's espeak-ng-data in the work folder, and it is used.
"""
import json
import os
import re
import sys
from pathlib import Path

WORK = Path(sys.argv[1]).resolve()
VOICE = sys.argv[2]
SPEED = float(sys.argv[3])
os.chdir(WORK)
if (WORK / 'esd').exists():
    import espeakng_loader  # noqa: E402

    espeakng_loader.get_data_path = lambda: 'esd'

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from kokoro import KPipeline  # noqa: E402

SR = 24000
LEAD_IN = 0.35
TAIL = 0.5


def norm(text):
    return re.sub(r'[^0-9a-z]', '', text.lower())


def trim(audio, level=0.004):
    """Index range of the audio above a quiet level, with a little air kept on each side."""
    loud = np.nonzero(np.abs(audio) > level)[0]
    if loud.size == 0:
        return 0, len(audio)
    pad = int(0.04 * SR)
    return max(0, loud[0] - pad), min(len(audio), loud[-1] + pad)


def align(display, tokens, speech_end):
    """Gives each shown word the start and end of the spoken tokens that make it up."""
    words = [{'w': w, 'n': norm(w), 's': None, 'e': None} for w in display.split(' ')]
    i, rest, start, last = 0, words[0]['n'] if words else '', None, None
    for tok in tokens:
        n = norm(tok['t'])
        if not n or i >= len(words) or not rest.startswith(n):
            continue
        if start is None:
            start = tok['s']
        rest, last = rest[len(n):], tok['e']
        if rest == '':
            words[i]['s'], words[i]['e'] = start, last
            i, start = i + 1, None
            rest = words[i]['n'] if i < len(words) else ''
    if i < len(words):
        raise SystemExit('could not align "%s" at word %d' % (display, i))
    prev = 0.0
    for w in words:  # a token that came back without a time takes the place after the word before
        w['s'] = prev if w['s'] is None else w['s']
        w['e'] = w['s'] + 0.2 if w['e'] is None else w['e']
        w['e'] = min(max(w['e'], w['s']), speech_end)
        w['s'] = min(w['s'], w['e'])
        prev = w['e']
    return words


def speak(pipe, text):
    audio, tokens, offset = [], [], 0.0
    for result in pipe(text, voice=VOICE, speed=SPEED):
        chunk = result.audio.numpy() if hasattr(result.audio, 'numpy') else np.asarray(result.audio)
        for t in (result.tokens or []):
            s = None if t.start_ts is None else offset + t.start_ts
            e = None if t.end_ts is None else offset + t.end_ts
            tokens.append({'t': t.text, 's': s, 'e': e})
        audio.append(chunk)
        offset += len(chunk) / SR
    return np.concatenate(audio), tokens


def one(pipe, clip):
    beats = json.loads((WORK / ('beats-%s.json' % clip)).read_text(encoding='utf8'))
    parts, now, out = [np.zeros(int(LEAD_IN * SR), dtype=np.float32)], LEAD_IN, []
    for n, b in enumerate(beats):
        audio, tokens = speak(pipe, b['say'])
        a, z = trim(audio)
        cut = a / SR
        tokens = [{'t': t['t'], 's': None if t['s'] is None else max(0.0, t['s'] - cut),
                   'e': None if t['e'] is None else max(0.0, t['e'] - cut)} for t in tokens]
        audio = audio[a:z].astype(np.float32)
        length = len(audio) / SR
        words = align(b['text'], tokens, length)
        out.append({'line': b['line'], 'text': b['text'], 'own': bool(b.get('own')),
                    'times': [[round(now + w['s'], 2), round(now + w['e'], 2)] for w in words]})
        parts.append(audio)
        now += length
        # the last sentence is followed by a short tail, unless the voice must wait there for the person's own words
        gap = b['gap'] if n < len(beats) - 1 or b.get('own') else TAIL
        parts.append(np.zeros(int(gap * SR), dtype=np.float32))
        now += gap
    voice = np.concatenate(parts)
    sf.write(WORK / ('voice-%s.wav' % clip), voice, SR)
    timeline = {'voice': VOICE, 'speed': SPEED, 'seconds': round(len(voice) / SR, 2), 'parts': out}
    (WORK / ('timeline-%s.json' % clip)).write_text(json.dumps(timeline, ensure_ascii=False), encoding='utf8')
    print(clip, timeline['seconds'], 'seconds,', len(out), 'sentences')


def main():
    pipe = KPipeline(lang_code='a' if VOICE.startswith('a') else 'b', repo_id='hexgrad/Kokoro-82M')
    for clip in sys.argv[4:]:
        one(pipe, clip)


if __name__ == '__main__':
    main()
