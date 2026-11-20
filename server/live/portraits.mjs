// The guide picker's small face pictures. The avatar service's portraits (live/models/avatars/<image>, 1280x720) stay
// private; at start-up the server makes a 160 px square JPEG of each guide's face from them with ffmpeg, kept beside
// the site in live/thumbs/ (gitignored, like the portraits). A guide whose thumbnail cannot be made shows no picture.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const THUMB_PX = 160;
// The face sits in the middle of the portrait, near the top: a square 58% of its height, 6% from the top.
const CROP = 'crop=ih*0.58:ih*0.58:(iw-ih*0.58)/2:ih*0.06';

export function thumbArgs(src, out) {
  return ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vf', `${CROP},scale=${THUMB_PX}:${THUMB_PX}`, '-frames:v', '1', '-q:v', '4', out];
}

const ffmpeg = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore', timeout: 20_000 });

// avatars: { id: { image } } (live/avatars.json); ids: the guides to make one for; from: the portraits' folder; to: the
// thumbnails' folder. A thumbnail newer than its portrait is kept. Returns { id: true } for each one there now.
export function makeThumbs({ avatars, ids, from, to, run = ffmpeg }) {
  const made = {};
  for (const id of ids) {
    const image = avatars[id]?.image;
    if (!image) continue;
    const src = path.join(from, image), out = path.join(to, `${id}.jpg`);
    const tmp = path.join(to, `.${id}.${process.pid}.jpg`);
    try {
      const since = fs.statSync(src).mtimeMs;
      if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= since) {
        made[id] = true;
        continue;
      }
      fs.mkdirSync(to, { recursive: true });
      const r = run('ffmpeg', thumbArgs(src, tmp));
      if (r?.status === 0 && fs.existsSync(tmp)) {
        fs.renameSync(tmp, out); // whole, or not at all: a page never gets half a picture
        made[id] = true;
      }
    } catch { /* no portrait, or no ffmpeg */ }
    try { fs.rmSync(tmp, { force: true }); } catch { /* gone */ }
  }
  return made;
}

// A JPEG's width and height (its first frame header), or null.
export function jpegSize(buf) {
  if (!Buffer.isBuffer(buf) || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
