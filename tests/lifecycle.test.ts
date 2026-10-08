import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { execFileSync } from 'child_process';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-life-'));
process.env.DATA_DIR = DIR;
process.env.RESEND_API_KEY = 're_test_key_000000000000';
process.env.MAIL_RATE_PER_SEC = '1000';
process.env.MAIL_RETRY_BASE_MS = '5';
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';

const { upcomingOpenDates, todayLocal, slotStartMs } = await import('../src/shared/booking.ts');
// Each test uses its own nights so they cannot influence each other (counts below are per-booking, not global).
const dates = upcomingOpenDates(todayLocal(), 30);
const HOUR = 3600_000;

// A booking made only ~10h before service (so no 48h reconfirmation applies) has to be seeded:
// the live API always stamps createdAt with the real clock.
const seed = { id: 'AO-SEED0001', date: dates[6], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Seed Late', email: 'late@example.com', createdAt: new Date(slotStartMs(dates[6], '17:30') - 10 * HOUR).toISOString() };
fs.writeFileSync(path.join(DIR, 'reservations.jsonl'), JSON.stringify(seed) + '\n');

const store = await import('../server/store.ts');
const { createReservation } = await import('../server/bookingService.ts');
const actions = await import('../server/bookingActions.ts');
const { createApp } = await import('../server/app.ts');
const { manageUrl, offerUrl } = await import('../server/links.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.APP_URL = base; // links in emails now point at this server

const emails: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  if (String(url).startsWith('https://api.resend.com')) {
    emails.push(JSON.parse(init.body));
    return new Response('{"id":"x"}', { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;
after(() => { server.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = async (n = 1) => { for (let i = 0; i < 150 && emails.length < n; i++) await sleep(20); await sleep(40); };
const mk = (over: Record<string, unknown> = {}) => ({ date: dates[2], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada Lovelace', email: `g${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });
const book = async (over: Record<string, unknown> = {}) => { const o = await createReservation(mk(over), 'form'); assert.ok(o.ok, JSON.stringify(o)); return o.record; };
const left = (date: string, seating: string) => store.availability(date).find((s) => s.seating === seating)!.seatsLeft;
const subjects = () => emails.map((e) => e.subject as string);
const path_ = (u: string) => { const x = new URL(u); return x.pathname + x.search; };

test('cancelling releases the seats, emails guest and staff, and the guest can rebook the same slot', async () => {
  emails.length = 0;
  const r = await book({ date: dates[1], party: 6, email: 'cancel@example.com' });
  assert.equal(left(dates[1], '17:30'), 8);
  const c = await actions.cancelBooking(r.id, 'guest');
  assert.ok(c.ok);
  assert.equal(left(dates[1], '17:30'), 14);
  assert.deepEqual(await actions.cancelBooking(r.id, 'guest'), { ok: false, reason: 'already' });
  await settle(3);
  assert.ok(subjects().some((s) => /cancelled/i.test(s)) && emails.some((e) => e.to === 'cancel@example.com'));
  // not blocked by the duplicate rule any more
  assert.ok((await createReservation(mk({ date: dates[1], email: 'cancel@example.com' }), 'form')).ok);
});

test('changing a booking moves seats between slots; full, invalid and past targets are refused', async () => {
  const r = await book({ date: dates[3], seating: '17:30', party: 4 });
  assert.equal(left(dates[3], '17:30'), 10);
  const m = await actions.changeBooking(r.id, { date: dates[4], seating: '20:45', party: 3 });
  assert.ok(m.ok);
  assert.equal(left(dates[3], '17:30'), 14);
  assert.equal(left(dates[4], '20:45'), 11);
  // same slot, smaller party is allowed (own seats do not count against it)
  assert.ok((await actions.changeBooking(r.id, { date: dates[4], seating: '20:45', party: 2 })).ok);
  assert.equal(left(dates[4], '20:45'), 12);
  await book({ date: dates[5], seating: '20:45', party: 14 });
  const full = await actions.changeBooking(r.id, { date: dates[5], seating: '20:45', party: 2 });
  assert.ok(!full.ok && full.reason === 'full');
  assert.ok(!(await actions.changeBooking(r.id, { date: '2020-01-01', seating: '17:30', party: 2 })).ok);
  assert.ok(!(await actions.changeBooking(r.id, { date: dates[4], seating: '17:30', party: 99 })).ok);
  assert.equal(left(dates[4], '20:45'), 12, 'failed changes touched nothing');
});

test('WAITLIST: only for full nights, first come first served, offers HOLD seats, accept/decline/expiry cascade', async () => {
  emails.length = 0;
  const d = dates[7];
  const big = await book({ date: d, seating: '17:30', party: 14, email: 'big@example.com' });
  const w = (name: string, party: number, over: Record<string, unknown> = {}) => actions.joinWaitlist(mk({ date: d, seating: '17:30', party, name, email: `${name}@example.com`, ...over }));

  // seats available elsewhere: they should book, not queue
  assert.ok(!(await actions.joinWaitlist(mk({ date: dates[8], seating: '17:30' }))).ok);

  const a = await w('anna', 8); const b = await w('ben', 8); const c = await w('chloe', 2);
  assert.ok(a.ok && b.ok && c.ok);
  assert.equal(a.ok && a.position, 1); assert.equal(c.ok && c.position, 3);
  assert.ok(!(await w('anna', 8)).ok, 'duplicate refused');

  await actions.cancelBooking(big.id, 'guest');
  // 14 free: anna (8) and chloe (2) fit in FIFO order; ben (8) does not fit the remaining 6
  const aId = a.ok ? a.id : '', bId = b.ok ? b.id : '', cId = c.ok ? c.id : '';
  assert.equal(store.getWaitlistEntry(aId)!.status, 'offered');
  assert.equal(store.getWaitlistEntry(bId)!.status, 'waiting');
  assert.equal(store.getWaitlistEntry(cId)!.status, 'offered');
  assert.equal(left(d, '17:30'), 4, 'offered seats are held: nobody can walk in and take them');
  assert.ok(!(await createReservation(mk({ date: d, party: 5 }), 'form')).ok);
  assert.ok((await createReservation(mk({ date: d, party: 4 }), 'form')).ok);
  await settle(8);
  assert.ok(subjects().some((s) => /A seat has opened/.test(s)));

  // chloe claims: the hold becomes a booking, no double counting
  const claimed = await actions.acceptOffer(cId);
  assert.ok(claimed.ok);
  assert.equal(left(d, '17:30'), 0);
  assert.ok(!(await actions.acceptOffer(cId)).ok, 'cannot claim twice');

  // anna declines: her 8 seats are offered to ben
  await actions.declineOffer(aId);
  assert.equal(store.getWaitlistEntry(bId)!.status, 'offered');

  // ben never answers: after the hold lapses the sweep expires him and frees the seats
  const sw = await store.sweepWaitlist(Date.now() + 31 * 60_000);
  assert.deepEqual(sw.expired.map((e) => e.id), [bId]);
  assert.equal(left(d, '17:30'), 8);
});

test('waitlist limits: at most 3 active entries per email', async () => {
  const email = 'eager@example.com';
  const full = [];
  for (const d of dates.slice(14, 18)) { full.push(await book({ date: d, seating: '17:30', party: 14 })); }
  const res = [];
  for (const d of dates.slice(14, 18)) res.push(await actions.joinWaitlist(mk({ date: d, seating: '17:30', party: 2, email })));
  assert.deepEqual(res.map((r) => r.ok), [true, true, true, false]);
});

test('REMINDERS: 48h ask, 30h nudge, release at 24h, each sent exactly once; reconfirm protects the seat', async () => {
  emails.length = 0;
  const d = dates[10];
  const r1 = await book({ date: d, seating: '20:45', party: 2, email: 'quiet@example.com' });      // never answers
  const r2 = await book({ date: d, seating: '20:45', party: 2, email: 'loyal@example.com' });      // reconfirms
  await actions.reconfirmBooking(r2.id);
  const start = slotStartMs(d, '20:45');
  const to = (email: string, re: RegExp) => emails.filter((e) => e.to === email && re.test(e.subject)).length;

  await actions.tick(start - 49 * HOUR);
  await settle(1);
  assert.equal(store.getReservation(r1.id)!.reminders?.r48, undefined, 'too early');

  await actions.tick(start - 47 * HOUR);
  await actions.tick(start - 46 * HOUR);               // a second pass must not repeat it
  await settle(1);
  assert.equal(to('quiet@example.com', /reconfirm/i), 1, 'the unconfirmed guest is asked exactly once');
  assert.equal(to('loyal@example.com', /reconfirm/i), 0, 'a reconfirmed guest is never asked');

  await actions.tick(start - 29 * HOUR);
  await actions.tick(start - 28 * HOUR);
  await settle(2);
  assert.equal(to('quiet@example.com', /Last chance/i), 1);

  await actions.tick(start - 23 * HOUR);               // deadline passed
  await actions.tick(start - 22 * HOUR);
  assert.equal(store.getReservation(r1.id)!.status, 'cancelled');
  assert.equal(store.getReservation(r1.id)!.cancelledBy, 'system');
  assert.notEqual(store.getReservation(r2.id)!.status, 'cancelled', 'reconfirmed guest keeps the seat');
  await settle(1);
  assert.equal(to('quiet@example.com', /released/i), 1);

  await actions.tick(start - 3 * HOUR);
  await actions.tick(start - 2 * HOUR);
  await settle(1);
  assert.equal(to('loyal@example.com', /Tonight/), 1, 'day-of reminder, once');
  assert.equal(to('quiet@example.com', /Tonight/), 0, 'a released guest gets no reminder');
});

test('REMINDERS: a booking made inside the 48h window needs no reconfirmation, and is never auto-released', async () => {
  emails.length = 0;
  const start = slotStartMs(seed.date, '17:30');
  const s = await actions.tick(start - 20 * HOUR); // would be past the 24h deadline for a normal booking
  assert.equal(s.released, 0);
  assert.equal(store.getReservation(seed.id)!.status, undefined);
  assert.equal((await actions.tick(start - 3 * HOUR)).dayOf, 1);
});

test('a released seat cascades to the waitlist automatically', async () => {
  emails.length = 0;
  const d = dates[11];
  const hog = await book({ date: d, seating: '17:30', party: 14, email: 'hog@example.com' });
  const waiter = await actions.joinWaitlist(mk({ date: d, seating: '17:30', party: 4, email: 'hopeful@example.com' }));
  assert.ok(waiter.ok);
  const out = await actions.tick(slotStartMs(d, '17:30') - 23 * HOUR);
  assert.ok(out.released >= 1);
  assert.equal(store.getWaitlistEntry(waiter.ok ? waiter.id : '')!.status, 'offered');
  await settle(1);
  assert.ok(emails.some((e) => e.to === 'hopeful@example.com' && /A seat has opened/.test(e.subject)));
  void hog;
});

test('SELF-SERVICE PAGES: signed links work, tampering is refused, and actions need POST', async () => {
  const r = await book({ date: dates[12], seating: '20:45', party: 2, email: 'page@example.com' });
  const link = path_(manageUrl(r.id));
  const page = await realFetch(base + link);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes(r.id) && html.includes('Yes, I will be there') && html.includes('Cancel this reservation'));
  assert.ok(!html.includes('page@example.com'), 'the page never echoes the guest email');

  assert.equal((await realFetch(base + link.replace(/t=(\w)/, (_m, c) => 't=' + (c === '0' ? '1' : '0')))).status, 400);
  assert.equal((await realFetch(base + '/booking?id=AO-NOPE&t=' + 'a'.repeat(32))).status, 400);

  const form = (extra: Record<string, string>) => { const u = new URL(base + link); return new URLSearchParams({ id: u.searchParams.get('id')!, t: u.searchParams.get('t')!, ...extra }); };
  const post = (p: string, body: URLSearchParams) => realFetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });

  assert.match(await (await post('/booking/reconfirm', form({}))).text(), /reconfirmed/i);
  assert.ok(store.getReservation(r.id)!.reconfirmedAt);
  assert.match(await (await post('/booking/change', form({ date: dates[12], seating: '17:30', party: '3' }))).text(), /updated/i);
  assert.equal(store.getReservation(r.id)!.party, 3);
  const bad = await post('/booking/change', form({ date: '2020-01-01', seating: '17:30', party: '3' }));
  assert.equal(bad.status, 409);
  assert.match(await (await post('/booking/cancel', form({}))).text(), /cancelled/i);
  assert.equal(store.getReservation(r.id)!.status, 'cancelled');
  assert.equal(left(dates[12], '17:30'), 14);
});

test('WAITLIST OFFER PAGE: a guest claims the held seats through the emailed link', async () => {
  emails.length = 0;
  const d = dates[13];
  await book({ date: d, seating: '17:30', party: 14, email: 'blocker1@example.com' });
  const second = await book({ date: d, seating: '20:45', party: 14, email: 'blocker2@example.com' });
  const w = await actions.joinWaitlist(mk({ date: d, seating: 'any', party: 2, email: 'claimer@example.com', name: 'Claire Claimer' }));
  assert.ok(w.ok);
  const wid = w.ok ? w.id : '';
  assert.equal(store.getWaitlistEntry(wid)!.status, 'waiting');
  await actions.cancelBooking(second.id, 'guest'); // frees the 20:45 seating
  assert.equal(store.getWaitlistEntry(wid)!.status, 'offered');
  assert.equal(store.getWaitlistEntry(wid)!.offerSeating, '20:45');

  const link = path_(offerUrl(wid));
  const page = await realFetch(base + link);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Claim these seats/);
  assert.equal((await realFetch(base + link.replace(/t=(\w)/, (_m, c) => 't=' + (c === '0' ? '1' : '0')))).status, 400);

  const u = new URL(base + link);
  const body = new URLSearchParams({ id: u.searchParams.get('id')!, t: u.searchParams.get('t')! });
  const done = await realFetch(base + '/waitlist/accept', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  assert.equal(done.status, 200);
  assert.match(await done.text(), /Your seat is confirmed/);
  const entry = store.getWaitlistEntry(wid)!;
  assert.equal(entry.status, 'accepted');
  assert.equal(store.getReservation(entry.reservationId!)!.seating, '20:45');
  await settle(1);
  assert.ok(emails.some((e) => e.to === 'claimer@example.com' && /Your reservation at Atelier Ochre/.test(e.subject)), 'normal confirmation email follows');
  // a second click on the same link cannot book twice
  const again = await realFetch(base + '/waitlist/accept', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  assert.equal(again.status, 409);
});

test('persisted state: a fresh process sees cancellations, reconfirmations and reminders', () => {
  const code = "const s = await import('./server/store.ts'); console.log(JSON.stringify({ n: s.reservationCount(), seed: s.getReservation('AO-SEED0001')?.reminders ?? null }));";
  const out = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], { env: process.env, cwd: process.cwd() }).toString();
  const got = JSON.parse(out.trim().split('\n').pop()!);
  assert.equal(got.n, store.reservationCount());
  assert.ok(got.seed && got.seed.r4, 'the day-of reminder was recorded and survives a restart');
});
