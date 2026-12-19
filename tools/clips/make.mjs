// Makes the opening clips (plans 5 and 6): her opening lines, taken from the journey's own files and never retyped, spoken by a
// local voice, with the time of each word. Three steps, from the repository's top folder:
//   node tools/clips/make.mjs beats <work folder>      what to say, one file per clip
//   python -I tools/clips/speak.py <work folder> bf_emma 0.9 pp vl gl st sb sx iv iw ir cf cp      the voice and the word times
//   node tools/clips/make.mjs data <work folder>       journey/clips/<id>.mp3 (ffmpeg) and journey/clips/data.mjs
// With Kim's face and voice (the owner's decision of 6 December 2026), the middle step is tools/clips/kim.py in place of
// speak.py: it records her from the avatar service on this computer, and data then also writes <id>.mp4 and <id>.webm.
// Name clips after the work folder (… data <work folder> iv cf) to make only those: the others stay as they are recorded.
// The voice is a stand-in: a British woman's (Kokoro's bf_emma), the nearest this computer has to the Australian woman's
// voice the owner asked for on 1 December 2026. Kokoro has no Australian voice; that needs a recording or another maker.
// A clip says only what is the same for everyone. Where her line holds the person's own words (their why, a date), the
// sentence is cut there (OWN), the voice pauses, and the screen shows those words (journey/clip.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { purpose } from '../../journey/content/purpose.mjs';
import { values } from '../../journey/content/values.mjs';
import { goals } from '../../journey/content/goals.mjs';
import { VALS } from '../../journey/content/values-data.mjs';
import { strengths } from '../../journey/content/strengths.mjs';
import { stretches } from '../../journey/content/stretches.mjs';
import { interview } from '../../journey/content/interview.mjs';
import { confidence } from '../../journey/content/confidence.mjs';
import { compass } from '../../journey/content/compass.mjs';
import { CLIPS } from '../../journey/clips/data.mjs';

const [, , what, workArg, ...only] = process.argv;
if (!['beats', 'data'].includes(what) || !workArg) throw new Error('usage: node tools/clips/make.mjs beats|data <work folder> [clip…]');
const work = path.resolve(workArg);

const stepOf = (def, id) => def.steps.find((st) => st.id === id);
const upTo = (line, question) => line.slice(0, line.indexOf(question)).trim();
const nobody = { name: '', now: Date.UTC(2026, 11, 1), created: 0, guide: false, areas: {} };
const glSay = goals.steps[0].say({}, nobody);
// The lines each clip says, as the Watch screen shows them (journey/clip.mjs, watchTexts).
const ALL = {
  pp: purpose.steps[0].say.slice(0, 2),
  vl: [values.steps[0].say[0], values.steps[0].say[1], upTo(values.steps[0].say[2], 'Do you already know your values?'),
    'Three tests for a value that’s really yours', ...VALS.criteria.map(([lead, text], i) => (i + 1) + '. ' + lead + ' ' + text)],
  gl: [glSay[0], upTo(glSay[1], 'Do you already have a goal in mind?')],
  st: strengths.steps[0].say.slice(0, 2),
  sb: [strengths.steps[6].say[0]],
  sx: stretches.steps[0].say.slice(0, 2),
  iv: [stepOf(interview, 'iv.start').say[0]],
  iw: [stepOf(interview, 'iv.whyjob').say[0]],
  ir: [stepOf(interview, 'iv.room').say[0]],
  cf: stepOf(confidence, 'cf.start').say.slice(0, 2),
  cp: [stepOf(confidence, 'cf.proof').say[0]],
  cc: stepOf(compass, 'cc.intro').say,   // said by the kangaroo guide (roo_clip.py), not Kim
};
const unknown = only.filter((id) => !Object.hasOwn(ALL, id));
if (unknown.length) throw new Error('no such clip: ' + unknown.join(', '));
const making = only.length ? only : Object.keys(ALL);
const LINES = ALL;
// A sentence that ends in the person's own words: it is said up to these words, then the voice waits this long.
const OWN = { gl: [{ ends: 'connect you to your why', gap: 3.2 }, { ends: 'study or skills', gap: 2.4, then: 'by around' }] };
// then: her words that lead into theirs in the pause: shown on screen, not said.
const BETWEEN_SENTENCES = 0.45, BETWEEN_LINES = 0.8;
const FACE = 'crop=720:720:300:0,scale=360:360';   // Kim's face in the avatar's 1280 by 720 picture
// Who a filmed clip shows: Kim (kim.py, the avatar's whole picture) or the kangaroo guide (roo_clip.py, its face already)
const SPEAKERS = { kim: { face: FACE, poster: 'kim.jpg' }, roo: { face: 'scale=360:360', poster: 'roo.jpg', who: 'roo' } };

function beatsOf(id) {
  return LINES[id].flatMap((line, n) => {
    const sentences = line.replace(/^\d+\.\s+/, '').split(/(?<=[.?!])\s+/);   // a number before a test is shown, not said
    return sentences.map((sentence, k) => {
      const own = (OWN[id] || []).find((o) => sentence.includes(o.ends));
      const text = own ? sentence.slice(0, sentence.indexOf(own.ends) + own.ends.length) : sentence;
      return { line: n, text, say: /[.?!]$/.test(text) ? text : text + '.', own: Boolean(own), ...(own && own.then ? { then: own.then } : {}), gap: own ? own.gap : k === sentences.length - 1 ? BETWEEN_LINES : BETWEEN_SENTENCES };
    });
  });
}

if (what === 'beats') {
  fs.mkdirSync(work, { recursive: true });
  for (const id of making) fs.writeFileSync(path.join(work, 'beats-' + id + '.json'), JSON.stringify(beatsOf(id), null, 1));
} else {
  const out = path.resolve('journey/clips');
  fs.mkdirSync(out, { recursive: true });
  const clips = {};
  for (const id of Object.keys(LINES)) {
    if (!making.includes(id)) {   // not made this time: kept as recorded
      if (!Object.hasOwn(CLIPS, id)) throw new Error(id + ': never recorded; name it to make it');
      const now = beatsOf(id);
      if (CLIPS[id].parts.length !== now.length || CLIPS[id].parts.some((p, n) => p.text !== now[n].text)) throw new Error(id + ': its recording is not of today’s lines; name it to record it again');
      clips[id] = CLIPS[id];
      continue;
    }
    const t = JSON.parse(fs.readFileSync(path.join(work, 'timeline-' + id + '.json'), 'utf8')), beats = beatsOf(id);
    if (t.parts.length !== beats.length || t.parts.some((p, n) => p.text !== beats[n].text)) throw new Error(id + ': the recording is not of today’s lines; run beats and speak again');
    const ff = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
    const from = t.film ? ['-ss', String(t.cut), '-t', String(t.seconds)] : [];   // a recording of Kim starts when she is asked, a little before her first word
    const voice = [...from, '-i', path.join(work, 'voice-' + id + '.wav')];
    ff(...voice, '-ac', '1', '-ar', '24000', '-b:a', '48k', '-map_metadata', '-1', path.join(out, id + '.mp3'));
    const who = SPEAKERS[t.speaker || 'kim'];
    if (t.film) {
      // her face: the middle of the avatar's picture, small enough for a phone's data; two kinds, for every browser
      const film = [...from, '-i', path.join(work, 'film-' + id + '.avi'), ...voice, '-vf', who.face, '-r', '25', '-ac', '1', '-map_metadata', '-1'];
      ff(...film, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', '27', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', path.join(out, id + '.mp4'));
      ff(...film, '-c:v', 'libvpx-vp9', '-crf', '38', '-b:v', '0', '-c:a', 'libopus', '-b:a', '48k', path.join(out, id + '.webm'));
      if (!fs.existsSync(path.join(out, who.poster))) ff('-ss', String(t.cut), '-i', path.join(work, 'film-' + id + '.avi'), '-frames:v', '1', '-vf', who.face, '-q:v', '5', path.join(out, who.poster));
    }
    clips[id] = { src: 'journey/clips/' + id + '.mp3', ...(t.film ? { video: { mp4: 'journey/clips/' + id + '.mp4', webm: 'journey/clips/' + id + '.webm' }, poster: 'journey/clips/' + who.poster, ...(who.who ? { who: who.who } : {}) } : {}), seconds: t.seconds, parts: t.parts.map((p, n) => ({ line: p.line, text: p.text, times: p.times, ...(p.own ? { own: true } : {}), ...(beats[n].then ? { then: beats[n].then } : {}) })) };
  }
  const body = Object.entries(clips).map(([id, c]) => '  ' + id + ': { src: ' + JSON.stringify(c.src) + (c.video ? ', video: ' + JSON.stringify(c.video) + ', poster: ' + JSON.stringify(c.poster) + (c.who ? ', who: ' + JSON.stringify(c.who) : '') : '') + ', seconds: ' + c.seconds + ', parts: [\n'
    + c.parts.map((p) => '    ' + JSON.stringify(p) + ',').join('\n') + '\n  ] },').join('\n');
  fs.writeFileSync(path.join(out, 'data.mjs'), '// The opening clips: where each sound file is and when each word in it is said (journey/clip.mjs).\n'
    + '// Written by tools/clips/make.mjs from her lines: do not change by hand. Record again when a line it says changes.\n'
    + 'const frozen = (o) => { if (o && typeof o === \'object\') { Object.values(o).forEach(frozen); Object.freeze(o); } return o; };\n\n'
    + 'export const CLIPS = frozen({\n' + body + '\n});\n');
}
