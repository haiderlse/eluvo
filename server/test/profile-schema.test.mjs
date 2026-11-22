import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeZip, writeXlsx } from './helpers/zip-writer.mjs';
import { readZipEntry } from '../profile/zip.mjs';
import { readXlsx } from '../profile/xlsx.mjs';
import { importSchema } from '../../tools/profile/import-schema.mjs';
import { loadSchema, fieldOf, recordOf, STAGE1_BASICS } from '../profile/schema.mjs';

test('readZipEntry reads stored and deflated entries and returns null for a missing one', () => {
  const big = 'hello '.repeat(500);
  for (const deflate of [false, true]) {
    const zip = writeZip({ 'a.txt': 'alpha', 'dir/b.bin': Buffer.from([0, 1, 2, 255]), 'big.txt': big }, { deflate });
    assert.equal(readZipEntry(zip, 'a.txt').toString('utf8'), 'alpha');
    assert.deepEqual([...readZipEntry(zip, 'dir/b.bin')], [0, 1, 2, 255]);
    assert.equal(readZipEntry(zip, 'big.txt').toString('utf8'), big);
    assert.equal(readZipEntry(zip, 'missing.txt'), null);
  }
});

test('readZipEntry throws "bad zip" on truncated input', () => {
  const zip = writeZip({ 'a.txt': 'alpha '.repeat(100) }, { deflate: true });
  assert.throws(() => readZipEntry(zip.subarray(0, zip.length - 10), 'a.txt'), /bad zip/);
  assert.throws(() => readZipEntry(zip.subarray(40), 'a.txt'), /bad zip/);
  assert.throws(() => readZipEntry(Buffer.from('not a zip at all'), 'a.txt'), /bad zip/);
  assert.throws(() => readZipEntry(Buffer.alloc(0), 'a.txt'), /bad zip/);
  const corrupt = Buffer.from(zip);
  corrupt[35] ^= 0xff; // inside the compressed data
  assert.throws(() => readZipEntry(corrupt, 'a.txt'), /bad zip/);
});

test('readXlsx keeps column positions and reads shared and inline strings', () => {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const zip = writeZip(
    {
      'xl/workbook.xml': `<workbook ${ns}><sheets><sheet name="First &amp; best" sheetId="1" r:id="rId1"/><sheet r:id="rId2" sheetId="2" name="Second"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/other.xml" Id="rId2"/></Relationships>',
      'xl/sharedStrings.xml': `<sst ${ns}><si><t>x</t></si><si><r><t>rich </t></r><r><t xml:space="preserve">text</t></r></si></sst>`,
      'xl/worksheets/sheet1.xml': `<worksheet ${ns}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>y</t></is></c></row><row r="3"><c r="B3" t="s"><v>1</v></c><c r="D3"><f>1+1</f><v>14</v></c><c r="E3" s="2"/></row></sheetData></worksheet>`,
      'xl/worksheets/other.xml': `<worksheet ${ns}><sheetData><row r="1"><c r="AA1" t="inlineStr"><is><t>a &lt; b &amp; &#39;c&#x27;</t></is></c><c r="AB1" t="str"><v>formula text</v></c></row></sheetData></worksheet>`,
    },
    { deflate: true },
  );
  const book = readXlsx(zip);
  assert.deepEqual(Object.keys(book), ['First & best', 'Second']);
  assert.deepEqual(book['First & best'], [['x', '', 'y'], [], ['', 'rich text', '', '14', '']]);
  const row = book.Second[0];
  assert.equal(row.length, 28);
  assert.equal(row[26], "a < b & 'c'");
  assert.equal(row[27], 'formula text');
  assert.throws(() => readXlsx(writeZip({ 'readme.txt': 'no workbook here' })), /bad xlsx/);
});

const HEAD = ['Stage', 'Field name', 'Question or label shown', 'Type', 'Allowed values', 'Requirement', 'When collected', 'Why we need it', 'Sensitivity', 'Notes', 'Example'];
const mini = (rows) =>
  writeXlsx({
    'Read me': [['Mini sheet'], ['Draft 0.']],
    'Data dictionary': [HEAD, ...rows],
    Lists: [
      ['Field name', 'Allowed value', '', 'Stages'],
      ['colour', 'Red', '', '1 First'],
      ['colour', 'Blue (more to come)', '', 'All stages'],
      ['likes', 'Tea'],
      ['likes', 'Coffee'],
    ],
    'Do not collect': [['Information', 'Why not', 'Only collect if'], ['Shoe size', 'Not needed.', 'Never.']],
  });

test('importSchema maps a mini sheet: choice values from Lists, stage numbers, and fails on an unknown type', () => {
  const rows = [
    ['1 First', 'nick', 'What should I call you?', 'Text, up to 24 characters', 'Any', 'Essential', 'Sign-up', 'Why', 'Personal', '', 'Sam'],
    ['1 First', 'colour', 'Pick one', 'Choice', 'Red; Blue', 'Essential', 'Sign-up', 'Why', 'No', '', 'Red'],
    ['2 Second', 'likes', 'Pick some', 'Multiple choice plus text', 'Tea; Coffee', 'Optional', 'Later', 'Why', 'No', '', ''],
    ['2 Second', 'top3', 'Top three', 'List of up to 3', 'Own words', 'Built in the game', 'Later', 'Why', 'No', '', ''],
    ['2 Second', 'jobs', 'Jobs', 'Record (one per job)', 'Role; how long', 'Essential', 'Later', 'Why', 'Personal', '', ''],
    ['All stages', 'agree', 'I agree', 'Yes/No, version, date', 'Must be Yes', 'Essential', 'Sign-up', 'Why', 'No', '', ''],
  ];
  const overrides = {
    defaults: { listItemMaxLength: 120 },
    fields: { agree: { values: ['Yes'] }, nick: { quote: true } },
    records: { jobs: { fields: { role: { label: 'Role', type: 'text', maxLength: 60 }, kind: { label: 'Kind', type: 'choice', valuesFrom: 'colour' } } } },
  };
  const s = importSchema(mini(rows), overrides);
  assert.equal(s.source, 'Mini sheet. Draft 0.');
  assert.deepEqual(s.stages, [{ id: 1, name: 'First' }, { id: 2, name: 'Second' }, { id: 0, name: 'All stages' }]);
  assert.deepEqual(s.fields.map((f) => [f.name, f.stage, f.type]), [
    ['nick', 1, 'text'], ['colour', 1, 'choice'], ['likes', 2, 'multi'], ['top3', 2, 'list'], ['jobs', 2, 'record'], ['agree', 0, 'consent'],
  ]);
  const by = Object.fromEntries(s.fields.map((f) => [f.name, f]));
  assert.deepEqual(by.nick, {
    name: 'nick', stage: 1, label: 'What should I call you?', type: 'text', requirement: 'Essential', sensitivity: 'Personal', collected: 'Sign-up', maxLength: 24, quote: true,
  });
  assert.deepEqual(by.colour.values, ['Red', 'Blue (more to come)']); // the Lists tab, not the summary column; column D ignored
  assert.deepEqual(by.likes.values, ['Tea', 'Coffee']);
  assert.equal(by.likes.allowOther, true);
  assert.equal(by.top3.maxItems, 3);
  assert.equal(by.top3.maxLength, 120);
  assert.deepEqual(by.agree.values, ['Yes']);
  assert.deepEqual(Object.keys(s.records), ['jobs']);
  assert.deepEqual(s.records.jobs.fields.role, { name: 'role', label: 'Role', type: 'text', maxLength: 60 });
  assert.deepEqual(s.records.jobs.fields.kind.values, ['Red', 'Blue (more to come)']);
  assert.deepEqual(s.denyList, [{ information: 'Shoe size', why: 'Not needed.', onlyIf: 'Never.' }]);

  const bad = [...rows, ['2 Second', 'mood', 'Mood', 'Slider 1 to 5', '', 'Optional', '', '', 'No', '', '']];
  assert.throws(() => importSchema(mini(bad), overrides), /row 8.*mood.*Slider 1 to 5/);
  assert.throws(() => importSchema(mini(rows), { fields: { nope: { maxLength: 3 } } }), /nope/);
  assert.throws(() => importSchema(mini(rows), { records: { nope: { fields: {} } } }), /nope/);
  assert.throws(() => importSchema(mini([...rows, rows[0]]), overrides), /nick/); // the same field twice
  // required keys come from the overrides and must be keys of the record
  const jobs = overrides.records.jobs;
  const withKeys = importSchema(mini(rows), { ...overrides, records: { jobs: { ...jobs, required: ['role'], requiredAny: ['role', 'kind'] } } });
  assert.deepEqual(withKeys.records.jobs.required, ['role']);
  assert.deepEqual(withKeys.records.jobs.requiredAny, ['role', 'kind']);
  assert.equal(s.records.jobs.required, undefined);
  assert.throws(() => importSchema(mini(rows), { ...overrides, records: { jobs: { ...jobs, required: ['boss'] } } }), /jobs\.required.*boss/);
  assert.throws(() => importSchema(mini(rows), { ...overrides, records: { jobs: { ...jobs, requiredAny: [] } } }), /jobs\.requiredAny/);
  assert.throws(() => importSchema(writeXlsx({ Other: [['x']] }), {}), /Data dictionary/);
});

test('the committed schema.json matches the owner sheet', () => {
  const s = loadSchema();
  assert.equal(s.fields.length, 74);
  assert.deepEqual(s.stages.map((x) => x.id), [1, 2, 3, 4, 5, 6, 0]);
  assert.deepEqual(fieldOf('age_band').values, ['17 and under', '18 to 25', '26 to 40', '41 and over']);
  assert.equal(fieldOf('first_name').maxLength, 24);
  assert.ok(recordOf('tasks').fields.type.values.includes('Small action'));
  assert.equal(fieldOf('part_voice').record, 'parts');
  assert.equal(s.denyList.length, 10);
  assert.equal(fieldOf('world').values[2], 'Office and admin (more to come)');
});

test('schema.json: every field has a known type, records have their sub-fields, and lookups are safe', () => {
  const s = loadSchema();
  assert.equal(loadSchema(), s); // cached
  const TYPES = new Set(['email', 'text', 'choice', 'multi', 'consent', 'list', 'record', 'number', 'map', 'percent', 'file', 'id', 'datetime', 'url', 'postcode', 'phone', 'system']);
  for (const f of s.fields) {
    assert.ok(TYPES.has(f.type), `${f.name}: ${f.type}`);
    assert.ok(f.label && f.requirement && f.sensitivity, f.name);
    if (f.type === 'text') assert.ok(f.maxLength > 0, `${f.name} has a limit`);
    if (f.type === 'choice' && !f.allowOther) assert.ok(f.values?.length > 0, `${f.name} has values`);
    if (f.type === 'record') assert.ok(Object.keys(recordOf(f.name).fields).length > 0, `${f.name} has sub-fields`);
  }
  assert.deepEqual(Object.keys(s.records).sort(), ['c_stories', 'foundation_quests', 'outcomes', 'parts', 'roles_shared', 'support_flags', 'task_inner_log', 'tasks', 'work_history']);
  assert.deepEqual(Object.keys(recordOf('parts').fields), ['part_voice', 'part_name', 'part_says', 'part_triggers', 'part_job', 'part_fear', 'part_loudness', 'feeling_toward_part', 'c_to_build']);
  const eightCs = ['Calm', 'Curiosity', 'Clarity', 'Compassion', 'Confidence', 'Courage', 'Creativity', 'Connectedness'];
  assert.deepEqual(fieldOf('c_to_build').values, eightCs);
  assert.deepEqual(fieldOf('c_level').keys, eightCs);
  assert.deepEqual(fieldOf('foundation_status').keys, ['Values', 'Purpose', 'Goals']);
  assert.equal(fieldOf('region').type, 'postcode');
  assert.equal(fieldOf('phone').type, 'phone');
  assert.equal(fieldOf('linkedin_url').type, 'url');
  for (const name of ['part_says', 'part_fear', 'values_evidence', 'goals']) assert.equal(fieldOf(name).quote, true, name);
  assert.equal(recordOf('foundation_quests').fields.response.quote, true);
  assert.equal(recordOf('c_stories').fields.reflection.quote, true);
  assert.equal(fieldOf('part_job').maxLength, 200);
  assert.equal(fieldOf('strategy_summary').maxLength, 600);
  assert.equal(fieldOf('nope'), undefined);
  assert.equal(fieldOf('toString'), undefined);
  assert.equal(recordOf('constructor'), undefined);
  assert.deepEqual(STAGE1_BASICS, ['first_name', 'age_band', 'situation', 'experience_level', 'world', 'pace_preference', 'accessibility_prefs']);
  for (const name of STAGE1_BASICS) assert.equal(fieldOf(name).stage, 1);
});
