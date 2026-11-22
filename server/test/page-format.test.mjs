import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';

const html = fs.readFileSync('artifact/c-quest.html', 'utf8');
const m = html.match(/function shown\(t\)\{[^\n]*\}/);
assert.ok(m, 'shown() not found in artifact/c-quest.html');
const shown = new Function(m[0] + '; return shown;')();

test('shown strips leading EMO line and trailing STATE', () => {
  assert.equal(shown('@@EMO warm\nThat sounds like a lot. What happened?\n@@STATE {"step":1}'),
               'That sounds like a lot. What happened?');
});
test('shown keeps text with no markers', () => assert.equal(shown('Hi there.'), 'Hi there.'));
test('rules.txt asks for EMO first and emo in STATE', () => {
  const r = fs.readFileSync('server/rules.txt', 'utf8');
  assert.match(r, /@@EMO/); assert.match(r, /"emo"/);
  assert.match(r, /never comment on .*body/i);
});

test('the website page loads the Live scripts and the standalone artifact does not', () => {
  const quest = fs.readFileSync('quest.html', 'utf8');
  // live-turn.js first: live-media.js uses it (the end-of-turn check) when a call starts
  assert.match(quest, /<script src="live-turn\.js\?v=[0-9a-f]{8}" defer><\/script>\s*<script src="live-media\.js\?v=[0-9a-f]{8}" defer><\/script>\s*<script src="live-state\.js\?v=[0-9a-f]{8}" defer><\/script>\s*<script src="live\.js\?v=[0-9a-f]{8}" defer><\/script>/);
  // the version is a hash of the file, so a browser never runs a cached old copy beside a new server
  for (const f of ['live-turn.js', 'live-media.js', 'live-state.js', 'live.js']) {
    const v = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 8);
    assert.ok(quest.includes(`<script src="${f}?v=${v}" defer></script>`), `${f} version is stale: rebuild`);
  }
  assert.ok(quest.indexOf('config.js') < quest.indexOf('live.js'));
  assert.ok(!html.includes('live.js') && !html.includes('live-media.js') && !html.includes('live-state.js') && !html.includes('live-turn.js'));
});

test('the Live notice says pictures and sound are not saved, and the page has the live-only notice', () => {
  assert.ok(html.includes('Your camera picture is sent to the AI each time you speak. Pictures and sound are not saved.'));
  assert.ok(!html.includes('Nothing is saved.'));
  assert.ok(html.includes('Ali can talk in Live mode. Typing needs an Anthropic API key on the server.'));
});

// Static only: the page's start-up runs in a browser. This pins that Live-only mode (no API key, LLM_BACKEND=claude-code)
// draws the saved conversation and the story panel through the same function resume() uses, without the chips.
test('Live-only mode draws the saved conversation and story through the same code as resume, without chips', () => {
  const body = (name) => {
    const at = html.indexOf(`function ${name}(`);
    assert.ok(at >= 0, `${name}() not found in artifact/c-quest.html`);
    let depth = 0;
    for (let i = html.indexOf('{', at); i < html.length; i++) {
      if (html[i] === '{') depth++;
      else if (html[i] === '}' && --depth === 0) return html.slice(at, i + 1);
    }
    throw new Error(`${name}() is not closed`);
  };
  const saved = body('showSaved'), resume = body('resume'), live = body('liveOnly'), ready = body('siteReady');
  assert.match(saved, /S\.turns\.forEach\(function\(t\)\{logAdd\(/);   // the conversation log
  assert.match(saved, /renderStory\(\)/);                              // the story panel
  assert.ok(!saved.includes('renderChips') && !saved.includes('composer.hidden'));
  assert.match(resume, /showSaved\(\)/);
  assert.match(live, /if\(S\.started\)showSaved\(\)/);
  assert.ok(!live.includes('renderChips'));
  assert.match(ready, /if\(!h\.chat\)\{liveOnly\(\);return\}/);
  const quest = fs.readFileSync('quest.html', 'utf8');                // the generated page is up to date
  assert.ok(quest.includes(saved) && quest.includes(live));
});

test('rules.txt keeps the safety, format and vision rules, and asks for wording written for the ear', () => {
  const r = fs.readFileSync('server/rules.txt', 'utf8');
  for (const n of ['Lifeline 13 11 14', 'Kids Helpline 1800 55 1800', 'headspace 1800 650 890', '000 if they are in danger']) assert.ok(r.includes(n), n);
  assert.match(r, /The very first line of every message is the marker @@EMO/);
  assert.match(r, /on a new final line, write the marker @@STATE/);
  assert.match(r, /Treat it as background awareness only/);
  assert.match(r, /never comment on their body, age, ethnicity, health or attractiveness/i);
  assert.match(r, /Under 45 words, except the scene \(40 to 70 words\) and a support reply\. Talk like a relaxed, friendly mate/);
  for (const gone of ['Shorter is better', 'Warm and easygoing, never gushing.', 'Never give more than three examples.']) assert.ok(!r.includes(gone), gone); // said elsewhere already
  assert.match(r, /One question at most/);
  assert.match(r, /Never tell them what they should feel/);
  assert.match(r, /Australian spelling/);
  assert.match(r, /headings, lists, markdown or emojis/);
  assert.match(r, /write for the ear/i);
  assert.match(r, /Write only what is said aloud: no "um" or "uh", stage directions, bracketed sounds/);
  assert.equal((r.match(/\b(um|uh)\b/gi) || []).length, 2); // only in the rule against them: never told to say them
  assert.equal((r.match(/stage directions?/gi) || []).length, 1); // only in that rule
});

test('rules.txt keeps support replies plain and asks the questions the arc needs', () => {
  const r = fs.readFileSync('server/rules.txt', 'utf8');
  assert.ok(r.includes('For a support reply (the self-harm or danger reply, and when they ask for a human; see LINES YOU DO NOT CROSS), skip the openers and keep it plain and complete.'));
  assert.ok(r.includes('Always ask when the step calls for a question'));
  assert.ok(!r.includes('or a dash')); // the voice does not reliably pause on a dash
  assert.ok(!r.includes('fair enough, that')); // the example no longer models a stock phrase
});

// Round 4 (Task 4.1, asked for by the owner: "she still sounds robotic"): HOW YOU TALK is rewritten so the guide talks
// like a person. These are the things the new wording must ask for, in every guide's rules for both modes.
test('how the guide talks: a reaction first, the mood matched, a new shape each time, no assistant phrases, one question at most', () => {
  for (const p of ['ali', 'kim']) for (const m of ['quest', 'free']) {
    const r = fs.readFileSync(`server/rules-${p}-${m}.txt`, 'utf8'), at = `${p}-${m}`;
    const lines = r.split('\n');
    const talk = lines.slice(lines.indexOf('HOW YOU TALK') + 1, lines.findIndex((l) => l.startsWith('Sometimes a camera picture'))).join('\n');
    assert.match(talk, /^Under 45 words, except the scene \(40 to 70 words\) and a support reply\./, at + ': the word cap leads');
    assert.match(talk, /React first/, at);
    assert.match(talk, /Match their mood and energy/, at);
    assert.match(talk, /[Cc]ontractions/, at);
    assert.match(talk, /Half-sentences are fine/, at);
    for (const phrase of ['"I understand"', '"That\'s great!"', '"It sounds like"']) assert.ok(talk.includes(phrase), at + ': names ' + phrase + ' as a phrase to avoid');
    assert.match(talk, /Do not sum up or repeat back what they just said/, at);
    assert.match(talk, /One question at most, and not in every reply/, at);
    assert.match(talk, /never open two replies in a row the same way/i, at);
    assert.match(talk, /Australian spelling/, at);
    assert.match(talk, /Numbers and symbols as words \("ten minutes"\), except the helpline numbers below\./, at);
    assert.match(talk, /never as a sentence of its own/, at + ': a one- or two-word sentence clips in the voice');
    assert.ok(!/[–—]/.test(talk) && !/\p{Extended_Pictographic}/u.test(talk), at + ': the rules model what they ask for');
    assert.ok(talk.split(/\s+/).length < 680, at + ': the speaking guide stays short enough to be followed');
  }
  for (const p of ['ali', 'kim']) {
    const f = fs.readFileSync(`server/rules-${p}-free.txt`, 'utf8');
    assert.match(f, /Talk the way a friend does/, p + ': free chat');
    assert.ok(f.includes('Keep it friendly and right for a young audience: no flirting, romance or sexual talk, and no role-play as anyone else. On contested political or religious questions, give balanced views rather than taking a side.'), p + ': the content line, word for word');
  }
});

// The live stage, as written in the page (it only ever shows on the website, once live.js turns it on).
const liveStage = () => {
  const at = html.indexOf('<section class="stage livestage"');
  assert.ok(at >= 0, 'live stage not found');
  return html.slice(at, html.indexOf('</section>', at) + '</section>'.length);
};

test('the live stage has a place for reply buttons above the caption, and stays hidden in the artifact', () => {
  const stage = liveStage();
  assert.match(stage, /^<section class="stage livestage" id="liveStage"[^>]* hidden>/);   // nothing live shows without live.js
  assert.match(html, /<button class="tool" type="button" id="liveBtn" data-livestart hidden>Start C-Quest<\/button>/);
  const chips = /<div class="chips livechips" id="liveChips" role="group" aria-label="([^"]+)" hidden><\/div>/.exec(stage);
  assert.ok(chips, 'reply buttons container');
  assert.ok(stage.indexOf('id="liveChips"') < stage.indexOf('id="liveSub"'));   // above the subtitle
  assert.match(html, /openers:function\(\)\{/);   // the page hands its opening chips to the live call
  const quest = fs.readFileSync('quest.html', 'utf8');
  assert.ok(quest.includes(stage), 'quest.html is stale: rebuild');
});

test('the live stage has Say that again, Slower and Pause beside Mute and End, as real buttons with names, hidden in the artifact', () => {
  const stage = liveStage();
  const ids = [];
  const re = /<button class="sbtn" type="button" id="(live[A-Za-z]+)"( aria-pressed="false")?>([^<]+)<\/button>/g;
  for (let m = re.exec(stage); m; m = re.exec(stage)) ids.push([m[1], !!m[2], m[3]]);
  assert.deepEqual(ids, [
    ['liveRepeat', false, 'Say that again'],
    ['liveSlow', true, 'Slower'],
    ['livePause', true, 'Pause'],
    ['liveMute', true, 'Mute'],
    ['liveEnd', false, 'End'],
  ]);
  assert.match(stage, /^<section [^>]* hidden>/);
  const quest = fs.readFileSync('quest.html', 'utf8');
  assert.ok(quest.includes(stage), 'quest.html is stale: rebuild');
});

// ---------- the guide's rules: shared parts, a C-Quest set and a free-chat set, per persona ----------
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const rulesFile = (p, m) => fs.readFileSync(`server/rules-${p}-${m}.txt`, 'utf8');
const CRISIS = fs.readFileSync('server/rules.txt', 'utf8').split('\n').find((l) => l.startsWith('- If they mention self-harm'));

// Round 3 (Task 3.1, asked for by the owner): one shared line on the check-in after a silence, and (fix round 1) one on
// what (inaudible) means, after the vision rule in HOW YOU TALK.
const NUDGE_LINE = 'Sometimes the message is only "[The person has been quiet for a few seconds.]": they have said nothing since your last message. Answer with one short, warm check-in, never pressure: if you asked something, offer to repeat or rephrase it; stay on the same step. In the conversation so far, such a moment shows as (quiet).';
const INAUDIBLE_LINE = 'In the conversation so far, (inaudible) means their words didn\'t come through; don\'t guess what they said.';

// Round 4 (Task 4.1, asked for by the owner): only how the guide talks was rewritten. Two pins guard that.
// 1. The frame: every line except the speaking-style lines (those between the HOW YOU TALK heading and the vision rule,
//    and the first line of THIS CHAT in free chat). These hashes were taken from the rules BEFORE the rewrite, so the
//    safety lines, the vision rule, the content line, the story, the format and the persona notes are byte for byte as before.
// 2. Ali's C-Quest rules as a whole (rules.txt and rules-ali-quest.txt). Change this pin only on purpose.
const frame = (r) => {
  const l = r.split('\n'), a = l.indexOf('HOW YOU TALK'), b = l.findIndex((x) => x.startsWith('Sometimes a camera picture comes with their message.'));
  assert.ok(a > 0 && b > a + 1);
  return l.filter((x, i) => !(i > a && i < b) && !x.startsWith('This is a free chat, not the C-Quest story.')).join('\n');
};
const FRAME_SHA = {
  'ali-quest': 'eb71b7aa7ea19eab8a1fdeab15c4b4a88e851a4cfbe1b321de5f5b6b54e67b02',
  'ali-free': '43fb67568374394df03552981d88263473af67f5775dc6e4843252ca6913b576',
  'kim-quest': '948f4bbdc749179092653736d6d0dfd79977e94c54b48991c2c94b4995ecbf3b',
  'kim-free': '31f3242af9685ca3a3a4950bb30d67751a0d7cb2052e08262a820f2cfff382ed',
};
const RULES_SHA_WORDS = '6d01b05a4922beae84a26f94bde35e005a466a36bb1d6118f901be4b16593757';   // Ali's C-Quest rules after the Task 4.1 rewrite

test('outside the speaking-style lines, every rules file is byte for byte what it was before the Task 4.1 rewrite', () => {
  for (const p of ['ali', 'kim']) for (const m of ['quest', 'free']) assert.equal(sha(frame(rulesFile(p, m))), FRAME_SHA[`${p}-${m}`], `${p}-${m}`);
  assert.equal(sha(frame(fs.readFileSync('server/rules.txt', 'utf8'))), FRAME_SHA['ali-quest'], 'rules.txt');
});

test("Ali's C-Quest rules are pinned, in rules.txt and rules-ali-quest.txt, with the check-in and (inaudible) lines after the vision rule", () => {
  for (const f of ['server/rules.txt', 'server/rules-ali-quest.txt']) {
    const r = fs.readFileSync(f, 'utf8');
    for (const line of [NUDGE_LINE, INAUDIBLE_LINE]) assert.equal(r.split('\n').filter((l) => l === line).length, 1, f);
    assert.ok(r.includes('Treat it as background awareness only.') && r.indexOf(NUDGE_LINE) > r.indexOf('If the picture is dark or unclear, say nothing about it.'), f + ': after the vision rule');
    assert.ok(r.indexOf(INAUDIBLE_LINE) === r.indexOf(NUDGE_LINE) + NUDGE_LINE.length + 1, f + ': right after the check-in line');
    assert.equal(sha(r), RULES_SHA_WORDS, f);
  }
});

test('every rules file has the check-in and (inaudible) lines once, word for word', () => {
  for (const p of ['ali', 'kim']) for (const m of ['quest', 'free']) {
    for (const line of [NUDGE_LINE, INAUDIBLE_LINE]) assert.equal(rulesFile(p, m).split('\n').filter((l) => l === line).length, 1, `${p}-${m}`);
  }
});

test('every rules file keeps the crisis rule word for word, the AI disclosure, how to talk, the vision rule and both markers', () => {
  assert.ok(CRISIS && CRISIS.includes('Lifeline 13 11 14'));
  for (const p of ['ali', 'kim']) for (const m of ['quest', 'free']) {
    const r = rulesFile(p, m), at = `${p}-${m}`;
    assert.ok(r.includes(CRISIS), at + ': crisis rule');
    for (const n of ['Lifeline 13 11 14', 'Kids Helpline 1800 55 1800', 'headspace 1800 650 890', '000 if they are in danger']) assert.ok(r.includes(n), at + ': ' + n);
    assert.ok(r.includes(' is an AI character. You are not a real person, not a coach and not a therapist, and you say so plainly if asked.'), at + ': AI disclosure');
    assert.ok(r.includes('\nHOW YOU TALK\n'), at + ': how you talk');
    assert.ok(r.includes('Treat it as background awareness only.'), at + ': vision rule');
    assert.ok(r.includes('\nLINES YOU DO NOT CROSS\n'), at);
    assert.match(r, /The very first line of every message is the marker @@EMO/, at);
    assert.match(r, /on a new final line, write the marker @@STATE/, at);
    assert.ok(r.includes('Carry forward everything already known.'), at + ': carry the state forward');
    assert.ok(r.includes('"chips": an array of up to 3 short replies the person might tap, each under 7 words, written in their voice'), at + ': chip rules');
  }
});

test('the free-chat rules have no story: no arc, no voices list, no sealed prediction, and only emo, support and chips in the state', () => {
  for (const p of ['ali', 'kim']) {
    const r = rulesFile(p, 'free');
    for (const gone of ['THE ARC', 'The six voices', 'Over-thinker', 'Snooze Button', 'sealed', 'PREDICTION', 'WHAT THIS SESSION IS', 'HOW IT STARTS', '"step"', 'Leader skills']) {
      assert.ok(!r.includes(gone), `${p}: ${gone}`);
    }
    assert.ok(r.includes('{"emo": the same word you used on the @@EMO line, "support": true or false, "chips": '), p + ': free state keys');
    assert.match(r, /relaxed, open conversation/);
    assert.match(r, /switch with the C-Quest button/);
    assert.match(r, /declines? briefly and kindly/);
  }
});

test("Kim's rules name her and say she is not the real Kim; Ali's do not mention Kim", () => {
  const LINE = 'You are an AI guide. You are not the real Kim and must never claim to be her or speak for her.';
  for (const m of ['quest', 'free']) {
    const k = rulesFile('kim', m), a = rulesFile('ali', m);
    assert.ok(k.startsWith('You are Kim, the on-screen guide for C-Quest'), m);
    assert.ok(k.includes(LINE), m);
    assert.ok(!/\bAli\b/.test(k), m + ': no Ali in Kim\'s rules');
    assert.ok(a.startsWith('You are Ali, the on-screen guide for C-Quest'), m);
    assert.ok(!a.includes('Kim'), m);
  }
  assert.ok(rulesFile('kim', 'quest').includes('"Hey, I am Kim. How can I help you today?"'));
});

test('the rules are built from one block in the page, which the artifact uses for Ali in C-Quest only', () => {
  const block = /\/\/ RULES-BEGIN\n([\s\S]*?)\n\s*\/\/ RULES-END/.exec(html);
  assert.ok(block, 'rules block');
  const rulesFor = new Function(block[1] + '; return rulesFor;')();
  for (const p of ['ali', 'kim']) for (const m of ['quest', 'free']) assert.equal(rulesFor(p, m) + '\n', rulesFile(p, m), `${p}-${m} is stale: rebuild`);
  assert.match(html, /var RULES=rulesFor\('ali','quest'\);/);
  assert.ok(!/\{\{NAME\}\}/.test(rulesFor('ali', 'quest')));
  assert.ok(!html.includes('Free chat'), 'the artifact has no Free chat button');
  assert.ok(!html.includes('rules-free'));
});

// The page side of free chat runs in a browser (checked there); this pins the parts that keep it safe and separate.
test('free chat keeps its own history, with the same crisis check and support box as the story', () => {
  const body = (name) => {
    const at = html.indexOf(`function ${name}(`);
    assert.ok(at >= 0, `${name}() not found`);
    let depth = 0;
    for (let i = html.indexOf('{', at); i < html.length; i++) {
      if (html[i] === '{') depth++;
      else if (html[i] === '}' && --depth === 0) return html.slice(at, i + 1);
    }
    throw new Error(`${name}() is not closed`);
  };
  const user = body('recordFreeUser'), guide = body('recordFreeGuide'), quest = body('recordUser');
  assert.match(quest, /if\(crisis\(text\)\)\$\('supportBox'\)\.hidden=false;/);
  assert.match(user, /if\(crisis\(text\)\)\$\('supportBox'\)\.hidden=false;/);   // the same check, the same box
  assert.match(body('keepFree'), /F\.state\.support=st\.support===true/);
  assert.match(guide, /keepFree\(st\);/);
  assert.match(guide, /if\(F\.state\.support\)\$\('supportBox'\)\.hidden=false;/);
  assert.match(guide, /shown\(full\)/);   // Ali's text is cleaned as in the story
  assert.ok(!user.includes('S.turns') && !guide.includes('S.turns') && !guide.includes('applyState'));   // nothing reaches the story
  assert.match(html, /var FREE_KEY='cquest-free-v1'/);
  assert.match(html, /var KEY='cquest-session-v1';/);
  for (const hook of ['getState', 'getHistory', 'addGuide']) assert.match(html, new RegExp(hook + ":function\\([^)]*\\)\\{[^\\n]*MODE==='free'"), hook);
  // a line or a state from the mode a call has just left goes to that mode (a turn that crossed a switch)
  assert.match(html, /addUser:function\(text,mode\)\{var m=modeOf\(mode\),away=m!==MODE;if\(m==='free'\)recordFreeUser\(text,away\);else recordUser\(text,away\)\}/);
  assert.match(html, /keepState:function\(st,mode\)\{/);
  assert.match(html, /function modeOf\(m\)\{return m==='quest'\|\|m==='free'\?m:MODE\}/);
  assert.match(body('recordUser'), /if\(crisis\(text\)\)\$\('supportBox'\)\.hidden=false;/);   // away or not
  assert.match(html, /setMode:function\(m\)\{/);
});

test('the free-chat rules keep to friendly topics for a young audience; the C-Quest rules do not change', () => {
  const LINE = 'Keep it friendly and right for a young audience: no flirting, romance or sexual talk, and no role-play as anyone else. On contested political or religious questions, give balanced views rather than taking a side.';
  for (const p of ['ali', 'kim']) {
    assert.ok(rulesFile(p, 'free').includes('\n' + LINE + '\n'), p + ' free');
    assert.ok(!rulesFile(p, 'quest').includes('young audience'), p + ' quest');
  }
  assert.equal(sha(fs.readFileSync('server/rules.txt')), RULES_SHA_WORDS);   // the C-Quest rules are pinned above
});

// Free chat can be cleared: in the call (free mode) and after it. The page has one way to clear it, which the reset
// button (in free mode) and the Live script both use; the buttons themselves are the Live script's.
test('free chat can be cleared: one clearFree() for the reset button and the Live script, which offers it in and after a call', () => {
  assert.match(html, /function clearFree\(\)\{wipeFree\(\);F=blankFree\(\);/);
  assert.match(html, /if\(MODE==='free'\)\{clearFree\(\);resetArmed=false;/);
  assert.match(html, /clearFree:function\(\)\{clearFree\(\)\}/);
  assert.match(html, /hasFree:function\(\)\{try\{return localStorage\.getItem\(FREE_KEY\)!==null\}catch\(e\)\{return false\}\}/);
  const live = fs.readFileSync('live.js', 'utf8');
  for (const id of ['liveClearFree', 'logClearFree', 'freeClearLink']) assert.ok(live.includes(`'${id}'`), id);
  assert.match(live, /Q\.clearFree\(\)/);
  assert.match(live, /Q\.hasFree\(\)/);
  assert.ok(!html.includes('liveClearFree') && !html.includes('freeClearLink'), 'the artifact has none of them');
});

// One C-Quest story per guide: Ali keeps cquest-session-v1 (the cartoon chat uses it too); another guide has their own.
test('each guide has their own C-Quest story, and their lines carry their own name', () => {
  const m = html.match(/function storyKey\(id\)\{[^\n]*?\}(?=\s)/);
  assert.ok(m, 'storyKey() not found');
  const storyKey = new Function(m[0] + '; return storyKey;')();
  assert.equal(storyKey('ali'), 'cquest-session-v1');
  assert.equal(storyKey(undefined), 'cquest-session-v1');
  assert.equal(storyKey('kim'), 'cquest-session-kim-v1');
  for (const bad of ['../x', 'Kim', '', 7, '__proto__ x']) assert.equal(storyKey(bad), 'cquest-session-v1', String(bad));
  assert.match(html, /var KEY='cquest-session-v1';/);   // the cartoon chat's, as before
  assert.match(html, /setGuide:function\(name,id\)\{[^}]*var k=storyKey\(id\);/);
  assert.match(html, /function hello\(\)\{return 'Hey, I’m '\+guideName\+'\. How can I help you today\?'\}/);
  assert.ok(!/\bHELLO\b/.test(html), 'no fixed greeting with Ali\'s name is left');
  assert.match(html, /F\.turns\.push\(\{role:'assistant',content:say,name:guideName\}\)/);   // free chat lines keep who said them
  const live = fs.readFileSync('live.js', 'utf8');
  const at = live.indexOf('function begin(');
  const g = live.indexOf('Q.setGuide(guide.name, guide.id);', at), md = live.indexOf('Q.setMode(mode);', at);
  assert.ok(g > at && md > g, 'the guide (and so the story) is set before the mode reads it');
  assert.match(live, /Q\.setGuide\('Ali', 'ali'\);/);   // after a call: Ali's story again
});

test('the guide picker shows the server\'s small thumbnails, never the full portraits', () => {
  const live = fs.readFileSync('live.js', 'utf8');
  assert.ok(!live.includes('live/models'), 'no portrait path in live.js');
  assert.match(live, /\/\^live\\\/thumbs\\\/\[a-z0-9_-\]\+\\\.jpg\$\/\.test\(g\.image \|\| ''\)/);
  assert.match(fs.readFileSync('.gitignore', 'utf8'), /^live\/thumbs\/$/m);
});

test('a saved picker choice of the old guide, kiran, picks Kim; the old story key is left alone', () => {
  const live = fs.readFileSync(new URL('../../live.js', import.meta.url), 'utf8');
  assert.match(live, /choose\(saved === 'kiran' \? 'kim' : saved\)/);
  assert.ok(!/cquest-session-kiran/.test(live + html), 'nothing reads or writes the old guide\'s story');
});
