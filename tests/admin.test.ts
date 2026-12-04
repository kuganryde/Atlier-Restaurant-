import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-admin-'));
process.env.DATA_DIR = DIR;
process.env.AI_MONTHLY_CAP_USD = '1';
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');
const store = await import('../server/store.ts');
const admin = await import('../server/admin.ts');
const { createReservation } = await import('../server/bookingService.ts');
after(() => fs.rmSync(DIR, { recursive: true, force: true }));

const dates = upcomingOpenDates(todayLocal(), 12);
const mk = (over: Record<string, unknown> = {}) => ({ date: dates[3], seating: '20:45', party: 2, experience: '11-Course Signature Tasting', name: 'Ada', email: `a${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });
const left = (date: string, seating: string) => store.availability(date).find((s) => s.seating === seating)!.seatsLeft;

test('closing a seating takes it off sale: availability is 0 and a booking is refused', async () => {
  const d = dates[4];
  assert.equal(left(d, '17:30'), 14);
  admin.setCap(d, '17:30', 0, 'Private buyout');
  assert.equal(left(d, '17:30'), 0);
  assert.equal(left(d, '20:45'), 14, 'the other seating is untouched');
  const r = await createReservation(mk({ date: d, seating: '17:30' }), 'form');
  assert.equal(r.ok, false);
  admin.setCap(d, '17:30', null);
  assert.equal(left(d, '17:30'), 14, 'clearing the override restores the counter');
  assert.ok((await createReservation(mk({ date: d, seating: '17:30' }), 'form')).ok);
});

test('holding seats back caps what can be sold, and a booking can never exceed it', async () => {
  const d = dates[5];
  admin.setCap(d, '20:45', 6);
  assert.equal(left(d, '20:45'), 6);
  assert.equal((await createReservation(mk({ date: d, party: 7 }), 'form')).ok, false);
  assert.ok((await createReservation(mk({ date: d, party: 4 }), 'form')).ok);
  assert.equal(left(d, '20:45'), 2);
  assert.equal((await createReservation(mk({ date: d, party: 3 }), 'form')).ok, false);
  assert.ok((await createReservation(mk({ date: d, party: 2 }), 'form')).ok);
  assert.equal(left(d, '20:45'), 0);
});

test('lowering the cap below what is already booked sells nothing more and never goes negative', async () => {
  const d = dates[6];
  assert.ok((await createReservation(mk({ date: d, party: 8 }), 'form')).ok);
  admin.setCap(d, '20:45', 3);
  assert.equal(left(d, '20:45'), 0);
  assert.equal((await createReservation(mk({ date: d, party: 1 }), 'form')).ok, false);
});

test('a waitlist offer respects the cap when seats are freed', async () => {
  const d = dates[7];
  admin.setCap(d, '20:45', 2);
  const a = await createReservation(mk({ date: d, party: 2 }), 'form');
  assert.ok(a.ok);
  const w = await store.joinWaitlist({ date: d, seating: '20:45', party: 2, experience: '11-Course Signature Tasting', name: 'Wait', email: 'wait@example.com' });
  assert.ok(w.ok);
  admin.setCap(d, '20:45', 1); // owner tightens, then the guest cancels: still nothing to offer a party of 2
  const c = await store.cancel((a as any).record.id, 'guest');
  assert.ok(c.ok);
  assert.equal(c.offers.length, 0);
  const { setCapacity } = await import('../server/bookingActions.ts');
  const out = await setCapacity(d, '20:45', 2);
  assert.equal(out.offers, 1, 'raising the cap offers the freed seats to the waitlist straight away');
});

test('overrides are validated and persisted to the log', () => {
  assert.throws(() => admin.setCap(dates[0], '17:30', 15));
  assert.throws(() => admin.setCap(dates[0], '17:30', -1));
  assert.throws(() => admin.setCap(dates[0], '12:00' as any, 4));
  const lines = fs.readFileSync(path.join(DIR, 'admin.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.ok(lines.some((e) => e.type === 'cap' && e.date === dates[4] && e.cap === 0 && e.note === 'Private buyout'));
  assert.ok(admin.listCaps(dates[0]).some((c) => c.date === dates[5] && c.cap === 6));
});

test('agents: spend caps, switches, and deterministic agents that never spend', () => {
  assert.equal(admin.mayRun('guestCare'), true, 'a deterministic agent runs with no LLM budget');
  assert.equal(admin.mayRun('concierge'), true);
  admin.addRun({ agent: 'concierge', status: 'ok', summary: 'chat', tokensIn: 1000, tokensOut: 200, costUsd: 0.6, durationMs: 900 });
  assert.equal(admin.mayRun('concierge'), true, 'under the $1 cap');
  admin.addRun({ agent: 'concierge', status: 'ok', summary: 'chat', tokensIn: 1000, tokensOut: 200, costUsd: 0.5, durationMs: 900 });
  assert.equal(admin.mayRun('concierge'), false, 'over the monthly cap');
  assert.ok(admin.monthSpendUsd('concierge') > 1);
  admin.setAgent('concierge', { monthlyCapUsd: 5 });
  assert.equal(admin.mayRun('concierge'), true, 'raising the cap re-opens it');
  admin.setAgent('guestCare', { enabled: false });
  assert.equal(admin.mayRun('guestCare'), false);
  admin.setAgent('guestCare', { enabled: true });
  assert.throws(() => admin.setAgent('reporting', { monthlyCapUsd: -3 }));
  // spend from an earlier month does not count
  const old = admin.addRun({ agent: 'reporting', status: 'ok', summary: 'old', tokensIn: 1, tokensOut: 1, costUsd: 99, durationMs: 1 }, '2020-01-05T00:00:00.000Z');
  assert.ok(old.id);
  assert.equal(admin.monthSpendUsd('reporting'), 0);
});

test('drafts wait for a decision and VIP flags are case-insensitive', () => {
  const d = admin.addDraft({ kind: 'inquiry-reply', inquiryId: 'inq_1', category: 'private-dining', subject: 'Re: Dinner for twenty', body: 'Thank you for your enquiry.' });
  assert.equal(d.status, 'pending');
  assert.equal(admin.listDrafts('pending').length, 1);
  admin.setDraftStatus(d.id, 'sent');
  assert.equal(admin.listDrafts('pending').length, 0);
  assert.equal(admin.getDraft(d.id)!.status, 'sent');
  admin.setVip('Grace@Example.com', true, 'Regular, window seat');
  assert.equal(admin.getVip('grace@example.com')!.note, 'Regular, window seat');
  admin.setVip('grace@example.com', false);
  assert.equal(admin.getVip('grace@example.com'), undefined);
});
