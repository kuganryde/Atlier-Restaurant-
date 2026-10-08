import test from 'node:test';
import assert from 'node:assert/strict';
import { googleCalendarUrl, reservationIcs } from '../server/ics.ts';

const r = { id: 'AO-ABCD1234', date: '2026-10-24', seating: '20:45', party: 4, experience: '11-Course Signature Tasting; with, special chars', name: 'Ada', email: 'a@example.com', createdAt: '2026-10-01T00:00:00Z' } as any;

test('calendar file: correct UTC time for a Malaysia (+08:00) dinner, valid structure, CRLF', () => {
  const ics = reservationIcs(r, 'https://example.com/booking?id=AO-ABCD1234&t=abc', Date.parse('2026-10-01T00:00:00Z'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART:20261024T124500Z'), '20:45 MYT is 12:45 UTC');
  assert.ok(ics.includes('DTEND:20261024T154500Z'), 'blocks three hours');
  assert.ok(ics.includes('UID:AO-ABCD1234@atelierochre'));
  assert.ok(ics.includes('\;') && ics.includes('\\,'), 'special characters are escaped');
  assert.ok(!/[^\r]\n/.test(ics), 'only CRLF line breaks');
});

test('calendar file: no line exceeds 75 octets and unfolding restores the text', () => {
  const ics = reservationIcs({ ...r, experience: 'Café é '.repeat(30) }, 'https://example.com/' + 'x'.repeat(200));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `too long: ${line.length}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('Café é Café é'), 'multi-byte characters survive folding');
});

test('Google Calendar link carries the right time window', () => {
  const u = new URL(googleCalendarUrl(r));
  assert.equal(u.searchParams.get('dates'), '20261024T124500Z/20261024T154500Z');
  assert.match(u.searchParams.get('text')!, /Atelier Ochre/);
});
