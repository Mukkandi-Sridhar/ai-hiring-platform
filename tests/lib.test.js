import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { toCsv, toIcs } from '../src/lib/download.js';
import { readDocx } from '../src/lib/resume.js';
import { generateSlots } from '../src/lib/slots.js';

const base = { from: '2027-03-05', to: '2027-03-08', start: '10:00', end: '11:30', minutes: 30, gap: 10, weekends: false };

test('slots respect length, breaks and weekends', () => {
  const times = generateSlots(base, 0); // Friday to Monday
  assert.equal(times.length, 4);
  assert.equal(new Date(times[1].startsAt) - new Date(times[0].endsAt), 10 * 60_000);
  assert.equal(generateSlots({ ...base, weekends: true }, 0).length, 8);
});

test('slots skip the past and bad settings', () => {
  assert.equal(generateSlots(base, Date.parse('2028-01-01')).length, 0);
  assert.equal(generateSlots({ ...base, minutes: 0 }, 0).length, 0);
  assert.equal(generateSlots({ ...base, to: '' }, 0).length, 0);
});

test('CSV cells are quoted and cannot run as formulas', () => {
  assert.equal(toCsv([['a "b", c', '=HYPERLINK("x")', null]]), `"a ""b"", c","'=HYPERLINK(""x"")",""`);
});

test('calendar files use UTC and escape text', () => {
  const ics = toIcs({ id: '1', startsAt: '2027-03-05T10:00:00+05:30', endsAt: '2027-03-05T10:30:00+05:30', title: 'A, B', meetingUrl: 'https://x.test' });
  assert.match(ics, /DTSTART:20270305T043000Z/);
  assert.match(ics, /SUMMARY:A\\, B/);
});

test('Word files are read as text', async () => {
  const xml = '<w:document><w:p><w:r><w:t>R&amp;D</w:t></w:r></w:p><w:p><w:t>Second &amp;lt; line</w:t></w:p></w:document>';
  assert.equal(await readDocx(zipSync({ 'word/document.xml': strToU8(xml) })), 'R&D\nSecond &lt; line\n');
  await assert.rejects(readDocx(zipSync({ 'other.txt': strToU8('x') })), /Not a Word document/);
});
