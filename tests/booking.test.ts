import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, isOpenDay, upcomingOpenDates, validateEmail, validateReservation } from '../src/shared/booking.ts';

const TODAY = '2026-10-08'; // a Thursday
const good = { date: '2026-10-24', seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada Lovelace', email: 'ada@example.com', consent: true };

test('accepts a valid reservation', () => {
  const r = validateReservation(good, TODAY);
  assert.equal(r.ok, true);
});

test('rejects closed days, past dates and out-of-window dates', () => {
  assert.ok(!isOpenDay('2026-10-12') && !isOpenDay('2026-10-13')); // Mon, Tue
  for (const date of ['2026-10-12', '2026-10-07', addDays(TODAY, 61), '2026-02-30', 'nope']) {
    const r = validateReservation({ ...good, date }, TODAY);
    assert.equal(r.ok, false, date);
  }
});

test('rejects bad party, seating, experience, email and missing consent', () => {
  for (const bad of [{ party: 0 }, { party: 15 }, { party: 1.5 }, { seating: '19:00' }, { experience: 'x' }, { email: 'a@b' }, { name: ' ' }, { consent: false }]) {
    assert.equal(validateReservation({ ...good, ...bad }, TODAY).ok, false, JSON.stringify(bad));
  }
});

test('never trusts wire types', () => {
  assert.equal(validateReservation(null, TODAY).ok, false);
  assert.equal(validateReservation({ ...good, name: { $ne: 1 } }, TODAY).ok, false);
});

test('upcomingOpenDates only returns open days', () => {
  const ds = upcomingOpenDates(TODAY, 10);
  assert.equal(ds.length, 10);
  assert.ok(ds.every(isOpenDay));
});

test('validateEmail normalises and rejects junk', () => {
  assert.equal(validateEmail('  A@Example.COM '), 'a@example.com');
  assert.equal(validateEmail('nope'), null);
});
