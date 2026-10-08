import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-staff-'));
process.env.DATA_DIR = DIR;
process.env.RESEND_API_KEY = 're_test_key_000000000000';
process.env.MAIL_RATE_PER_SEC = '1000';
process.env.MAIL_RETRY_BASE_MS = '5';
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
process.env.STAFF_PASSWORD = 'correct horse battery';
process.env.STAFF_LOGINS_PER_MIN = '20'; // the suite signs in many times from one address

const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');
const dates = upcomingOpenDates(todayLocal(), 20);
const main = dates[6]; // a future night, so every seating is still bookable whatever time the suite runs
const store = await import('../server/store.ts');
const { createReservation } = await import('../server/bookingService.ts');
const { createApp } = await import('../server/app.ts');
const { toCsv } = await import('../server/staff.ts');
const { briefMail, maybeSendBrief, resetBriefForTests } = await import('../server/brief.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
process.env.APP_URL = base;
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
const settle = async (n: number) => { for (let i = 0; i < 150 && emails.length < n; i++) await sleep(20); await sleep(40); };
const mk = (over: Record<string, unknown> = {}) => ({ date: main, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada Lovelace', email: `g${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });
const book = async (over: Record<string, unknown> = {}) => { const o = await createReservation(mk(over), 'form'); assert.ok(o.ok, JSON.stringify(o)); return o.record; };

const post = (p: string, form: Record<string, string>, cookie = '') => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(form) });
const get = (p: string, cookie = '') => fetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
async function login() {
  const r = await post('/staff/login', { password: process.env.STAFF_PASSWORD! });
  assert.equal(r.status, 303);
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
  assert.match(cookie, /^ao_staff=v1\./);
  const html = await (await get(`/staff?date=${main}`, cookie)).text();
  const csrf = /name="csrf" value="([a-f0-9]{32})"/.exec(html)?.[1];
  assert.ok(csrf, 'dashboard exposes a csrf token');
  return { cookie, csrf: csrf!, html };
}

test('the dashboard is invisible without STAFF_PASSWORD (or with a weak one)', async () => {
  const saved = process.env.STAFF_PASSWORD;
  process.env.STAFF_PASSWORD = 'short';
  assert.equal((await get('/staff')).status, 404);
  assert.equal((await post('/staff/login', { password: 'short' })).status, 404);
  delete process.env.STAFF_PASSWORD;
  assert.equal((await get('/staff')).status, 404);
  process.env.STAFF_PASSWORD = saved;
});

test('sign-in: login page without a session, wrong password rejected, hardened cookie on success', async () => {
  const page = await get('/staff');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Sign in/);
  assert.match(page.headers.get('cache-control') ?? '', /no-store/);
  assert.match(page.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.equal((await post('/staff/login', { password: 'nope nope nope nope' })).status, 401);
  const ok = await post('/staff/login', { password: process.env.STAFF_PASSWORD! });
  const sc = ok.headers.get('set-cookie') ?? '';
  assert.ok(/HttpOnly/.test(sc) && /SameSite=Strict/.test(sc) && /Path=\/staff/.test(sc));
});

test('actions need a session and a matching CSRF token; tampered or forged cookies are refused', async () => {
  const r = await book();
  const { cookie, csrf } = await login();
  // no cookie: bounced to sign-in, nothing changes
  assert.equal((await post('/staff/act', { id: r.id, op: 'arrived', csrf, date: main })).status, 401);
  // valid cookie, missing / wrong csrf
  assert.equal((await post('/staff/act', { id: r.id, op: 'arrived', date: main }, cookie)).status, 403);
  assert.equal((await post('/staff/act', { id: r.id, op: 'arrived', csrf: 'a'.repeat(32), date: main }, cookie)).status, 403);
  // forged / tampered session
  const forged = cookie.replace(/.$/, (c) => (c === '0' ? '1' : '0'));
  assert.equal((await get('/staff/export.csv', forged)).status, 303);
  assert.equal((await post('/staff/act', { id: r.id, op: 'arrived', csrf, date: main }, forged)).status, 401);
  assert.equal(store.getReservation(r.id)!.attendance, undefined);
  // a csrf token from another session is useless
  const other = await login();
  assert.notEqual(other.csrf, csrf);
});

test('staff can mark arrival, no-show, undo, and keep a private note', async () => {
  const r = await book({ notes: 'Severe shellfish allergy' });
  const { cookie, csrf, html } = await login();
  assert.ok(html.includes('Severe shellfish allergy') && html.includes('Dietary'));
  const act = (op: string, extra: Record<string, string> = {}) => post('/staff/act', { id: r.id, op, csrf, date: main, ...extra }, cookie);
  assert.equal((await act('arrived')).status, 303);
  assert.equal(store.getReservation(r.id)!.attendance, 'arrived');
  await act('noshow');
  assert.equal(store.getReservation(r.id)!.attendance, 'noshow');
  await act('clear');
  assert.equal(store.getReservation(r.id)!.attendance, undefined);
  await act('note', { note: 'Birthday <script>alert(1)</script>' });
  assert.match(store.getReservation(r.id)!.staffNote!, /Birthday/);
  const page = await (await get(`/staff?date=${main}`, cookie)).text();
  assert.ok(!page.includes('<script>alert(1)'), 'notes are escaped');
  assert.ok(page.includes('&lt;script&gt;'));
});

test('attendance and notes survive a restart (they are events in the log)', async () => {
  const r = await book({ date: dates[3] });
  const { cookie, csrf } = await login();
  await post('/staff/act', { id: r.id, op: 'arrived', csrf, date: dates[3] }, cookie);
  await post('/staff/act', { id: r.id, op: 'note', note: 'VIP', csrf, date: dates[3] }, cookie);
  const lines = fs.readFileSync(path.join(DIR, 'reservation-events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.ok(lines.some((e) => e.type === 'attend' && e.id === r.id && e.state === 'arrived'));
  assert.ok(lines.some((e) => e.type === 'note' && e.id === r.id && e.note === 'VIP'));
});

test('staff cancel frees the seats, emails the guest, and is idempotent', async () => {
  emails.length = 0;
  const r = await book({ date: dates[1], party: 6, email: 'staffcancel@example.com' });
  const before = store.availability(dates[1]).find((s) => s.seatsLeft >= 0 && true)!;
  assert.equal(store.availability(dates[1])[0].seatsLeft, 8);
  const { cookie, csrf } = await login();
  const res = await post('/staff/act', { id: r.id, op: 'cancel', csrf, date: dates[1] }, cookie);
  assert.match(res.headers.get('location') ?? '', /m=cancelled/);
  assert.equal(store.availability(dates[1])[0].seatsLeft, 14);
  await settle(2);
  assert.ok(emails.some((e) => e.to === 'staffcancel@example.com' && /cancel/i.test(e.subject)));
  const again = await post('/staff/act', { id: r.id, op: 'cancel', csrf, date: dates[1] }, cookie);
  assert.match(await again.text(), /already cancelled/);
  void before;
});

test('phone booking goes through the same capacity rules and emails the guest', async () => {
  emails.length = 0;
  const { cookie, csrf } = await login();
  const form = { csrf, date: dates[2], seating: '20:45', party: '4', experience: '11-Course Signature Tasting', name: 'Phone Guest', email: 'phone@example.com', phone: '+60 12 345 6789', notes: 'Anniversary' };
  const ok = await post('/staff/book', form, cookie);
  assert.match(ok.headers.get('location') ?? '', /m=booked/);
  assert.equal(store.availability(dates[2])[1].seatsLeft, 10);
  await settle(1);
  assert.ok(emails.some((e) => e.to === 'phone@example.com'));
  // oversell attempt: 14 more at the same seating is refused, with a message, and nothing is stored
  const over = await post('/staff/book', { ...form, party: '14', email: 'big@example.com' }, cookie);
  assert.equal(over.status, 200);
  assert.match(await over.text(), /seat/i);
  assert.equal(store.availability(dates[2])[1].seatsLeft, 10);
  // bad csrf cannot book
  assert.equal((await post('/staff/book', { ...form, csrf: 'b'.repeat(32), email: 'x@example.com' }, cookie)).status, 403);
});

test('CSV export is authenticated and neutralises spreadsheet formulas', async () => {
  await book({ date: dates[4], name: '=HYPERLINK("http://evil","x")', email: 'csv@example.com' });
  assert.equal((await get(`/staff/export.csv?date=${dates[4]}`)).status, 303);
  const { cookie } = await login();
  const res = await get(`/staff/export.csv?date=${dates[4]}`, cookie);
  assert.match(res.headers.get('content-type') ?? '', /text\/csv/);
  const body = await res.text();
  assert.ok(body.includes(`"'=HYPERLINK(`), body);
  assert.ok(!/^=|,=|"=/.test(body.split('\r\n')[1] ?? ''));
  assert.match(toCsv([]), /^"date"/);
});

test('failed sign-ins are rate limited per address', async () => {
  const codes: number[] = [];
  for (let i = 0; i < 30; i++) codes.push((await post('/staff/login', { password: 'wrong wrong wrong' })).status);
  assert.ok(codes.includes(429), codes.join(','));
});

test('daily brief lists covers, dietary flags, unconfirmed guests and the waitlist; sends once per day', async () => {
  const d = dates[5];
  await book({ date: d, name: 'Nut Allergy', notes: 'tree nut allergy', party: 3 });
  await book({ date: d, seating: '20:45', name: 'Plain Guest', party: 2 });
  const m = briefMail(d)!;
  assert.match(m.subject, /5 covers/);
  assert.ok(m.text.includes('Nut Allergy') && m.text.includes('DIETARY') && m.text.includes('unconfirmed'));
  assert.ok(m.html.includes('Open the service dashboard'));
  assert.equal(briefMail(dates[9]), null, 'no bookings, no brief');

  emails.length = 0;
  resetBriefForTests();
  const day = main;
  // 10:30 venue time on a service day that has bookings => sent; a second tick the same day => not again
  const at = Date.parse(`${day}T10:30:00+08:00`);
  assert.equal(await maybeSendBrief(at), true);
  assert.equal(await maybeSendBrief(at + 60_000), false);
  await settle(1);
  assert.ok(emails.some((e) => /Service brief/.test(e.subject)));
  // before the brief hour nothing is sent
  resetBriefForTests();
  assert.equal(await maybeSendBrief(Date.parse(`${day}T07:00:00+08:00`)), false);
});
