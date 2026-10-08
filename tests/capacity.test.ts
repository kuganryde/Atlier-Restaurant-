import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-cap-'));
process.env.BOOKING_MAX_PENDING = '120';
process.env.BOOKING_MAX_PER_EMAIL_DAY = '3';
const { createReservation } = await import('../server/bookingService.ts');
const store = await import('../server/store.ts');
const { upcomingOpenDates, todayLocal, SEATS_PER_SEATING } = await import('../src/shared/booking.ts');

const [d1, d2] = upcomingOpenDates(todayLocal(), 3).slice(1);
const mk = (i: number, over = {}) => ({ date: d1, seating: '17:30', party: 1, experience: '11-Course Signature Tasting', name: `Guest ${i}`, email: `g${i}@example.com`, consent: true, ...over });

test('a stampede never oversells: 400 simultaneous bookings, exactly 14 seats are sold, the rest are refused cleanly', async () => {
  const outcomes = await Promise.all(Array.from({ length: 400 }, (_, i) => createReservation(mk(i), 'form')));
  const ok = outcomes.filter((o) => o.ok).length;
  const full = outcomes.filter((o) => !o.ok && o.code === 'full').length;
  const busy = outcomes.filter((o) => !o.ok && o.code === 'busy').length;
  assert.equal(ok, SEATS_PER_SEATING);
  assert.equal(ok + full + busy, 400); // nothing crashed, nothing lost, nothing unexplained
  assert.ok(busy > 0, 'the bounded queue should shed part of an instant 400-request burst');
  const left = store.availability(d1).find((s) => s.seating === '17:30')!.seatsLeft;
  assert.equal(left, 0);
  // The durable file agrees with the in-memory index.
  const lines = fs.readFileSync(path.join(process.env.DATA_DIR!, 'reservations.jsonl'), 'utf8').trim().split('\n');
  assert.equal(lines.length, SEATS_PER_SEATING);
});

test('party sizes are honoured against remaining seats', async () => {
  const a = await createReservation(mk(1001, { date: d2, party: 10 }), 'form');
  assert.ok(a.ok);
  const b = await createReservation(mk(1002, { date: d2, party: 5 }), 'form');
  assert.ok(!b.ok && b.code === 'full' && /Only 4 seats/.test(b.message));
});

test('one email cannot hoard seats: duplicate seating refused, daily cap enforced', async () => {
  const dates = upcomingOpenDates(todayLocal(), 8).slice(3);
  const email = 'hoarder@example.com';
  const r = [];
  for (const d of dates.slice(0, 4)) r.push(await createReservation(mk(2000, { email, date: d }), 'form'));
  assert.deepEqual(r.map((x) => x.ok), [true, true, true, false]);
  assert.ok(!r[3].ok && r[3].code === 'email_limit');
  const dupe = await createReservation(mk(2000, { email, date: dates[0] }), 'form');
  assert.ok(!dupe.ok && dupe.code === 'duplicate');
});

test('a duplicate refusal never leaks the existing booking reference', async () => {
  const d = upcomingOpenDates(todayLocal(), 9)[8];
  const first = await createReservation(mk(3000, { date: d }), 'form');
  assert.ok(first.ok);
  const again = await createReservation(mk(3000, { date: d }), 'form');
  assert.ok(!again.ok && again.code === 'duplicate');
  assert.ok(!/AO-[0-9A-F]{8}/.test(JSON.stringify(again)));
});

test('bookings survive a restart: a fresh process rebuilds its indexes from the file', () => {
  const before = store.reservationCount();
  assert.ok(before > 0);
  const code = "const s = await import('./server/store.ts'); console.log(JSON.stringify({ n: s.reservationCount(), left: s.availability(process.argv[1]).find((x) => x.seating === '17:30').seatsLeft }));";
  const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code, d1], { env: process.env, cwd: process.cwd() }).toString();
  const got = JSON.parse(out.trim().split('\n').pop()!);
  assert.equal(got.n, before);
  assert.equal(got.left, 0);
});
