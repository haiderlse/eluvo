// The job tracker (journey/roadmap/tracker.mjs, job.mjs), in the wording of the trial (version 1794966428-ef0b, lines
// 1176 to 1220). The fixture was read against it on 2026-11-25.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, byClass, byTag, fire } from './helpers/fake-dom.mjs';
import { safeLink, newJob, followUp, feedbackAsk } from '../../journey/content/roadmap.mjs';
import { screen, NOW } from './helpers/roadmap-screen.mjs';
import { matches } from './helpers/journey-fixtures.mjs';
import { SAM_AREAS } from './journey-roadmap-kit.test.mjs';

const SAM = { name: 'Sam', now: NOW, created: 1, areas: SAM_AREAS };
const NEW = { name: 'Sam', now: NOW, created: 1, areas: {} };
const day = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const JOBS = [
  { id: 'j6', title: 'Barista', employer: 'Bean There', link: 'https://example.com/ad', status: 'Saved', dates: { Saved: '2026-11-24' } },
  { id: 'j5', title: 'Kitchen hand', employer: 'Cafe Uno', status: 'Applied', dates: { Applied: '2026-11-23' } },
  { id: 'j4', title: 'Front of house', employer: 'The Local', status: 'Applied', dates: { Applied: '2026-11-17' } },
  { id: 'j3', title: 'Bar staff', status: 'Heard back', dates: { Applied: '2026-11-01', 'Heard back': '2026-11-10' } },
  { id: 'j2', title: 'Waiter', status: 'Interview', dates: { Interview: '2026-11-12' } },
  { id: 'j1', title: 'Runner', employer: 'Bistro', status: 'Offer', dates: { Offer: '2026-11-14' } },
  { id: 'j0', title: 'Dish hand', status: 'Not this time', dates: { 'Not this time': '2026-11-05' } },
];
const DOC = { resume: { name: 'Sam Lee' }, plans: { '2026-11': { searches: 2, apps: 3, set: true } }, searches: ['2026-11-23'], tracker: JOBS };
const jobs = (s) => s.answers().tracker || [];
const tap = (node, label) => fire(byTag(node, 'button').find((b) => b.textContent === label), 'click');
// A job is opened from the board as a sheet (plan 7): this opens it (at its stage) and gives the job as drawn there.
const sheetJob = (s) => byClass(s.panel(), 'jr-job')[0];
const card = (s, title) => {
  const open = sheetJob(s);
  if (open && byTag(open, 'b')[0].textContent === title) return open;
  if (open) tap(s.panel(), 'Close');
  const job = jobs(s).find((j) => j.title === title);
  fire(byClass(s.panel(), 'jr-rm-stage').find((b) => b.textContent.startsWith(job.status + ' (')), 'click');
  tap(byClass(s.panel(), 'jr-rm-job').find((c) => byTag(c, 'b')[0].textContent === title), 'Open');
  return sheetJob(s);
};

test('the tracker for Sam (a job at each stage) matches rm.tracker.sam.txt', () => {
  matches('rm.tracker.sam.txt', screen('tracker', DOC, SAM).text());
});

test('her three stats, with the plan\'s targets when there are any', () => {
  const stats = (s) => byClass(s.panel(), 'jr-stat').map((n) => n.textContent);
  assert.deepEqual(stats(screen('tracker', DOC, SAM)), ['Searches this week1 / 2', 'Applications this week1 / 3', 'Interviews1']);
  assert.deepEqual(stats(screen('tracker', {}, NEW)), ['Searches this week0', 'Applications this week0', 'Interviews0']);
});

test('"+ I did a job search" logs today, says so, and the stat goes up', () => {
  const s = screen('tracker', {}, NEW);
  s.press('+ I did a job search');
  assert.deepEqual([s.answers().searches, s.said], [['2026-11-25'], ['Search logged. Nice.']]);
  assert.equal(byClass(s.panel(), 'jr-stat')[0].textContent, 'Searches this week1');
  assert.match(s.text(), /Look on SEEK, Indeed, company websites, walk in with your resume, or ask people you know\./);
});

test('a job needs a title; a new one is Saved, dated today, first in the list, with an id made from the time', () => {
  const s = screen('tracker', { tracker: [JOBS[0]] }, NEW);
  s.press('Save to my tracker');
  assert.deepEqual([s.said, jobs(s).length], [['Add the job title.'], 1]);
  s.type('Job title', '  Barista  '); s.type('Employer', ' Cafe Two '); s.type('Link (optional)', 'https://example.com/2');
  s.press('Save to my tracker');
  assert.deepEqual(jobs(s)[0], { id: newJob('x', '', '', NOW, 1).id, title: 'Barista', employer: 'Cafe Two', link: 'https://example.com/2', status: 'Saved', dates: { Saved: '2026-11-25' } });
  assert.equal(jobs(s)[1].id, 'j6');
  assert.equal(s.box('Job title').value, '', 'the boxes are cleared for the next one');
  assert.match(newJob('a', '', '', NOW, 3).id, /^j[a-z0-9]+$/);
  assert.notEqual(newJob('a', '', '', NOW, 3).id, newJob('a', '', '', NOW, 4).id);
  const empty = screen('tracker', {}, NEW);
  assert.match(empty.text(), /No jobs saved yet\nWhen you find a job you like, add it above\. Your tracker helps at every stage: tailoring your application, following up, interview prep and offers\./);
  assert.equal(byTag(empty.panel(), 'details')[0].hasAttribute('open'), true, 'the add box is open when there is nothing yet');
});

test('a status sets its date the first time and keeps it after', () => {
  const s = screen('tracker', { tracker: [{ id: 'a', title: 'Barista', status: 'Saved', dates: { Saved: '2026-11-20' } }] }, NEW);
  const group = all(card(s, 'Barista'), (e) => e.getAttribute('role') === 'group' && e.getAttribute('aria-label') === 'Status')[0];
  assert.deepEqual(byTag(group, 'button').map((b) => [b.textContent, b.getAttribute('aria-pressed')]), [['Saved', 'true'], ['Applied', 'false'], ['Heard back', 'false'], ['Interview', 'false'], ['Offer', 'false'], ['Not this time', 'false']]);
  tap(card(s, 'Barista'), 'Applied');
  assert.deepEqual([jobs(s)[0].status, jobs(s)[0].dates], ['Applied', { Saved: '2026-11-20', Applied: '2026-11-25' }]);
  s.at(day(2026, 11, 28));
  tap(card(s, 'Barista'), 'Saved'); tap(card(s, 'Barista'), 'Applied');
  assert.deepEqual(jobs(s)[0].dates, { Saved: '2026-11-20', Applied: '2026-11-25' }, 'the first date is kept');
});

// Review focus 2.
test('a link is an href only when it starts with http:// or https://', () => {
  assert.equal(safeLink('https://example.com/ad?x=1'), 'https://example.com/ad?x=1');
  assert.equal(safeLink('http://example.com'), 'http://example.com');
  assert.equal(safeLink('HTTPS://EXAMPLE.COM/a'), 'HTTPS://EXAMPLE.COM/a');
  for (const no of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>1</script>', ' https://x.example', 'https://x.example/a b', 'https://x.example/\n', 'vbscript:x', '//example.com', 'example.com', 'https://', 'https://' + 'a'.repeat(2000), '', null, 5]) {
    assert.equal(safeLink(no), '', String(no).slice(0, 40));
  }
  const s = screen('tracker', { tracker: [{ id: 'a', title: 'Good', link: 'https://example.com/ad', status: 'Saved', dates: {} }, { id: 'b', title: 'Bad', link: 'javascript:alert(1)', status: 'Saved', dates: {} }] }, NEW);
  const links = (title) => byTag(card(s, title), 'a').map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]);
  assert.deepEqual(links('Good'), [['Open ad', 'https://example.com/ad', '_blank', 'noopener noreferrer']]);
  assert.deepEqual(links('Bad'), []);
  assert.equal(all(s.panel(), (e) => (e.getAttribute('href') || '').toLowerCase().startsWith('javascript')).length, 0);
});

test('Applied today and Applied three days ago show her waiting line; seven days shows the follow-up with the job, the employer, the date and their name', () => {
  const s = screen('tracker', { resume: { name: 'Sam Lee' }, tracker: [{ id: 'a', title: 'Barista', employer: 'Bean There', status: 'Applied', dates: { Applied: '2026-11-25' } }] }, NEW);
  card(s, 'Barista');
  assert.match(s.text(), /Applied today\. If you haven’t heard back in a week or two, I’ll help you follow up\./);
  assert.match(s.at(day(2026, 11, 26)).text(), /Applied 1 day ago\. If you/);
  assert.match(s.at(day(2026, 11, 28)).text(), /Applied 3 days ago\. If you/);
  s.at(day(2026, 12, 2));
  assert.match(s.text(), /It’s been 7 days\. Here’s a short, polite follow-up you can send:\nHi, I applied for the Barista role at Bean There on 25 November 2026 and wanted to check in\. I’m still very interested and happy to provide anything else you need\. Thanks, Sam Lee\n\[Copy\]/);
  tap(card(s, 'Barista'), 'Copy');
  assert.equal(s.copied[0], followUp(jobs(s)[0], 'Sam Lee'));
  assert.equal(followUp({ title: 'Runner', dates: { Applied: '2026-11-01' } }, 'Sam'), 'Hi, I applied for the Runner role on 1 November 2026 and wanted to check in. I’m still very interested and happy to provide anything else you need. Thanks, Sam');
});

// Review focus 5.
test('a job applied "tomorrow" (the clock was set back) shows "today" and no follow-up', () => {
  const s = screen('tracker', { tracker: [{ id: 'a', title: 'Barista', status: 'Applied', dates: { Applied: '2026-11-26' } }] }, NEW);
  card(s, 'Barista');
  assert.match(s.text(), /Applied today\./);
  assert.ok(!/follow-up you can send|-\d+ day/.test(s.text()));
});

test('three "Not this time" in a row show her box; an interview since then does not', () => {
  const no = (id, date) => ({ id, title: 'Job ' + id, status: 'Not this time', dates: { 'Not this time': date } });
  const three = [no('a', '2026-11-20'), no('b', '2026-11-21'), no('c', '2026-11-22')];
  const s = screen('tracker', { tracker: three }, NEW);
  assert.match(s.text(), /That’s a few “not this time” in a row\.\nThat’s normal, and it’s hard\. It’s not a verdict on you\. Want to look at what to tweak, try the Confidence Builder, or take a short break\?/);
  assert.equal(byTag(byClass(s.panel(), 'jr-warn')[0], 'a').length, 0, 'the two buttons wait for those areas to be built');
  const built = screen('tracker', { tracker: three }, NEW, { built: { iv: true, cf: true } });
  assert.deepEqual(byTag(byClass(built.panel(), 'jr-warn')[0], 'a').map((a) => [a.textContent, a.getAttribute('href')]), [['Confidence Builder', '#/cf'], ['Practise interviews', '#/iv']]);
  const since = screen('tracker', { tracker: [...three, { id: 'i', title: 'Got one', status: 'Interview', dates: { Interview: '2026-11-23' } }] }, NEW);
  assert.ok(!since.text().includes('in a row'));
  card(since, 'Job a');
  assert.match(since.text(), /That’s part of it, and it’s not a verdict on you\.\n> Ask for feedback \(optional\)\nHi, thanks for letting me know about the Job a role\. If you have a moment, I’d really appreciate any feedback that could help me with future applications\. Thanks again, Sam\n/);
  assert.equal(feedbackAsk({ title: 'Runner' }, 'Sam Lee').endsWith('Thanks again, Sam Lee'), true);
});

test('an offer: her congratulations with their values; "I’ve accepted this job" adds one Courage moment, and unticking and ticking again does not add a second', () => {
  const s = screen('tracker', { tracker: [{ id: 'a', title: 'Runner', status: 'Offer', dates: { Offer: '2026-11-25' } }] }, SAM);
  card(s, 'Runner');
  assert.match(s.text(), /Congratulations!\nBefore you say yes: does it fit your values \(Love, Honesty, Loyalty\), and the hours and travel you wanted\? You decide\.\nI’ve accepted this job: /);
  const box = all(card(s, 'Runner'), (e) => e.tagName === 'input' && e.getAttribute('type') === 'checkbox')[0];
  const set = (on) => { box.checked = on; fire(box, 'change'); };
  set(true);
  assert.equal(jobs(s)[0].accepted, true);
  assert.deepEqual(s.answers().moments, [{ kind: 'C', name: 'Courage', note: 'Accepted a job offer: Runner', at: NOW }]);
  set(false); set(true);
  assert.equal(s.answers().moments.length, 1);
  const bare = screen('tracker', { tracker: [{ id: 'a', title: 'Runner', status: 'Offer', dates: {} }] }, NEW);
  card(bare, 'Runner');
  assert.match(bare.text(), /does it fit your values, and the hours and travel you wanted\?/);
});

test('a saved job: the fit check and the checklist are kept per job, the ad can be pasted, and their reply is there before they send', () => {
  const s = screen('tracker', { tracker: [{ id: 'a', title: 'One', status: 'Saved', dates: {} }, { id: 'b', title: 'Two', status: 'Saved', dates: {} }] }, SAM);
  tap(card(s, 'Two'), 'Uses my strengths');
  tap(card(s, 'Two'), 'Match an SER example to each');
  assert.deepEqual([jobs(s)[0].fit, jobs(s)[1].fit, jobs(s)[1].check], [undefined, ['Uses my strengths'], ['Match an SER example to each']]);
  const ad = byTag(card(s, 'One'), 'textarea')[0];
  ad.value = 'Must love coffee';
  fire(ad, 'input');
  assert.equal(jobs(s)[0].ad, 'Must love coffee');
  assert.equal(byTag(card(s, 'One'), 'textarea')[0], ad, 'the box typed in is not replaced');
  assert.match(s.text(), /Before you send: “Thanks for keeping me humble\. I don’t have to be perfect to have a go\.”\nYou send it yourself, then mark it Applied\. Eluvo never applies for you\./);
  const unmet = screen('tracker', { tracker: [{ id: 'a', title: 'One', status: 'Saved', dates: {} }] }, NEW);
  card(unmet, 'One');
  assert.ok(unmet.text().includes('Eluvo never applies for you') && !unmet.text().includes('Before you send'));
});

test('an interview: the way to Interview Ready appears only when it is built', () => {
  const doc = { tracker: [{ id: 'a', title: 'Waiter', status: 'Interview', dates: {} }] };
  assert.equal(byTag(card(screen('tracker', doc, NEW), 'Waiter'), 'a').length, 0);
  const s = screen('tracker', doc, NEW, { built: { iv: true, cf: false } });
  // Changed on purpose 2026-12-03 (plan 9): it opens her countdown for this job, a screen of the Roadmap.
  assert.equal(byTag(card(s, 'Waiter'), 'a').length, 0);
  s.clock.t += 1000;
  tap(card(s, 'Waiter'), 'Get ready with Interview Ready');
  assert.deepEqual(s.went, ['count']);
});

test('at 100 jobs a new one is refused and the page says how to make room; Remove takes out that job only', () => {
  const many = Array.from({ length: 100 }, (_, i) => ({ id: 'j' + i, title: 'Job ' + i, status: 'Saved', dates: {} }));
  const s = screen('tracker', { tracker: many }, NEW);
  s.type('Job title', 'One more');
  s.press('Save to my tracker');
  assert.deepEqual([jobs(s).length, s.said], [100, ['Remove a job you’ve finished with to add another.']]);
  assert.equal(s.box('Job title').value, 'One more', 'what they typed is not thrown away');
  tap(card(s, 'Job 1'), 'Remove');
  assert.deepEqual([jobs(s).length, jobs(s).slice(0, 3).map((j) => j.id)], [99, ['j0', 'j2', 'j3']]);
});

test('a job title of 200 characters with markup in it is text everywhere', () => {
  const long = ('<img src=x onerror=alert(1)>' + 'w'.repeat(300)).slice(0, 200);
  const s = screen('tracker', { tracker: [{ id: 'a', title: long, employer: '<b>x</b>', status: 'Applied', dates: { Applied: '2026-11-10' } }] }, NEW);
  assert.equal(all(s.panel(), (e) => e.tagName === 'img' && e.getAttribute('src') !== 'journey/img/guide-face.webp').length, 0);
  assert.equal(byTag(byClass(s.panel(), 'jr-rm-job')[0], 'b')[0].textContent, long);
  assert.equal(byTag(card(s, long), 'b')[0].textContent, long);
  assert.ok(s.text().includes('role at <b>x</b> on 10 November 2026'));
});

// ---------- from the review of plan 3, 2026-11-25 ----------
test('a link that is not a web address is shown as text, never thrown away; a long real link is kept whole', () => {
  const longLink = 'https://example.com/jobs?' + 'q='.repeat(600);
  const s = screen('tracker', { tracker: [{ id: 'a', title: 'Typed', link: 'www.seek.com.au/job/123', status: 'Saved', dates: {} }, { id: 'b', title: 'Pasted', link: longLink, status: 'Saved', dates: {} }] }, NEW);
  assert.equal(byTag(card(s, 'Typed'), 'a').length, 0);
  assert.ok(byClass(card(s, 'Typed'), 'jr-small').some((e) => e.textContent === 'www.seek.com.au/job/123'), 'what they typed is on the card');
  assert.equal(byTag(card(s, 'Pasted'), 'a')[0].getAttribute('href'), longLink);
  assert.equal(safeLink('https://example.com/' + 'a'.repeat(1900)).length, 1920);
  assert.equal(s.box('Link (optional)').getAttribute('maxlength'), '2000');
});
