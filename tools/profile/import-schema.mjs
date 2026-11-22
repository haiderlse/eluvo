// Turn the owner's data dictionary (C-Quest-schema.xlsx) into server/profile/schema.json.
//
//   node tools/profile/import-schema.mjs <path.xlsx>
//
// The sheet is the source of every label and allowed value. tools/profile/overrides.json holds only
// what the sheet cannot express (record sub-fields and required keys, limits for unbounded text, map keys). A type the
// script does not know stops it, naming the row, so a changed sheet is reviewed and never guessed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readXlsx } from '../../server/profile/xlsx.mjs';

const HEADINGS = ['Stage', 'Field name', 'Question or label shown', 'Type', 'Allowed values', 'Requirement', 'When collected', 'Why we need it', 'Sensitivity', 'Notes', 'Example'];

// The sheet's "Type" column, by exact string.
const TYPES = {
  'Text (email)': { type: 'email' },
  'Text, up to 24 characters': { type: 'text', maxLength: 24 },
  'Text, up to 30 characters': { type: 'text', maxLength: 30 },
  'Text, up to 200 characters': { type: 'text', maxLength: 200 },
  Text: { type: 'text' },
  'Free text': { type: 'text' },
  'Text (generated, then edited by them)': { type: 'text' },
  'Number plus text': { type: 'text' },
  Choice: { type: 'choice' },
  'Choice or text': { type: 'choice', allowOther: true },
  'Choice, one per part': { type: 'choice' },
  'Choice, one per foundation': { type: 'map', of: 'choice' },
  'Number per C': { type: 'map', of: 'number' },
  Choices: { type: 'map', of: 'text' },
  'Multiple choice': { type: 'multi' },
  'Multiple choice plus text': { type: 'multi', allowOther: true },
  'Yes/No, version, date': { type: 'consent' },
  'Yes/No, date': { type: 'consent' },
  'Yes/No, name, date': { type: 'consent' },
  'Yes/No, what is shared, date': { type: 'consent' },
  'List of up to 3': { type: 'list', maxItems: 3 },
  'List of up to 3 texts': { type: 'list', maxItems: 3 },
  'List of short texts': { type: 'list' },
  'List of texts': { type: 'list' },
  Record: { type: 'record' },
  'Record (one per quest)': { type: 'record' },
  'Record (one per part)': { type: 'record' },
  'Record (one per story)': { type: 'record' },
  'Record (one per job)': { type: 'record' },
  'Record (one per role)': { type: 'record' },
  'Record (one per task)': { type: 'record' },
  'Record (one per flag)': { type: 'record' },
  Percentage: { type: 'percent' },
  File: { type: 'file' },
  'Files or text': { type: 'file' },
  'Web address': { type: 'url' },
  'Postcode or region': { type: 'postcode' },
  ID: { type: 'id' },
  'Date and time': { type: 'datetime' },
};

const FIELD_TYPES = new Set(['email', 'text', 'choice', 'multi', 'consent', 'list', 'record', 'number', 'map', 'percent', 'file', 'id', 'datetime', 'url', 'postcode', 'phone', 'system']);
const TAKES_VALUES = new Set(['choice', 'multi', 'list', 'consent']);
const SUB_FIELD_DROPS = ['stage', 'requirement', 'sensitivity', 'collected', 'record'];

const cell = (row, i) => String(row?.[i] ?? '').trim();
const own = (obj, key) => obj !== null && typeof obj === 'object' && Object.hasOwn(obj, key);

function sheet(book, name) {
  if (!own(book, name)) throw new Error(`The file has no "${name}" tab.`);
  return book[name];
}

function readLists(rows) {
  // Columns A and B only. Column D is a stray list of stage names.
  const lists = new Map();
  for (const row of rows.slice(1)) {
    const name = cell(row, 0);
    const value = cell(row, 1);
    if (!name || !value) continue;
    if (!lists.has(name)) lists.set(name, []);
    lists.get(name).push(value);
  }
  return lists;
}

function parseStage(text, rowNumber) {
  if (text === 'All stages') return { id: 0, name: text };
  const m = /^([1-9]\d*)\s+(\S.*)$/.exec(text);
  if (!m) throw new Error(`Data dictionary row ${rowNumber}: unknown stage "${text}".`);
  return { id: Number(m[1]), name: m[2] };
}

// Overrides may point at a list in the sheet instead of retyping it.
function resolveLists(def, lists, where) {
  const { valuesFrom, keysFrom, ...rest } = def;
  const from = (name) => {
    if (!lists.has(name)) throw new Error(`${where}: the Lists tab has no values for "${name}".`);
    return [...lists.get(name)];
  };
  return {
    ...rest,
    ...(valuesFrom ? { values: from(valuesFrom) } : {}),
    ...(keysFrom ? { keys: from(keysFrom) } : {}),
  };
}

function withDefaults(field, defaults) {
  const itemMax = defaults.listItemMaxLength;
  const takesFreeItems = field.type === 'list' || ((field.type === 'multi' || field.type === 'choice') && field.allowOther);
  return {
    ...field,
    ...(takesFreeItems && itemMax && field.maxLength === undefined ? { maxLength: itemMax } : {}),
    ...(field.type === 'list' && defaults.listMaxItems && field.maxItems === undefined ? { maxItems: defaults.listMaxItems } : {}),
    ...(field.type === 'text' && defaults.textMaxLength && field.maxLength === undefined ? { maxLength: defaults.textMaxLength } : {}),
  };
}

function checkType(field, where) {
  if (!FIELD_TYPES.has(field.type)) throw new Error(`${where}: unknown type "${field.type}".`);
  return field;
}

function readFields(rows, lists, overrides) {
  const head = rows[0] ?? [];
  HEADINGS.forEach((h, i) => {
    if (cell(head, i) !== h) throw new Error(`Data dictionary: column ${i + 1} should be "${h}" but is "${cell(head, i)}".`);
  });
  const fieldOverrides = overrides.fields ?? {};
  const defaults = overrides.defaults ?? {};
  const stages = [];
  const fields = [];
  const seen = new Set();
  rows.slice(1).forEach((row, i) => {
    const rowNumber = i + 2;
    if (!row || row.every((c) => String(c ?? '').trim() === '')) return;
    const name = cell(row, 1);
    if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`Data dictionary row ${rowNumber}: bad field name "${name}".`);
    if (seen.has(name)) throw new Error(`Data dictionary row ${rowNumber}: the field "${name}" is listed twice.`);
    seen.add(name);
    const typeText = cell(row, 3);
    if (!own(TYPES, typeText)) {
      throw new Error(`Data dictionary row ${rowNumber} (${name}): unknown type "${typeText}". Add it to the table in tools/profile/import-schema.mjs after reviewing the sheet.`);
    }
    const stage = parseStage(cell(row, 0), rowNumber);
    if (!stages.some((s) => s.id === stage.id)) stages.push(stage);
    const mapped = TYPES[typeText];
    const listed = lists.get(name);
    const fromSheet = {
      name,
      stage: stage.id,
      label: cell(row, 2),
      ...mapped,
      requirement: cell(row, 5),
      sensitivity: cell(row, 8),
      collected: cell(row, 6),
      ...(listed && TAKES_VALUES.has(mapped.type) ? { values: [...listed] } : {}),
      ...(listed && mapped.type === 'map' && mapped.of === 'choice' ? { values: [...listed] } : {}),
      ...(listed && mapped.type === 'map' && mapped.of === 'text' ? { keys: [...listed] } : {}),
    };
    const override = own(fieldOverrides, name) ? resolveLists(fieldOverrides[name], lists, `overrides.fields.${name}`) : {};
    fields.push(checkType(withDefaults({ ...fromSheet, ...override }, defaults), `overrides.fields.${name}`));
  });
  for (const name of Object.keys(fieldOverrides)) {
    if (!seen.has(name)) throw new Error(`overrides.fields.${name}: the sheet has no field "${name}".`);
  }
  return { stages, fields };
}

function readRecords(fields, lists, overrides) {
  const recordOverrides = overrides.records ?? {};
  const defaults = overrides.defaults ?? {};
  const byName = new Map(fields.map((f) => [f.name, f]));
  const records = {};
  for (const field of fields) {
    if (field.type !== 'record') continue;
    const spec = own(recordOverrides, field.name) ? recordOverrides[field.name] : {};
    const subFields = {};
    for (const name of spec.from ?? []) {
      const source = byName.get(name);
      if (!source) throw new Error(`overrides.records.${field.name}: the sheet has no field "${name}".`);
      subFields[name] = Object.fromEntries(Object.entries(source).filter(([k]) => !SUB_FIELD_DROPS.includes(k)));
    }
    for (const [key, def] of Object.entries(spec.fields ?? {})) {
      const where = `overrides.records.${field.name}.${key}`;
      subFields[key] = checkType(withDefaults({ name: key, ...resolveLists(def, lists, where) }, defaults), where);
    }
    // The keys a record of this type cannot do without: all of `required`, and one of `requiredAny`.
    const keyLists = {};
    for (const list of ['required', 'requiredAny']) {
      if (spec[list] === undefined) continue;
      if (!Array.isArray(spec[list]) || spec[list].length === 0) throw new Error(`overrides.records.${field.name}.${list}: list the keys.`);
      for (const key of spec[list]) {
        if (!own(subFields, key)) throw new Error(`overrides.records.${field.name}.${list}: the record has no key "${key}".`);
      }
      keyLists[list] = [...spec[list]];
    }
    records[field.name] = { fields: subFields, ...keyLists };
  }
  for (const type of Object.keys(recordOverrides)) {
    if (!own(records, type)) throw new Error(`overrides.records.${type}: the sheet has no record field "${type}".`);
  }
  return records;
}

function readDenyList(rows) {
  return rows
    .slice(1)
    .filter((row) => cell(row, 0))
    .map((row) => ({ information: cell(row, 0), why: cell(row, 1), onlyIf: cell(row, 2) }));
}

function readSource(book) {
  const rows = own(book, 'Read me') ? book['Read me'] : [];
  return [cell(rows[0], 0).replace(/\.$/, ''), cell(rows[1], 0)].filter(Boolean).join('. ');
}

export function importSchema(xlsxBuf, overrides = {}) {
  const book = readXlsx(xlsxBuf);
  const dictionary = sheet(book, 'Data dictionary');
  const lists = readLists(sheet(book, 'Lists'));
  const { stages, fields } = readFields(dictionary, lists, overrides ?? {});
  return {
    source: readSource(book),
    stages,
    fields,
    records: readRecords(fields, lists, overrides ?? {}),
    denyList: readDenyList(sheet(book, 'Do not collect')),
  };
}

function main(argv) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const out = path.resolve(here, '..', '..', 'server', 'profile', 'schema.json');
  if (!argv[0]) {
    console.error('Usage: node tools/profile/import-schema.mjs <path to C-Quest-schema.xlsx>');
    process.exit(1);
  }
  try {
    const overrides = JSON.parse(fs.readFileSync(path.join(here, 'overrides.json'), 'utf8'));
    const schema = importSchema(fs.readFileSync(path.resolve(argv[0])), overrides);
    fs.writeFileSync(out, JSON.stringify(schema, null, 2) + '\n');
    process.stdout.write(`Wrote ${path.relative(process.cwd(), out)}: ${schema.fields.length} fields, ${Object.keys(schema.records).length} record types, ${schema.denyList.length} do-not-collect rows.\n`);
  } catch (error) {
    console.error(`Could not import the sheet. ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main(process.argv.slice(2));
