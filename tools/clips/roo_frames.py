"""Makes the kangaroo guide's pictures for the app from the owner's Gemini pictures (13 December 2026).

Usage: python3 -I tools/clips/roo_frames.py <her picture folder>    (from the repository's top folder)

Her folder holds the pictures named in her picture list (~/Downloads/kangaroo-pictures). Writes:
  journey/img/roo/<frame>.webp   the whole kangaroo, cut out, every frame on the same ground line and at the same size,
                                 for the greeting (journey/guide.mjs): rest, blink, wave-a, wave-b, crouch, air, land
  journey/img/guide.webp         the whole kangaroo at rest (the drawing a screen shows before it moves)
  journey/img/guide-face.webp    the face in the small circle beside the guide's words
  tools/clips/roo/face-*.webp    the talking faces the clip maker (roo_clip.py) draws from
The pictures were made in two goes, and Gemini drew the second go bigger: each go is scaled by its own standing
picture so the kangaroo is one size throughout.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

SRC = Path(sys.argv[1]).expanduser()
OUT = Path('journey/img/roo')
TALK = Path('tools/clips/roo')
HEIGHT = 360            # each whole-kangaroo frame: twice the 180 pixels it is shown at
FIRST = {'rest': 'mouth-rest', 'blink': 'eyes-shut', 'wave-a': 'wave-left', 'wave-b': 'wave-right', 'land': 'hop-land'}
SECOND = {'crouch': 'hop-crouch', 'air': 'hop-air'}   # drawn with pose-still, bigger
HEAD = {'crouch': 0.89, 'air': 1.08}   # Gemini drew the head a little bigger (crouch) or smaller (air): matched by eye
FACES = ['mm', 'ah', 'ee', 'oh', 'ff', 'blink']


def cut(path):
    """The picture as RGBA with its plain background taken away (the background is near white and low in colour)."""
    im = np.asarray(Image.open(path).convert('RGB').resize((864, 1152), Image.LANCZOS), dtype=float)
    edge = np.concatenate([im[:, :80], im[:, -80:]], axis=1)
    bg = np.median(edge, axis=1, keepdims=True)
    dist = np.sqrt(((im - bg) ** 2).sum(2))
    mx, mn = im.max(2), im.min(2)
    sat = (mx - mn) / np.maximum(mx, 1)
    lab, _ = ndimage.label((dist < 34) & (sat < 0.12))
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    back = np.isin(lab, list(border))
    body, k = ndimage.label(~back)
    sizes = ndimage.sum(np.ones_like(body), body, range(1, k + 1))
    keep = ndimage.binary_fill_holes(body == (1 + int(np.argmax(sizes))))
    alpha = Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.3))
    rgba = Image.fromarray(im.astype(np.uint8)).convert('RGBA')
    rgba.putalpha(alpha)
    return rgba


def box(rgba):
    a = np.asarray(rgba)[:, :, 3] > 128
    ys, xs = np.nonzero(a)
    return xs.min(), ys.min(), xs.max(), ys.max()


def placed(groups):
    """Every frame on one canvas: the same scale for a go, feet of the standing pictures on one ground line."""
    frames, boxes = {}, {}
    for scale_by, names in groups:
        ref = cut(SRC / (scale_by + '.png'))
        x0, y0, x1, y1 = box(ref)
        for key, name in names.items():
            frames[key] = (cut(SRC / (name + '.png')), (y1 - y0), ((x0 + x1) / 2, y1))
    tall = frames['rest'][1]
    out = {}
    for key, (rgba, ref_h, (cx, ground)) in frames.items():
        s = tall / ref_h * HEAD.get(key, 1)
        im = rgba.resize((round(rgba.width * s), round(rgba.height * s)), Image.LANCZOS)
        out[key] = (im, cx * s, ground * s)
    # one canvas that holds every frame, the ground line and the middle of the standing body shared
    canvas_w = round(tall * 0.78)
    canvas_h = round(tall * 1.22)
    ground_y = round(tall * 1.12)
    done = {}
    for key, (im, cx, gy) in out.items():
        c = Image.new('RGBA', (canvas_w, canvas_h), (0, 0, 0, 0))
        c.alpha_composite(im, (round(canvas_w / 2 - cx), round(ground_y - gy)))
        done[key] = c
    bx = [box(c) for c in done.values()]
    crop = (min(b[0] for b in bx) - 4, min(b[1] for b in bx) - 4, max(b[2] for b in bx) + 4, max(b[3] for b in bx) + 4)
    return {k: c.crop(crop) for k, c in done.items()}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    TALK.mkdir(parents=True, exist_ok=True)
    frames = placed([('mouth-rest', FIRST), ('pose-still', SECOND)])
    for key, c in frames.items():
        w = round(c.width * HEIGHT / c.height)
        c.resize((w, HEIGHT), Image.LANCZOS).save(OUT / (key + '.webp'), quality=82, method=6)
    rest = frames['rest']
    rest.resize((round(rest.width * 520 / rest.height), 520), Image.LANCZOS).save('journey/img/guide.webp', quality=82, method=6)
    face = Image.open(SRC / 'face-mm.png').convert('RGB')
    s = face.width
    face.crop((round(s * 0.2), round(s * 0.18), round(s * 0.8), round(s * 0.78))).resize((128, 128), Image.LANCZOS).save('journey/img/guide-face.webp', quality=85, method=6)
    for f in FACES:
        Image.open(SRC / ('face-' + f + '.png')).convert('RGB').resize((512, 512), Image.LANCZOS).save(TALK / ('face-' + f + '.webp'), quality=88, method=6)
    print({k: (round(c.width * HEIGHT / c.height), HEIGHT) for k, c in frames.items()})


if __name__ == '__main__':
    main()
