import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-agentapi-'));
process.env.DATA_DIR = DIR;
process.env.RESEND_API_KEY = 're_test_key_000000000000';
process.env.MAIL_RATE_PER_SEC = '1000';
process.env.MAIL_RETRY_BASE_MS = '5';
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
const TOKEN = 'agent-token-0123456789-0123456789-abcdef';
const EXPORT = 'export-token-0123456789-0123456789-abcdef';
process.env.AGENT_API_TOKEN = TOKEN;
process.env.AGENT_EXPORT_TOKEN = EXPORT;
process.env.AGENT_NOTIFY_PER_HOUR = '3';
process.env.AGENT_BAD_AUTH_PER_MIN = '5';

const { createApp } = await import('../server/app.ts');
const { upcomingOpenDates, todayLocal, addDays } = await import('../src/shared/booking.ts');
const { createReservation } = await import('../server/bookingService.ts');
const actions = await import('../server/bookingActions.ts');
const store = await import('../server/store.ts');
const admin = await import('../server/admin.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

const emails: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  if (String(url).startsWith('https://api.resend.com')) { emails.push(JSON.parse(init.body)); return new Response('{"id":"x"}', { status: 200 }); }
  return realFetch(url, init);
}) as typeof fetch;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = async (n: number) => { for (let i = 0; i < 150 && emails.length < n; i++) await sleep(20); await sleep(40); };

let ipN = 0;
const call = (p: string, opts: { method?: string; body?: unknown; token?: string | null; ip?: string } = {}) =>
  realFetch(base + p, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': opts.ip ?? `10.20.0.${(ipN = (ipN % 200) + 1)}`, ...(opts.token === null ? {} : { Authorization: `Bearer ${opts.token ?? TOKEN}` }) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
const dates = upcomingOpenDates(todayLocal(), 20);
const mk = (over: Record<string, unknown> = {}) => ({ date: dates[10], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada Lovelace', email: `g${Math.random().toString(36).slice(2)}@example.com`, phone: '+60 12 000 0000', consent: true, ...over });
const book = async (over: Record<string, unknown> = {}, src: 'form' | 'ai' | 'staff' = 'form') => { const o = await createReservation(mk(over), src); assert.ok(o.ok, JSON.stringify(o)); return o.record; };

test('the agent API is invisible without a long token and rejects wrong ones', async () => {
  process.env.AGENT_API_TOKEN = 'too-short';
  assert.equal((await call('/api/agent/health')).status, 404);
  process.env.AGENT_API_TOKEN = TOKEN;
  assert.equal((await call('/api/agent/health', { token: null })).status, 401);
  assert.equal((await call('/api/agent/health', { token: 'wrong-wrong-wrong-wrong-wrong-wrong-wrong' })).status, 401);
  const ok = await call('/api/agent/health');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
  assert.match(ok.headers.get('cache-control') ?? '', /no-store/);
});

test('guessing the token is throttled per address', async () => {
  const codes: number[] = [];
  for (let i = 0; i < 9; i++) codes.push((await call('/api/agent/health', { token: 'guess-guess-guess-guess-guess-guess-' + i, ip: '10.30.0.9' })).status);
  assert.ok(codes.includes(429), codes.join(','));
  assert.equal((await call('/api/agent/health', { ip: '10.30.0.9' })).status, 429, 'even the right token is refused while throttled');
  assert.equal((await call('/api/agent/health', { ip: '10.30.0.10' })).status, 200, 'other addresses unaffected');
});

test('the overview serves a night without exposing emails or phone numbers, and shows caps and flags', async () => {
  const d = dates[11];
  await book({ date: d, party: 7, name: 'Nut Guest', notes: 'Tree nut allergy', email: 'private@example.com' }, 'ai');
  admin.setCap(d, '20:45', 4, 'Held back');
  const r = await call(`/api/agent/overview?date=${d}`);
  assert.equal(r.status, 200);
  const raw = await r.text();
  const o = JSON.parse(raw);
  assert.ok(!raw.includes('private@example.com') && !raw.includes('+60 12 000 0000'));
  const first = o.seatings.find((s: any) => s.seating === '17:30');
  assert.equal(first.bookings[0].name, 'Nut Guest');
  assert.deepEqual(first.bookings[0].flags.sort(), ['dietary', 'large']);
  assert.equal(first.seatsLeft, 7);
  assert.equal(o.seatings.find((s: any) => s.seating === '20:45').cap, 4);
  assert.equal((await call('/api/agent/overview?date=2026-13-45')).status, 400);
});

test('reservation lists carry no names or emails and enforce a sane date range', async () => {
  const from = dates[0], to = dates[19];
  const r = await call(`/api/agent/reservations?from=${from}&to=${to}`);
  assert.equal(r.status, 200);
  const raw = await r.text();
  assert.ok(!/Lovelace|Nut Guest|@example\.com/.test(raw));
  assert.ok(JSON.parse(raw).reservations.length >= 1);
  assert.equal((await call(`/api/agent/reservations?from=${to}&to=${from}`)).status, 400, 'from after to');
  assert.equal((await call(`/api/agent/reservations?from=${todayLocal()}&to=${addDays(todayLocal(), 200)}`)).status, 400, 'range too long');
  assert.equal((await call('/api/agent/reservations?from=garbage&to=garbage')).status, 400);
  const all = JSON.parse(raw).reservations.length;
  const neg = await (await call(`/api/agent/reservations?from=${from}&to=${to}&limit=-1`)).json();
  assert.equal(neg.reservations.length, all, 'a negative limit is ignored, not used to drop rows');
  const one = await (await call(`/api/agent/reservations?from=${from}&to=${to}&limit=1`)).json();
  assert.equal(one.reservations.length, 1);
});

test('stats add up: covers, outcomes, cancellations by cause, fill rate honouring closures, and revenue only when a spend is set', async () => {
  const d = dates[12];
  const a = await book({ date: d, party: 4 }, 'form');
  const b = await book({ date: d, party: 3, seating: '20:45' }, 'ai');
  const c = await book({ date: d, party: 2 }, 'staff');
  const x = await book({ date: d, party: 5, seating: '20:45' }, 'form');
  const y = await book({ date: d, party: 1 }, 'form');
  await store.setAttendance(a.id, 'arrived');
  await store.setAttendance(b.id, 'noshow');
  await actions.cancelBooking(x.id, 'guest');
  await actions.cancelBooking(y.id, 'system');
  void c;
  delete process.env.AVG_SPEND_PER_GUEST_MYR;
  const s1 = (await (await call(`/api/agent/stats?from=${d}&to=${d}`)).json()).current;
  assert.equal(s1.bookings.total, 5);
  assert.equal(s1.bookings.active, 3);
  assert.equal(s1.covers.booked, 4 + 3 + 2);
  assert.equal(s1.covers.arrived, 4);
  assert.equal(s1.covers.noShow, 3);
  assert.equal(s1.noShowRate, 3 / 7);
  assert.deepEqual(s1.cancellations, { guest: 1, system: 1, staff: 0 });
  assert.deepEqual(s1.autoReleased, { bookings: 1, covers: 1 });
  assert.equal(s1.bookings.bySource.ai, 1);
  assert.equal(s1.seatsOnSale, 28);
  assert.equal(s1.fillRate, 9 / 28);
  assert.equal(s1.revenue, null);

  admin.setCap(d, '20:45', 0); // an admin closes the late seating: seats on sale shrinks, fill rate rises
  const s2 = (await (await call(`/api/agent/stats?from=${d}&to=${d}`)).json()).current;
  assert.equal(s2.seatsOnSale, 14);
  assert.ok(s2.fillRate > s1.fillRate);
  admin.setCap(d, '20:45', null);

  process.env.AVG_SPEND_PER_GUEST_MYR = '450';
  const s3 = (await (await call(`/api/agent/stats?from=${d}&to=${d}`)).json()).current;
  assert.equal(s3.revenue.bookedMyr, 9 * 450);
  assert.equal(s3.revenue.lostToNoShowMyr, 3 * 450);
  delete process.env.AVG_SPEND_PER_GUEST_MYR;
});

test('a waitlist guest who takes freed seats counts as refilled covers', async () => {
  const d = dates[13];
  const full = await book({ date: d, party: 14 });
  const w = await actions.joinWaitlist({ date: d, seating: '17:30', party: 3, experience: '11-Course Signature Tasting', name: 'Wait', email: 'wl@example.com', consent: true });
  assert.ok(w.ok);
  await actions.cancelBooking(full.id, 'guest');
  assert.ok((await actions.acceptOffer((w as any).id)).ok);
  const s = (await (await call(`/api/agent/stats?from=${d}&to=${d}`)).json()).current;
  assert.equal(s.waitlist.joined, 1);
  assert.equal(s.waitlist.accepted, 1);
  assert.equal(s.waitlist.refilledCovers, 3);
  assert.equal(s.bookings.bySource.waitlist, 1);
});

test('guest profiles are built from history; VIP is set by staff', async () => {
  const email = 'regular@example.com';
  const one = await book({ date: dates[14], email, notes: 'Shellfish allergy', name: 'Reg Ular' });
  await store.setAttendance(one.id, 'arrived');
  await book({ date: dates[15], email, name: 'Reg Ular' });
  admin.setVip(email, true, 'Prefers the corner seat');
  const g = await (await call(`/api/agent/guest?email=${encodeURIComponent(email)}`)).json();
  assert.equal(g.bookings, 2);
  assert.equal(g.visits, 1);
  assert.deepEqual(g.dietary, ['Shellfish allergy']);
  assert.equal(g.vip, true);
  assert.equal(g.upcoming.length, 1);
  assert.equal((await call('/api/agent/guest?email=nobody@example.com')).status, 404);
});

test('notify sends a themed, escaped staff email and is rate limited per hour', async () => {
  emails.length = 0;
  const r = await call('/api/agent/notify', { body: { subject: 'Weekly report', text: 'Covers up 12%.\n\n<script>alert(1)</script> & more', key: 'wk-1' } });
  assert.equal(r.status, 202);
  for (let i = 0; i < 100 && !emails.some((e) => e.subject === 'Weekly report'); i++) await sleep(20);
  const m = emails.find((e) => e.subject === 'Weekly report');
  assert.ok(m, 'the report email was sent');
  assert.ok(!m.html.includes('<script>') && m.html.includes('&lt;script&gt;'));
  assert.ok(m.html.includes('Staff report'));
  assert.equal((await call('/api/agent/notify', { body: { subject: '', text: 'x' } })).status, 422);
  await call('/api/agent/notify', { body: { subject: 's', text: 'two' } });
  await call('/api/agent/notify', { body: { subject: 's', text: 'three' } });
  assert.equal((await call('/api/agent/notify', { body: { subject: 's', text: 'four' } })).status, 429, 'a runaway agent cannot flood the inbox');
});

test('runs and reports are validated and stored for the dashboard', async () => {
  const bad = await call('/api/agent/runs', { body: { agent: 'hacker', status: 'ok' } });
  assert.equal(bad.status, 422);
  assert.equal((await call('/api/agent/runs', { body: { agent: 'reporting', status: 'ok', costUsd: 999 } })).status, 422, 'absurd cost refused');
  const ok = await call('/api/agent/runs', { body: { agent: 'reporting', status: 'ok', summary: 'Weekly report', tokensIn: 900, tokensOut: 250, costUsd: 0.0007, durationMs: 4200 } });
  assert.equal(ok.status, 201);
  assert.equal(admin.listRuns(1, 'reporting')[0].summary, 'Weekly report');
  const rep = await call('/api/agent/reports', { body: { kind: 'weekly', period: '2026-W45', title: 'Week 45', text: 'Covers up.' } });
  assert.equal(rep.status, 201);
  assert.equal(admin.listReports(1)[0].title, 'Week 45');
  const s = await (await call('/api/agent/settings')).json();
  assert.equal(s.agents.reporting.mayRun, true);
  assert.ok(s.agents.reporting.monthSpendUsd > 0);
});

test('drafts attach to a real enquiry, wait for approval, and cannot be duplicated', async () => {
  const inq = await store.addInquiry({ name: 'Grace Hopper', email: 'grace@example.com', message: 'Dinner for twenty in December, vegetarian.' });
  const list = await (await call('/api/agent/inquiries')).json();
  assert.ok(list.inquiries.some((i: any) => i.id === inq.id && i.drafted === false));
  const full = await (await call(`/api/agent/inquiries/${inq.id}`)).json();
  assert.equal(full.email, 'grace@example.com');
  assert.equal((await call('/api/agent/drafts', { body: { inquiryId: 'inq_nope', subject: 'Re', body: 'x'.repeat(30) } })).status, 404);
  assert.equal((await call('/api/agent/drafts', { body: { inquiryId: inq.id, subject: 'Re', body: 'short' } })).status, 422);
  emails.length = 0;
  const d = await call('/api/agent/drafts', { body: { inquiryId: inq.id, category: 'private-dining', subject: 'Re: Dinner for twenty', body: 'Dear Grace,\n\nThank you for your enquiry. We would be delighted to host your party.' } });
  assert.equal(d.status, 201);
  assert.equal((await d.json()).status, 'pending');
  await sleep(100);
  assert.equal(emails.length, 0, 'a draft sends nothing to the guest');
  assert.equal((await call('/api/agent/drafts', { body: { inquiryId: inq.id, subject: 'Re again', body: 'Another draft for the same enquiry.' } })).status, 409);
  assert.equal(admin.listDrafts('pending').length, 1);
});

test('thanks goes out once, only after a marked visit, and only while the guest-care agent is on', async () => {
  emails.length = 0;
  const r = await book({ date: dates[16], email: 'thanks@example.com', name: 'Thea Guest' });
  const thanks = () => call('/api/agent/guest-care/thanks', { body: { reservationId: r.id } }).then((x) => x.json());
  assert.deepEqual(await thanks(), { sent: false, reason: 'not_attended' });
  await store.setAttendance(r.id, 'arrived');
  admin.setAgent('guestCare', { enabled: false });
  assert.deepEqual(await thanks(), { sent: false, reason: 'agent_off' });
  admin.setAgent('guestCare', { enabled: true });
  assert.deepEqual(await thanks(), { sent: true });
  await settle(2);
  assert.deepEqual(await thanks(), { sent: false, reason: 'already_thanked' });
  const m = emails.find((e) => e.to === 'thanks@example.com' && /Thank you/.test(e.subject));
  assert.ok(m && m.html.includes('It was a pleasure'));
  assert.equal(emails.filter((e) => /Thank you/.test(e.subject)).length, 1);
  assert.equal((await call('/api/agent/guest-care/thanks', { body: { reservationId: 'AO-NOPE' } })).status, 404);
});

test('an agent can read and report but cannot book, cancel or edit: those routes do not exist', async () => {
  for (const [method, p] of [['POST', '/api/agent/reservations'], ['POST', '/api/agent/book'], ['DELETE', '/api/agent/reservations/AO-1'], ['POST', '/api/agent/cancel'], ['POST', '/api/agent/capacity']] as const) {
    const r = await call(p, { method, body: { id: 'AO-1' } });
    assert.ok([404].includes(r.status), `${method} ${p} -> ${r.status}`);
  }
});

test('export is a separate, stronger credential and returns the data files', async () => {
  assert.equal((await call('/api/agent/export')).status, 401, 'the normal agent token cannot export');
  const r = await call('/api/agent/export', { token: EXPORT });
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.ok(b.files['reservations.jsonl'].includes('"AO-'));
  assert.ok(b.files['admin.jsonl'].includes('"type":"cap"'));
  assert.match(b.sha256, /^[0-9a-f]{64}$/);
  process.env.AGENT_EXPORT_TOKEN = '';
  assert.equal((await call('/api/agent/export', { token: EXPORT })).status, 404, 'unset means off');
  process.env.AGENT_EXPORT_TOKEN = EXPORT;
});
