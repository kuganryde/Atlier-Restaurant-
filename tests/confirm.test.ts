import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-confirm-'));
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
const { createApp } = await import('../server/app.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');
const actions = await import('../server/bookingActions.ts');
const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.APP_URL = base;
after(() => { server.close(); fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });

const date = upcomingOpenDates(todayLocal(), 6)[4];
const body = { date, seating: '17:30', party: 3, experience: '11-Course Signature Tasting', name: 'Mei Ling', email: 'mei@example.com', consent: true };

test('a booking returns the links a guest needs: manage, calendar, Google Calendar', async () => {
  const r = await fetch(base + '/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.match(j.id, /^AO-[0-9A-F]{8}$/);
  assert.match(j.links.manage, /\/booking\?id=AO-/);
  assert.match(j.links.calendar, /\/booking\/calendar\.ics\?id=AO-/);
  assert.match(j.links.google, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);

  const ics = await fetch(j.links.calendar);
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get('content-type') ?? '', /text\/calendar/);
  assert.match(ics.headers.get('content-disposition') ?? '', /attachment; filename="atelier-ochre-AO-/);
  const text = (await ics.text()).replace(/\r\n /g, ''); // undo RFC 5545 line folding
  assert.match(text, /BEGIN:VEVENT/);
  assert.ok(text.includes(`DTSTART:${date.replace(/-/g, '')}T093000Z`), '17:30 Malaysia time is 09:30 UTC');
  assert.ok(text.includes('Kuala Lumpur'));

  const tampered = j.links.calendar.replace(/t=(\w)/, (_m: string, c: string) => 't=' + (c === '0' ? '1' : '0'));
  assert.equal((await fetch(tampered)).status, 404, 'a wrong token gets nothing');
  assert.equal((await fetch(base + '/booking/calendar.ics?id=AO-00000000&t=' + 'a'.repeat(32))).status, 404);

  await actions.cancelBooking(j.id, 'guest');
  assert.equal((await fetch(j.links.calendar)).status, 404, 'a cancelled booking no longer offers a calendar file');
});

test('the honeypot still looks like success but hands out no links', async () => {
  const r = await fetch(base + '/api/reservations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, website: 'http://spam.example' }) });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).links, undefined);
});
