// Read the sheets of an .xlsx file as arrays of row arrays of text. An xlsx is a zip of XML files;
// this reads only cell text (shared strings, inline strings, and numbers as their text).
import { readZipEntry } from './zip.mjs';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, code) => {
    if (code[0] !== '#') return Object.hasOwn(ENTITIES, code) ? ENTITIES[code] : whole;
    const n = code[1] === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
  return out;
}

// Every <t> inside a string item, joined (rich text is several runs); phonetic guides are left out.
function textRuns(xml) {
  const plain = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  for (const m of plain.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) out += unescapeXml(m[1] ?? '');
  return out;
}

function columnIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref)?.[0];
  if (!letters) return -1;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function entryText(buf, name) {
  const entry = readZipEntry(buf, name);
  return entry ? entry.toString('utf8') : null;
}

function sharedStrings(buf) {
  const xml = entryText(buf, 'xl/sharedStrings.xml');
  if (!xml) return [];
  return [...xml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => textRuns(m[1] ?? ''));
}

function cellText(cell, body, shared) {
  if (cell.t === 'inlineStr') return textRuns(body);
  const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
  if (!v) return '';
  const raw = unescapeXml(v[1]);
  if (cell.t === 's') return shared[Number(raw)] ?? '';
  return raw;
}

function sheetRows(xml, shared) {
  const rows = [];
  for (const rowMatch of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attrs(rowMatch[1]).r);
    const cells = [];
    for (const c of (rowMatch[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const cell = attrs(c[1]);
      const at = columnIndex(cell.r ?? '');
      const col = at >= 0 ? at : cells.length;
      while (cells.length < col) cells.push('');
      cells[col] = cellText(cell, c[2] ?? '', shared);
    }
    const index = Number.isInteger(rowNumber) && rowNumber > 0 ? rowNumber - 1 : rows.length;
    while (rows.length < index) rows.push([]);
    rows[index] = cells;
  }
  return rows;
}

function sheetPath(target) {
  if (target.startsWith('/')) return target.slice(1);
  return `xl/${target}`;
}

export function readXlsx(buf) {
  const workbook = entryText(buf, 'xl/workbook.xml');
  const rels = entryText(buf, 'xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('bad xlsx');
  const targets = new Map();
  for (const m of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const rel = attrs(m[1]);
    if (rel.Id && rel.Target) targets.set(rel.Id, rel.Target);
  }
  const shared = sharedStrings(buf);
  const book = {};
  for (const m of workbook.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const sheet = attrs(m[1]);
    const target = targets.get(sheet['r:id']);
    if (!sheet.name || !target) throw new Error('bad xlsx');
    const xml = entryText(buf, sheetPath(target));
    if (xml === null) throw new Error('bad xlsx');
    book[sheet.name] = sheetRows(xml, shared);
  }
  return book;
}
