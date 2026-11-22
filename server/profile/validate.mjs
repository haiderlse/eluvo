// One validator for every profile write: the sign-up form, the session summary, a CV, and the
// person's own edits. Types, limits and allowed values come from schema.json (the owner's sheet).
// Free text is also checked against the "Do not collect" list: a value that holds a phone number,
// an email, a street address, a date of birth, a government-style number or a link is refused.
import { loadSchema, fieldOf, recordOf } from './schema.mjs';

const ok = (value) => ({ ok: true, value });
const no = (reason) => ({ ok: false, reason });

const DEFAULT_TEXT_MAX = 500;
const DEFAULT_ITEM_MAX = 120;
const DEFAULT_MAX_ITEMS = 12;
const EMAIL_MAX = 254;
const REPEAT_ALLOWANCE = 4;
const OVERSIZE_SLACK = 256;

const isPlainObject = (v) => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};
const lengthOf = (s) => [...s].length;
// Tabs and line breaks are fine in free text; other control characters are not.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// ---------- The "Do not collect" check ----------

const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;
const URL_PATTERNS = [
  /\bhttps?:\/\/\S+/gi,
  /\bwww\.[a-z0-9-]+\.\S+/gi,
  /\b(?:[a-z0-9-]+\.)+(?:com|org|net|edu|gov|io|co|au|nz|uk|me|app|ly|info)(?:\.[a-z]{2})?\/\S+/gi,
];

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const BIRTH_PHRASE = /\b(?:born\s+(?:on|in)|d\.?o\.?b\.?|date\s+of\s+birth|birthday\s+is)\b[^.\n]{0,20}?\d/i;
// Full dates. Each pattern captures the four-digit year.
const FULL_DATES = [
  /\b\d{1,2}[/.-]\d{1,2}[/.-](\d{4})\b/g,
  /\b(\d{4})[/.-]\d{1,2}[/.-]\d{1,2}\b/g,
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MONTH}\\.?,?\\s+(\\d{4})\\b`, 'gi'),
  new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi'),
];
// A full date this far back is taken to be a date of birth: nobody using this was born after it.
const BIRTH_YEAR_BEFORE = 2012;

// A run of 8 or more digits, alone or in groups. Anything that is not a letter or a digit can sit
// between two groups, up to four characters of it: spaces, tabs and line breaks, dashes, dots,
// slashes, bars, colons, stars, and so on ("0412 -- 345 -- 678", "0412|345|678").
const GAP = '[^\\p{L}\\p{N}]';
const DIGIT_RUN = new RegExp(`[$€£]?\\+?\\(?\\d(?:${GAP}{0,4}\\d){7,}`, 'gu'); // a leading currency sign is kept, for the amounts below
const GROUPED = new RegExp(`\\d${GAP}+\\d`, 'u');
const AU_NUMBER = /^(?:61|0)[2-478]\d{8}$/;
// An Australian phone number, mobile or landline with its area code, anywhere inside a longer run
// of digits ("0061412345678").
const PHONE_INSIDE = /(?:0|61)[2-478]\d{8}/;
// Shapes that are dates, not numbers to ring: "03/2019 - 08/2021", "2026-11-28", "28/11/2026",
// "2019-2021", "2019, 2020, 2021". See digitKind for when a date is set aside.
// Years someone using this could have studied or worked in; days and months that exist.
const YEAR = '(?:19[5-9]\\d|20[0-4]\\d)';
const MONTH_NUMBER = '(?:0?[1-9]|1[0-2])';
const DAY_NUMBER = '(?:0?[1-9]|[12]\\d|3[01])';
const SEP = '[\\p{Pd}/.]';
const dateShape = (body) => new RegExp(`(?<!\\d)(?:${body})(?!\\d)`, 'gu');
const DATE_SHAPES = [
  dateShape(`${MONTH_NUMBER}[/.]${YEAR}\\s*\\p{Pd}\\s*${MONTH_NUMBER}[/.]${YEAR}`),
  dateShape(`${YEAR}${SEP}${MONTH_NUMBER}${SEP}${DAY_NUMBER}|${DAY_NUMBER}${SEP}${MONTH_NUMBER}${SEP}${YEAR}`),
  dateShape(`${YEAR}(?:\\s*[^\\p{L}\\p{N}\\s]\\s*${YEAR})+`), // years in a row, with one mark between each two
];
// Times of day are not numbers to ring either: "09:00 - 17:00".
const TIME_SHAPE = /(?<![\d:.])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:.])/g;
// Money and counts: one to three digits and then groups of exactly three after commas, with a
// currency sign or not ("12,500,000", "$65,000"), or a plain amount after a currency sign ("$25.50").
// A phone number written that way ("0,412,345,678", "$412 $345 $678") is not money: see withoutShapes.
const AMOUNT_SHAPE = /(?<![\d,.])(?:[$€£]?\d{1,3}(?:,\d{3})+|[$€£]\d{1,6})(?:\.\d{1,2})?(?![\d,])/g;
// A run with its dates, times and amounts swapped for "#": only those, with at most a time or small
// count after the last one ("2026-11-28 9am"). Any other digit beside one makes the whole run a
// number, and then the date's own digits are part of it.
const ONLY_DATES = /^[^\d#]*(?:#[^\d#]*)+\d{0,2}$/;

const STREET_WORDS = ['street', 'road', 'avenue', 'crescent', 'highway', 'terrace', 'parade', 'boulevard', 'esplanade'];
// Short or everyday words: only counted as a street type after a capitalised name ("7 Banksia Cres"),
// or when the words before say it is where the person lives ("I live at 12 smith st").
const STREET_SHORT = ['st', 'rd', 'ave', 'dr', 'drive', 'ct', 'court', 'pl', 'place', 'cres', 'lane', 'way', 'hwy', 'tce', 'pde', 'bvd', 'blvd', 'close', 'circuit', 'grove'];
const ADDRESS = new RegExp(`\\b\\d{1,5}[A-Za-z]?,?\\s+((?:[A-Za-z][A-Za-z'’-]*\\s+){1,2})(${[...STREET_WORDS, ...STREET_SHORT].join('|')})\\b`, 'gi');
const NOT_A_STREET_NAME = new Set([
  'a', 'an', 'the', 'on', 'in', 'at', 'of', 'to', 'for', 'and', 'or', 'from', 'by', 'up', 'down', 'my', 'our', 'this', 'that', 'per', 'each', 'every',
  'year', 'years', 'month', 'months', 'week', 'weeks', 'day', 'days', 'hour', 'hours', 'minute', 'minutes', 'time', 'times',
]);
// Before the number: "I live at" or "address" nearby, or a unit number right up against it ("unit 3/").
const HOME_CLUE = /\b(?:(?:i\s+live\s+(?:at|on|in)|address)\b[^.\n]{0,30}|unit\s*\d+[a-z]?\s*[/,]\s*)$/i;
// "12 The Esplanade": streets that are named with "The".
const THE_STREETS = new Set(['esplanade', 'boulevard', 'parade', 'avenue', 'crescent', 'terrace']);

function hasUrl(text) {
  return URL_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

function hasBirthDate(text) {
  if (BIRTH_PHRASE.test(text)) return true;
  return FULL_DATES.some((re) => [...text.matchAll(re)].some((m) => Number(m[1]) < BIRTH_YEAR_BEFORE));
}

// Characters that show nothing: format controls (zero-width, bidi, soft hyphen), combining marks,
// and the Hangul and Mongolian fillers. Dropped for checking only; see stored() for what is kept.
const INVISIBLE = /[\p{Cf}\p{M}\u115F\u1160\u3164\u180E]/gu;

// Make look-alike text plain before checking it: full-width and other compatibility forms become
// ASCII, invisible characters are dropped, and digits of any script become 0-9.
function plain(text) {
  return text
    .normalize('NFKC')
    .replace(INVISIBLE, '')
    .replace(/[^\x00-\x7F]/gu, (ch) => {
      if (!/\p{Nd}/u.test(ch)) return ch;
      // Every script's digits are ten code points in a row, starting at its zero.
      let zero = ch.codePointAt(0);
      for (let i = 0; i < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1)); i += 1) zero -= 1;
      return String(ch.codePointAt(0) - zero);
    });
}

// A run with its dates, times and amounts swapped for "#". The amounts are only set aside when
// their digits, read together, are not an Australian phone number (with or without its first 0).
function withoutShapes(raw) {
  const timed = DATE_SHAPES.reduce((left, re) => left.replace(re, '#'), raw).replace(TIME_SHAPE, '#');
  const digits = (timed.match(AMOUNT_SHAPE) ?? []).join('').replace(/\D/g, '');
  const phone = AU_NUMBER.test(digits) || AU_NUMBER.test(`0${digits}`) || PHONE_INSIDE.test(digits);
  return phone ? timed : timed.replace(AMOUNT_SHAPE, '#');
}

// 'phone', 'gov_id' or null for the digit runs in the text. A run that is only dates is skipped;
// a date inside a longer run does not take its digits out of that run.
function digitKind(text, { skipPhone = false } = {}) {
  for (const m of text.matchAll(DIGIT_RUN)) {
    const raw = m[0];
    const digits = raw.replace(/\D/g, '');
    // The run is read as one number first: a phone number written to look like dates is still one.
    if (!AU_NUMBER.test(digits) && ONLY_DATES.test(withoutShapes(raw))) continue;
    const phoneLike = /^[$€£]?\+/.test(raw) || AU_NUMBER.test(digits) || PHONE_INSIDE.test(digits) || GROUPED.test(raw);
    if (!phoneLike) return 'gov_id';
    if (!skipPhone) return 'phone';
  }
  return null;
}

function hasAddress(text) {
  for (const m of text.matchAll(ADDRESS)) {
    const names = m[1].trim().split(/\s+/);
    const type = m[2].toLowerCase();
    if (names.length === 1 && names[0].toLowerCase() === 'the' && THE_STREETS.has(type)) return true;
    if (names.some((w) => NOT_A_STREET_NAME.has(w.toLowerCase()))) continue;
    if (STREET_WORDS.includes(type)) return true;
    if (names.every((w) => /^[A-Z]/.test(w))) return true;
    if (HOME_CLUE.test(text.slice(0, m.index))) return true;
  }
  return false;
}

const URL_ALLOWED_IN = new Set(['linkedin_url', 'roles_shared.link']);

// Everything except links: the kind of identifier in the text, or null.
function identifierIn(text, { field } = {}) {
  if (field !== 'email' && EMAIL_IN_TEXT.test(text)) return 'email';
  if (hasBirthDate(text)) return 'birth_date';
  const digits = digitKind(text, { skipPhone: field === 'phone' });
  if (digits) return digits;
  return hasAddress(text) ? 'address' : null;
}

function decoded(part) {
  let out = part.replace(/\+/g, ' ');
  for (let i = 0; i < 3; i += 1) {
    let next;
    try {
      next = decodeURIComponent(out);
    } catch {
      break;
    }
    if (next === out) break;
    out = next;
  }
  return plain(out);
}

const weighted = (digits, weights) => weights.reduce((sum, w, i) => sum + w * Number(digits[i]), 0);

// The public check digits: a tax file number (8 or 9 digits), a Medicare number (10 digits, or 11
// with the card's line number) and an ABN (11).
const tfn8 = (digits) => weighted(digits, [10, 7, 8, 4, 6, 3, 5, 1]) % 11 === 0;
const tfn9 = (digits) => weighted(digits, [1, 4, 3, 7, 5, 8, 6, 9, 10]) % 11 === 0;
const medicare = (digits) => /^[2-6]/.test(digits) && weighted(digits, [1, 3, 7, 9, 1, 3, 7, 9]) % 10 === Number(digits[8]);
const abn = (digits) => digits[0] !== '0' && weighted(String(Number(digits[0]) - 1) + digits.slice(1), [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19]) % 89 === 0;

// True when a plain number passes a real check digit.
function passesGovCheck(digits) {
  if (digits.length === 8) return tfn8(digits);
  if (digits.length === 9) return tfn9(digits);
  if (digits.length === 10) return medicare(digits);
  if (digits.length === 11) return abn(digits) || medicare(digits);
  return false;
}

// True when a plain number has the length or check digit of a government number. A Centrelink
// number (9 digits) and a job seeker id (10) have no public check digit, so there the length decides.
function looksLikeGovId(digits) {
  return digits.length === 9 || digits.length === 10 || passesGovCheck(digits);
}

// True when a known job board's id (digits, or hex) may be taken off the link: no run of 8 or more
// digits in it holds a phone number or passes a government check digit. On these hosts the length
// alone does not decide, because their ids are 9 and 10 digits long.
function plainBoardId(id) {
  return (id.match(/\d{8,}/g) ?? []).every((run) => !PHONE_INSIDE.test(run) && !passesGovCheck(run));
}

// A job ad's own id: one plain number that ends the path, as the whole last segment or as the end
// of its slug ("/job/78912345", "/barista-78912345"), with no digits just before it.
const LINK_ID = /(?<=(?:^|\D)[/_-])\d{8,}(?=\/?$)/;

// The path with a trailing ad id taken off, when there is one and it does not look like a phone
// or government number. Everything left is checked in full. This is the strict rule, for any host.
function pathWithoutLinkId(path) {
  const id = LINK_ID.exec(path);
  if (!id || AU_NUMBER.test(id[0]) || PHONE_INSIDE.test(id[0]) || looksLikeGovId(id[0])) return path;
  return path.slice(0, id.index);
}

// Job boards whose ids we know the shape of. On these hosts an id of that shape, in that place, is
// taken off before the rest of the link is checked, whatever its length. `path` is (before)(id)(after)
// over the whole path; `param` is a query value that is the id. An id that holds a phone number
// or passes a government check digit is never taken off (see plainBoardId).
const JOB_BOARDS = [
  { host: 'seek.com.au', path: /^(\/job\/)(\d{6,10})(\/?)$/ },
  { host: 'linkedin.com', path: /^(\/jobs\/view\/(?:[a-z0-9-]*[a-z]-)?)(\d{8,12})(\/?)$/i },
  { host: 'linkedin.com', path: /^(\/in\/(?:[^/]*\D-)?)([0-9a-f]{1,12})(\/?)$/i }, // a profile slug's ending
  { host: 'indeed.com', param: ['jk', 'vjk'], id: /^[0-9a-f]{16}$/i },
  { host: 'jora.com', path: /^(\/job\/(?:[^/]*\D-)?)([0-9a-f]{32})(\/?)$/i },
  { host: 'ethicaljobs.com.au', path: /^(\/(?:members\/[^/]+|jobs?)\/(?:[^/]*\D-)?)(\d{1,10})(\/?)$/i },
];
const onHost = (hostname, host) => hostname === host || hostname.endsWith(`.${host}`);

// The link's path and its query-and-fragment, as text to check, with a known board's id taken off.
function linkParts(url) {
  const hostname = url.hostname.toLowerCase();
  const path = decoded(url.pathname);
  const boards = JOB_BOARDS.filter((b) => onHost(hostname, b.host));
  for (const board of boards.filter((b) => b.path)) {
    const m = board.path.exec(path);
    if (m && plainBoardId(m[2])) return { path: m[1] + m[3], tail: decoded(url.search + url.hash) };
  }
  const query = new URLSearchParams(url.search);
  for (const board of boards.filter((b) => b.param)) {
    for (const name of board.param) {
      const values = query.getAll(name);
      if (values.length === 1 && board.id.test(values[0]) && plainBoardId(values[0])) query.delete(name);
    }
  }
  return { path: pathWithoutLinkId(path), tail: decoded(`?${query}${url.hash}`) };
}

// A link is allowed in a few fields, but it may not carry an identifier: its host, path, query and
// fragment are checked like any other text, the path as one piece so a number split across its
// segments is still one number. The one allowance is the ad's own id (see JOB_BOARDS and LINK_ID).
function identifierInUrl(raw) {
  const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!URL.canParse(href)) return identifierIn(raw);
  const url = new URL(href);
  const whole = decoded(url.pathname);
  const { path, tail } = linkParts(url);
  const words = (s) => s.replace(/[-_]/g, ' ');
  if (EMAIL_IN_TEXT.test(`${whole} ${tail}`) || url.username) return 'email';
  if ([whole, tail, words(whole), words(tail)].some(hasBirthDate)) return 'birth_date';
  const digits = digitKind(url.hostname) ?? digitKind(tail) ?? digitKind(path);
  if (digits) return digits;
  return hasAddress(words(whole)) || hasAddress(words(tail)) ? 'address' : null;
}

// Returns the kind of personal identifier found in the text, or null. `field` names the field being
// written ("phone", or "roles_shared.link" for a record key) so a field may hold its own kind.
// `links: true` allows a link in this text, as those two fields do; what the link holds is still checked.
export function denyCheck(input, { field, links: allowLinks = false } = {}) {
  if (typeof input !== 'string' || input === '') return null;
  const text = plain(input);
  if (field !== 'email' && EMAIL_IN_TEXT.test(text)) return 'email';
  if (!allowLinks && !URL_ALLOWED_IN.has(field)) return hasUrl(text) ? 'url' : identifierIn(text, { field });
  const links = [];
  const rest = URL_PATTERNS.reduce((left, re) => left.replace(re, (link) => {
    links.push(link);
    return ' ';
  }), text);
  for (const link of links) {
    const kind = identifierInUrl(link);
    if (kind) return kind;
  }
  return identifierIn(rest, { field });
}

// ---------- Values, by type ----------

// A letter first; then letters, their combining marks, apostrophes, hyphens and spaces.
const FIRST_NAME = /^\p{L}[\p{L}\p{M}' -]{0,23}$/u;
const LINKEDIN_URL = /^https:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+\/?$/;
const AU_MOBILE = /^(?:\+?61|0)4\d{8}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const REGION_SHORT = { nsw: 'New South Wales', vic: 'Victoria', qld: 'Queensland', sa: 'South Australia', wa: 'Western Australia', tas: 'Tasmania', nt: 'Northern Territory', act: 'Australian Capital Territory' };
const REGIONS = ['New South Wales', 'Victoria', 'Queensland', 'South Australia', 'Western Australia', 'Tasmania', 'Northern Territory', 'Australian Capital Territory'];

// Text as it is stored: composed form (NFC), so one word typed two ways is one value; no bidi
// controls, which can make text read differently from what it holds. Combining marks are kept.
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const stored = (value) => value.normalize('NFC').replace(BIDI, '').trim();

function freeText(value, max, where) {
  if (typeof value !== 'string') return no('bad_type');
  if (value.length > max * 2 + OVERSIZE_SLACK) return no('too_long'); // far too long: refuse before reading it
  const text = stored(value);
  if (text === '' || CONTROL.test(text)) return no('bad_type');
  if (lengthOf(text) > max) return no('too_long');
  const denied = denyCheck(text, { field: where });
  return denied ? no(`denied:${denied}`) : ok(text);
}

function checkText(def, value, where) {
  const result = freeText(value, def.maxLength ?? DEFAULT_TEXT_MAX, where);
  if (!result.ok) return result;
  if (def.name === 'first_name' && where === 'first_name' && !FIRST_NAME.test(result.value)) return no('not_allowed_value');
  return result;
}

// One choice: a listed value, or (when the field takes "other") the person's own short words.
function checkOne(def, value, where) {
  if (typeof value !== 'string') return no('bad_type');
  if (value.length > (def.maxLength ?? DEFAULT_ITEM_MAX) * 2 + OVERSIZE_SLACK) return (def.values ?? []).includes(value.trim()) ? ok(value.trim()) : no('too_long');
  const text = stored(value);
  if (text === '') return no('bad_type');
  if ((def.values ?? []).includes(text)) return ok(text);
  const own = def.allowOther || (def.type === 'list' && !def.values);
  if (!own) return no('not_allowed_value');
  return freeText(text, def.maxLength ?? DEFAULT_ITEM_MAX, where);
}

function checkMany(def, value, where) {
  if (!Array.isArray(value) || value.length === 0) return no('bad_type');
  const max = def.maxItems ?? DEFAULT_MAX_ITEMS;
  // Repeats are folded below, so a few extra items are fine. Far too many are refused unread.
  if (value.length > max * REPEAT_ALLOWANCE) return no('too_many');
  const out = new Set();
  for (const item of value) {
    const result = checkOne(def, item, where);
    if (!result.ok) return result;
    out.add(result.value);
  }
  return out.size > max ? no('too_many') : ok([...out]);
}

function checkNumber(def, value) {
  const n = typeof value === 'string' && /^\d{1,9}$/.test(value.trim()) ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isInteger(n)) return no('bad_type');
  if (n < (def.min ?? 0) || (def.max !== undefined && n > def.max)) return no('not_allowed_value');
  return ok(n);
}

function checkPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return no('bad_type');
  return value < 0 || value > 100 ? no('not_allowed_value') : ok(value);
}

function checkDateTime(value) {
  if (typeof value !== 'string') return no('bad_type');
  const text = value.trim();
  const m = DATE_TIME.exec(text);
  if (!m) return no('bad_type');
  const day = new Date(`${m[1]}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== m[1] || Number.isNaN(Date.parse(text))) return no('bad_type');
  return ok(text);
}

function checkEmail(value) {
  if (typeof value !== 'string') return no('bad_type');
  const text = value.trim();
  if (text.length > EMAIL_MAX) return no('too_long');
  return EMAIL.test(text) ? ok(text) : no('not_allowed_value');
}

function checkUrl(def, value) {
  if (typeof value !== 'string') return no('bad_type');
  const text = value.trim();
  if (text.length > (def.maxLength ?? 200)) return no('too_long');
  if (def.host === 'linkedin.com') {
    if (!LINKEDIN_URL.test(text)) return no('not_allowed_value');
    const denied = denyCheck(text, { field: def.name });
    return denied ? no(`denied:${denied}`) : ok(text);
  }
  if (!URL.canParse(text) || new URL(text).protocol !== 'https:') return no('not_allowed_value');
  const denied = denyCheck(text, { field: def.name, links: true });
  return denied ? no(`denied:${denied}`) : ok(text);
}

function checkPostcode(value) {
  if (typeof value !== 'string') return no('bad_type');
  const text = value.trim();
  if (/^\d{4}$/.test(text)) return ok(text);
  const lower = text.toLowerCase();
  const region = Object.hasOwn(REGION_SHORT, lower) ? REGION_SHORT[lower] : REGIONS.find((r) => r.toLowerCase() === lower);
  return region ? ok(region) : no('not_allowed_value');
}

function checkPhone(value) {
  if (typeof value !== 'string') return no('bad_type');
  const compact = value.replace(/[\s()-]/g, '');
  if (!AU_MOBILE.test(compact)) return no('not_allowed_value');
  const local = `0${compact.slice(-9)}`;
  return ok(`${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`);
}

// Checks an object against a fixed set of keys, each with its own check. Missing keys are left out.
function checkShape(value, shape, required) {
  if (!isPlainObject(value)) return no('bad_type');
  const out = {};
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(shape, key)) return no('unknown_key');
    if (value[key] === null || value[key] === undefined) continue;
    const result = shape[key](value[key]);
    if (!result.ok) return result;
    out[key] = result.value;
  }
  return required.every((key) => Object.hasOwn(out, key)) ? ok(out) : no('bad_type');
}

// A short piece of text inside a consent or a file value. It is free text like any other.
const shortString = (max) => (v) => freeText(v, max);

function checkConsent(def, value) {
  const allowed = (v) => (typeof v !== 'string' ? no('bad_type') : (def.values ?? []).includes(v.trim()) ? ok(v.trim()) : no('not_allowed_value'));
  if (typeof value === 'string') return allowed(value);
  return checkShape(value, { value: allowed, version: shortString(20), date: checkDateTime, name: shortString(60) }, ['value']);
}

function checkFile(value) {
  const id = (v) => (typeof v === 'string' && ID.test(v) ? ok(v) : no('bad_type'));
  return checkShape(value, { fileId: id, name: shortString(200), uploadedAt: checkDateTime }, ['fileId', 'name', 'uploadedAt']);
}

// A map is one value per key ("Values: Drafted"). The summary sends it as [{ key, value }] pairs.
function checkMap(def, value, where) {
  let entries;
  if (Array.isArray(value) && value.length > (def.keys ?? []).length * REPEAT_ALLOWANCE) return no('too_many');
  if (Array.isArray(value)) {
    if (!value.every((pair) => isPlainObject(pair) && typeof pair.key === 'string' && Object.keys(pair).every((k) => k === 'key' || k === 'value'))) return no('bad_type');
    entries = value.map((pair) => [pair.key, pair.value]);
  } else if (isPlainObject(value)) {
    entries = Object.entries(value);
  } else {
    return no('bad_type');
  }
  if (entries.length === 0) return no('bad_type');
  const out = {};
  for (const [key, raw] of entries) {
    if (!(def.keys ?? []).includes(key)) return no('unknown_key');
    let result;
    if (def.of === 'choice') result = checkOne({ values: def.values }, raw, where);
    else if (def.of === 'number') result = checkNumber(def, raw);
    else result = freeText(raw, def.maxLength ?? DEFAULT_ITEM_MAX, where);
    if (!result.ok) return result;
    out[key] = result.value;
  }
  return ok(out);
}

// `where` is the name used for the do-not-collect exemptions: a field name, or "record.key".
function checkValue(def, value, where) {
  switch (def.type) {
    case 'text': return checkText(def, value, where);
    case 'choice': return checkOne(def, value, where);
    case 'multi':
    case 'list': return checkMany(def, value, where);
    case 'map': return checkMap(def, value, where);
    case 'consent': return checkConsent(def, value);
    case 'number': return checkNumber(def, value);
    case 'percent': return checkPercent(value);
    case 'datetime': return checkDateTime(value);
    case 'email': return checkEmail(value);
    case 'url': return checkUrl(def, value);
    case 'postcode': return checkPostcode(value);
    case 'phone': return checkPhone(value);
    case 'file': return checkFile(value);
    case 'id': return typeof value === 'string' && ID.test(value) ? ok(value) : no('bad_type');
    // Records go through validateRecord; "system" values are never written through here.
    default: return no('bad_type');
  }
}

export function validateField(name, value) {
  const def = typeof name === 'string' ? fieldOf(name) : undefined;
  if (!def) return no('unknown_field');
  return checkValue(def, value, name);
}

export function validateRecord(type, data) {
  const record = recordOf(type);
  if (!record) return no('unknown_field');
  if (!isPlainObject(data)) return no('bad_type');
  const out = {};
  for (const key of Object.keys(data)) {
    if (!Object.hasOwn(record.fields, key)) return no('unknown_key');
    if (data[key] === null || data[key] === undefined) continue;
    const result = checkValue(record.fields[key], data[key], `${type}.${key}`);
    if (!result.ok) return result;
    out[key] = result.value;
  }
  if (Object.keys(out).length === 0) return no('bad_type');
  const has = (key) => Object.hasOwn(out, key);
  if (!(record.required ?? []).every(has)) return no('missing_key');
  if (record.requiredAny && !record.requiredAny.some(has)) return no('missing_key');
  return ok(out);
}

// ---------- The consent gate ----------

const schema = loadSchema();

// Set only by a form, an upload or the system. The session summary may never write these.
export const FORM_ONLY = new Set([
  'email', 'consent_terms', 'consent_privacy', 'consent_ai', 'guardian_consent', 'consent_parts_work', 'phone', 'contact_method',
  'share_with_coach', 'demographics', 'support_needs', 'resume_file', 'linkedin_url', 'has_linkedin',
  ...schema.fields.filter((f) => f.requirement === 'System').map((f) => f.name),
]);

// Stage 3 (parts) and stage 4 (the 8 C's), and the inner log of a task: these need the parts-work yes.
export const PARTS_GATED = new Set([...schema.fields.filter((f) => f.stage === 3 || f.stage === 4).map((f) => f.name), 'task_inner_log']);

// Safety records are written by code whenever they are triggered, with no consent needed.
export const SAFETY = new Set(['support_flags', 'out_of_scope_flag']);

const consentValue = (c) => (c !== null && typeof c === 'object' ? c.value : c);

// The field and record names a summary may write, given the person's consents. Takes plain values
// ({ ai: 'Yes' }) or the store's latest-per-kind shape ({ ai: { value: 'Yes', ... } }).
export function allowedForSummary(consents, { only } = {}) {
  const allowed = new Set();
  if (consentValue(consents?.ai) !== 'Yes') return allowed;
  const partsWork = consentValue(consents?.parts_work) === 'Yes';
  for (const { name, record } of schema.fields) {
    if (FORM_ONLY.has(name) || SAFETY.has(name)) continue;
    if (record) continue; // a sub-field of a record ("part_voice") is written only inside that record
    if (PARTS_GATED.has(name) && !partsWork) continue;
    if (only && !only.includes(name)) continue;
    allowed.add(name);
  }
  return allowed;
}
