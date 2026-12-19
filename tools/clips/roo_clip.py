"""Records the kangaroo guide saying a clip's sentences: Emma's voice (Kokoro bf_emma, the owner's choice of 13 December
2026) from the Kokoro server on this computer, and the kangaroo's face moving with it. Nothing leaves the computer.

Usage, from the repository's top folder, after `node tools/clips/make.mjs beats <work folder> <clip…>`:
  python3 tools/clips/roo_clip.py <work folder> <speed> <clip id>...
Writes voice-<id>.wav, film-<id>.avi and timeline-<id>.json in the work folder, as tools/clips/kim.py does, so that
`node tools/clips/make.mjs data <work folder> <clip…>` makes the app's files from them.

The face: tools/clips/roo/face-*.webp (made by roo_frames.py from her pictures), all drawn in the same place. The
mouth of the closed face (mm) is swapped for the shape of the letter being said, from the word times the voice gives;
it closes when the voice is quiet. The eyes blink now and then, and the head moves a little while it talks.
"""
import base64
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

import cv2
import numpy as np
import soundfile as sf
from PIL import Image

WORK = Path(sys.argv[1]).resolve()
SPEED = float(sys.argv[2])
VOICE = 'bf_emma'
KOKORO = 'http://127.0.0.1:8880/dev/captioned_speech'
FACES = Path(__file__).resolve().parent / 'roo'
SR = 24000
FPS = 25
SIZE = 360
LEAD_IN = 0.35
TAIL = 0.5
# where her mouth and eyes are in the 512 pixel faces (found by comparing the faces with each other)
MOUTH = ((260, 342), (84, 62))
EYES = [((200, 242), (38, 52)), ((313, 242), (38, 52))]
SHAPE = {**{c: 'ah' for c in 'a'}, **{c: 'ee' for c in 'eiy'}, **{c: 'oh' for c in 'ouw'},
         **{c: 'mm' for c in 'mbp'}, **{c: 'ff' for c in 'fv'}}


NUMBERS = dict(enumerate('zero one two three four five six seven eight nine ten eleven twelve'.split()))


def norm(text):
    """A word as letters only; a number as the voice says it (1 is \"one\")."""
    word = re.sub(r'[^0-9a-z]', '', text.lower())
    return NUMBERS.get(int(word), word) if word.isdigit() else word


def trim(audio, level=0.004):
    loud = np.nonzero(np.abs(audio) > level)[0]
    if loud.size == 0:
        return 0, len(audio)
    pad = int(0.04 * SR)
    return max(0, loud[0] - pad), min(len(audio), loud[-1] + pad)


def align(display, tokens, speech_end):
    """Each shown word gets the start and end of the spoken words that make it up (as speak.py does)."""
    words = [{'w': w, 'n': norm(w), 's': None, 'e': None} for w in display.split(' ')]
    i, rest, start = 0, words[0]['n'] if words else '', None
    for tok in tokens:
        n = norm(tok['t'])
        if not n or i >= len(words) or not rest.startswith(n):
            continue
        if start is None:
            start = tok['s']
        rest = rest[len(n):]
        if rest == '':
            words[i]['s'], words[i]['e'] = start, tok['e']
            i, start = i + 1, None
            rest = words[i]['n'] if i < len(words) else ''
    if i < len(words):
        raise SystemExit('could not align "%s" at word %d' % (display, i))
    for w in words:
        w['e'] = min(max(w['e'], w['s']), speech_end)
        w['s'] = min(w['s'], w['e'])
    return words


def speak(text):
    body = json.dumps({'model': 'kokoro', 'input': text, 'voice': VOICE, 'speed': SPEED, 'response_format': 'wav',
                       'stream': False, 'return_timestamps': True}).encode('utf8')
    req = urllib.request.Request(KOKORO, body, {'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as r:
        got = json.load(r)
    audio, rate = sf.read(io.BytesIO(base64.b64decode(got['audio'])), dtype='float32')
    if rate != SR:
        raise SystemExit('the voice came back at %d, not %d' % (rate, SR))
    tokens = [{'t': t['word'], 's': t['start_time'], 'e': t['end_time']} for t in got['timestamps']]
    return audio, tokens


def record(clip):
    beats = json.loads((WORK / ('beats-%s.json' % clip)).read_text(encoding='utf8'))
    parts, now, out, said = [np.zeros(int(LEAD_IN * SR), dtype=np.float32)], LEAD_IN, [], []
    for n, b in enumerate(beats):
        audio, tokens = speak(b['say'])
        a, z = trim(audio)
        cut = a / SR
        tokens = [{**t, 's': max(0.0, t['s'] - cut), 'e': max(0.0, t['e'] - cut)} for t in tokens]
        audio = audio[a:z]
        words = align(b['text'], tokens, len(audio) / SR)
        out.append({'line': b['line'], 'text': b['text'], 'own': bool(b.get('own')),
                    'times': [[round(now + w['s'], 2), round(now + w['e'], 2)] for w in words]})
        said += [(now + w['s'], now + w['e'], w['n']) for w in words]
        parts.append(audio)
        now += len(audio) / SR
        gap = b['gap'] if n < len(beats) - 1 or b.get('own') else TAIL
        parts.append(np.zeros(int(gap * SR), dtype=np.float32))
        now += gap
    voice = np.concatenate(parts)
    sf.write(WORK / ('voice-%s.wav' % clip), voice, SR)
    return voice, said, out


def mask(shape, ellipses, feather):
    m = np.zeros(shape, np.float32)
    for (c, r) in ellipses:
        cv2.ellipse(m, c, r, 0, 0, 360, 1.0, -1)
    return cv2.GaussianBlur(m, (0, 0), feather)[:, :, None]


def shapes_for(voice, said, frames):
    """The mouth shape for each frame: the letter being said, closed when the voice is quiet."""
    hop = SR // FPS
    loud = np.array([np.sqrt(np.mean(voice[i * hop:(i + 1) * hop] ** 2)) for i in range(frames)])
    quiet = 0.12 * np.percentile(loud[loud > 0], 95)
    out, last = [], 'mm'
    for f in range(frames):
        t = (f + 0.5) / FPS
        word = next((w for w in said if w[0] <= t < w[1]), None)
        if word is None or loud[f] < quiet or not word[2]:
            out.append('mm')
            last = 'mm'
            continue
        letters = word[2]
        ch = letters[min(len(letters) - 1, int((t - word[0]) / max(word[1] - word[0], 1e-3) * len(letters)))]
        # a letter with no shape of its own (t, n, s, r…) keeps the vowel before it, half open after a closed mouth
        shape = SHAPE.get(ch, last if last != 'mm' else 'oh')
        out.append(shape)
        last = shape
    return out, loud


def film(clip, voice, said):
    faces = {k: np.asarray(Image.open(FACES / ('face-%s.webp' % k)).convert('RGB'), np.float32) for k in ('mm', 'ah', 'ee', 'oh', 'ff', 'blink')}
    mouth_m = mask((512, 512), [MOUTH], 9)
    eyes_m = mask((512, 512), EYES, 7)
    frames = int(np.ceil(len(voice) / SR * FPS))
    shapes, loud = shapes_for(voice, said, frames)
    rng = np.random.default_rng(7)
    blinks, t = set(), 1.2
    while t < frames / FPS:
        start = int(t * FPS)
        blinks.update({start, start + 1, start + 2})
        t += rng.uniform(2.6, 4.6)
    level = loud / max(loud.max(), 1e-6)
    out = cv2.VideoWriter(str(WORK / ('film-%s.avi' % clip)), cv2.VideoWriter_fourcc(*'MJPG'), FPS, (SIZE, SIZE))
    for f in range(frames):
        img = faces['mm'] * (1 - mouth_m) + faces[shapes[f]] * mouth_m
        if f in blinks:
            img = img * (1 - eyes_m) + faces['blink'] * eyes_m
        # breathing, and a small nod with the voice
        t = f / FPS
        scale = 1.0 + 0.006 * np.sin(2 * np.pi * t / 3.2)
        dy = -3.0 * float(np.convolve(level, np.ones(5) / 5, 'same')[f])
        m = cv2.getRotationMatrix2D((256, 300), 0.8 * np.sin(2 * np.pi * t / 5.5), scale)
        m[1, 2] += dy
        img = cv2.warpAffine(img, m, (512, 512), borderMode=cv2.BORDER_REPLICATE)
        img = cv2.resize(img, (SIZE, SIZE), interpolation=cv2.INTER_AREA)
        out.write(cv2.cvtColor(np.clip(img, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR))
    out.release()
    return frames


def main():
    for clip in sys.argv[3:]:
        voice, said, parts = record(clip)
        film(clip, voice, said)
        seconds = round(len(voice) / SR, 2)
        (WORK / ('timeline-%s.json' % clip)).write_text(json.dumps(
            {'voice': VOICE, 'speaker': 'roo', 'speed': SPEED, 'film': True, 'cut': 0, 'seconds': seconds, 'parts': parts},
            ensure_ascii=False), encoding='utf8')
        print(clip, seconds, 'seconds,', len(parts), 'sentences', flush=True)


if __name__ == '__main__':
    main()
