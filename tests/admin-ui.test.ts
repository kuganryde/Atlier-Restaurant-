import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-adminui-'));
process.env.DATA_DIR = DIR;
process.env.RESEND_API_KEY = 're_test_key_000000000000';
process.env.MAIL_RATE_PER_SEC = '1000';
process.env.MAIL_RETRY_BASE_MS = '5';
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
process.env.STAFF_PASSWORD = 'floor team password 1';
process.env.ADMIN_PASSWORD = 'owner manager password 1';
process.env.STAFF_LOGINS_PER_MIN = '100';
process.env.AI_MONTHLY_CAP_USD = '5';
const SECRET = 'n8n-shared-secret-0123456789abcdef';

const { createApp } = await import('../server/app.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');
const { createReservation } = await import('../server/bookingService.ts');
const actions = await import('../server/bookingActions.ts');
const store = await import('../server/store.ts');
const admin = await import('../server/admin.ts');
const ev = await import('../server/events.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

const emails: any[] = [];
const hooks: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  const u = String(url);
  if (u.startsWith('https://api.resend.com')) { emails.push(JSON.parse(init.body)); return new Response('{"id":"x"}', { status: 200 }); }
  if (u === 'http://n8n.test/webhook/ochre') { hooks.push(JSON.parse(init.body)); return new Response('ok', { status: 200 }); }
  return realFetch(url, init);
}) as typeof fetch;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean) => { for (let i = 0; i < 150 && !f(); i++) await sleep(20); await sleep(30); };

const dates = upcomingOpenDates(todayLocal(), 20);
const mk = (over: Record<string, unknown> = {}) => ({ date: dates[10], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada Lovelace', email: `a${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });
const book = async (over: Record<string, unknown> = {}) => { const o = await createReservation(mk(over), 'form'); assert.ok(o.ok, JSON.stringify(o)); return o.record; };

const form = (p: string, data: Record<string, string>, cookie = '') => realFetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(data) });
const get = (p: string, cookie = '') => realFetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
async function login(password: string) {
  const r = await form('/staff/login', { password });
  assert.equal(r.status, 303);
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
  const html = await (await get('/staff/guests', cookie)).text();
  const csrf = /name="csrf" value="([a-f0-9]{32})"/.exec(html)?.[1] ?? /name="csrf" value="([a-f0-9]{32})"/.exec(await (await get('/staff', cookie)).text())![1];
  return { cookie, csrf };
}

test('roles: staff sees service and guests only; admin sees everything; a cookie cannot be promoted', async () => {
  const staff = await login(process.env.STAFF_PASSWORD!);
  const owner = await login(process.env.ADMIN_PASSWORD!);
  for (const p of ['/staff/reports', '/staff/agents', '/staff/controls', '/staff/reports.csv']) {
    assert.equal((await get(p, staff.cookie)).status, 403, `staff ${p}`);
    assert.equal((await get(p, owner.cookie)).status, 200, `admin ${p}`);
  }
  assert.equal((await get('/staff', staff.cookie)).status, 200);
  assert.equal((await get('/staff/guests', staff.cookie)).status, 200);
  const nav = await (await get('/staff', staff.cookie)).text();
  assert.ok(!nav.includes('/staff/agents') && nav.includes('/staff/guests'), 'the staff nav hides admin tabs');
  assert.ok((await (await get('/staff', owner.cookie)).text()).includes('/staff/controls'));
  // flipping the role inside the cookie breaks the signature
  const forged = staff.cookie.replace('.staff.', '.admin.');
  assert.notEqual(forged, staff.cookie);
  assert.equal((await get('/staff/agents', forged)).status, 303, 'a forged role is a signed-out visitor');
  // staff cannot use admin POSTs even with their own valid csrf
  assert.equal((await form('/staff/controls/cap', { csrf: staff.csrf, date: dates[1], seating: 'both', cap: '0' }, staff.cookie)).status, 403);
  assert.equal((await form('/staff/agents/set', { csrf: staff.csrf, agent: 'concierge', enabled: '0' }, staff.cookie)).status, 403);
  assert.equal(admin.agentEnabled('concierge'), true);
});

test('with only STAFF_PASSWORD set, that one password is the admin (the original behaviour)', async () => {
  const saved = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  const r = await login(process.env.STAFF_PASSWORD!);
  assert.equal((await get('/staff/reports', r.cookie)).status, 200);
  process.env.ADMIN_PASSWORD = saved;
});

test('every admin POST needs the CSRF token', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  for (const [p, data] of [
    ['/staff/controls/cap', { date: dates[1], seating: 'both', cap: '0' }],
    ['/staff/agents/set', { agent: 'concierge', enabled: '0' }],
    ['/staff/agents/test', {}],
    ['/staff/drafts/decide', { id: 'drf_x', decision: 'send' }],
    ['/staff/guests/vip', { email: 'a@b.co', vip: '1' }],
  ] as [string, Record<string, string>][]) {
    assert.equal((await form(p, data, owner.cookie)).status, 403, p);
    assert.equal((await form(p, { ...data, csrf: 'c'.repeat(32) }, owner.cookie)).status, 403, p);
  }
});

test('reports: KPIs, charts and CSV reflect real bookings; periods and custom ranges validate', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  const d = dates[11];
  const a = await book({ date: d, party: 4 });
  const b = await book({ date: d, party: 2, seating: '20:45' });
  await store.setAttendance(a.id, 'arrived');
  await store.setAttendance(b.id, 'noshow');
  const r = await get(`/staff/reports?from=${d}&to=${d}`, owner.cookie);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Covers booked/);
  assert.ok(html.includes('<svg class="daily"'), 'the nightly chart is drawn');
  assert.match(html, /33%/, 'no-show rate 2 of 6 covers marked');
  assert.match(html, /6 of 28 seats/, 'hover text on the night bar');
  assert.ok(html.includes('role="img"'));
  for (const k of ['last7', 'last30', 'last90', 'next14', 'next30']) assert.equal((await get(`/staff/reports?range=${k}`, owner.cookie)).status, 200, k);
  const bad = await get('/staff/reports?from=garbage&to=2026-01-01', owner.cookie);
  assert.equal(bad.status, 200, 'a bad range falls back to the default instead of failing');
  const csv = await get(`/staff/reports.csv?from=${d}&to=${d}`, owner.cookie);
  assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
  assert.ok((await csv.text()).includes(a.id));
  process.env.AVG_SPEND_PER_GUEST_MYR = '450';
  assert.match(await (await get(`/staff/reports?from=${d}&to=${d}`, owner.cookie)).text(), /RM 2,700/, '6 guests x RM 450');
  delete process.env.AVG_SPEND_PER_GUEST_MYR;
});

test('archived agent reports open as escaped text', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  const rep = admin.addReport({ kind: 'weekly', period: '2026-W45', title: 'Week 45 <b>review</b>', text: 'Covers up.\n<script>alert(1)</script>' });
  const html = await (await get(`/staff/reports/${rep.id}`, owner.cookie)).text();
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !html.includes('<script>alert(1)'));
  assert.ok(!html.includes('<b>review</b>'));
  assert.equal((await get('/staff/reports/rep_nope', owner.cookie)).status, 404);
  assert.ok((await (await get('/staff/reports', owner.cookie)).text()).includes(rep.id));
});

test('guests: search, history, VIP flag and note (staff may use this tab)', async () => {
  const staff = await login(process.env.STAFF_PASSWORD!);
  const email = 'loyal@example.com';
  const x = await book({ date: dates[12], email, name: 'Loyal Guest', notes: 'Shellfish allergy' });
  await store.setAttendance(x.id, 'arrived');
  const html = await (await get('/staff/guests?q=loyal', staff.cookie)).text();
  assert.ok(html.includes('Loyal Guest') && html.includes('Shellfish allergy'));
  assert.ok(!html.includes('Shellfish allergy</span>VIP'));
  const r = await form('/staff/guests/vip', { csrf: staff.csrf, email, vip: '1', note: 'Window seat <3' }, staff.cookie);
  assert.match(r.headers.get('location') ?? '', /m=vip/);
  assert.equal(admin.getVip(email)!.note, 'Window seat <3');
  const after1 = await (await get('/staff/guests?vip=1', staff.cookie)).text();
  assert.ok(after1.includes('Loyal Guest') && after1.includes('Window seat &lt;3'));
  const unknown = await form('/staff/guests/vip', { csrf: staff.csrf, email: 'ghost@example.com', vip: '1' }, staff.cookie);
  assert.match(unknown.headers.get('location') ?? '', /e=/);
  assert.equal(admin.getVip('ghost@example.com'), undefined);
  assert.equal((await (await get('/staff/guests?q=zzzz-no-one', staff.cookie)).text()).includes('No guests match'), true);
});

test('agents: switch off, cap validation, test event, and an honest view of the connection', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  let html = await (await get('/staff/agents', owner.cookie)).text();
  assert.ok(html.includes('Reservation concierge') && html.includes('Not configured') && html.includes('Persistent disk'));
  assert.ok(!html.includes('Bookings are not stored on a persistent disk'));
  const dataDir = process.env.DATA_DIR!;
  delete process.env.DATA_DIR; // what an un-disked Render service looks like: the dashboard must say so plainly
  const warned = await (await get('/staff/agents', owner.cookie)).text();
  process.env.DATA_DIR = dataDir;
  assert.ok(warned.includes('Bookings are not stored on a persistent disk') && warned.includes('Not persistent'));
  const off = await form('/staff/agents/set', { csrf: owner.csrf, agent: 'concierge', enabled: '0' }, owner.cookie);
  assert.match(off.headers.get('location') ?? '', /m=agent/);
  assert.equal(admin.agentEnabled('concierge'), false);
  assert.match(await (await get('/staff/agents', owner.cookie)).text(), /Switched off/);
  await form('/staff/agents/set', { csrf: owner.csrf, agent: 'concierge', enabled: '1' }, owner.cookie);
  assert.equal(admin.agentEnabled('concierge'), true);
  const badCap = await form('/staff/agents/set', { csrf: owner.csrf, agent: 'reporting', monthlyCapUsd: '-5' }, owner.cookie);
  assert.match(badCap.headers.get('location') ?? '', /e=/);
  const unknown = await form('/staff/agents/set', { csrf: owner.csrf, agent: 'hacker', enabled: '0' }, owner.cookie);
  assert.match(unknown.headers.get('location') ?? '', /e=/);
  await form('/staff/agents/set', { csrf: owner.csrf, agent: 'reporting', monthlyCapUsd: '3.5' }, owner.cookie);
  assert.equal(admin.agentSettings().reporting.monthlyCapUsd, 3.5);

  // test event: not configured, then configured
  await form('/staff/agents/test', { csrf: owner.csrf }, owner.cookie);
  assert.match(await (await get('/staff/agents', owner.cookie)).text(), /Failed/);
  process.env.N8N_WEBHOOK_URL = 'http://n8n.test/webhook/ochre';
  process.env.N8N_WEBHOOK_SECRET = SECRET;
  await form('/staff/agents/test', { csrf: owner.csrf }, owner.cookie);
  assert.ok(hooks.some((h) => h.type === 'system.ping'));
  html = await (await get('/staff/agents', owner.cookie)).text();
  assert.match(html, /Reached n8n/);
  assert.match(html, /Configured/);
  delete process.env.N8N_WEBHOOK_URL;
  delete process.env.N8N_WEBHOOK_SECRET;
});

test('draft replies: reviewed, editable, sent only on approval, escaped; rejecting sends nothing', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  const inq = await store.addInquiry({ name: 'Grace <i>Hopper</i>', email: 'grace@example.com', message: 'Dinner for twenty in December <script>x</script>' });
  const d = admin.addDraft({ kind: 'inquiry-reply', inquiryId: inq.id, category: 'private-dining', subject: 'Re: Dinner', body: 'Dear Grace,\n\nWe would love to host your party of twenty in December.' });
  const page = await (await get('/staff/agents', owner.cookie)).text();
  assert.ok(page.includes('Replies waiting for your approval') && page.includes(d.id));
  assert.ok(!page.includes('<script>x</script>') && page.includes('&lt;script&gt;x&lt;/script&gt;'));
  emails.length = 0;
  const sent = await form('/staff/drafts/decide', { csrf: owner.csrf, id: d.id, decision: 'send', subject: 'Re: Your private dining enquiry', body: 'Dear Grace,\n\nWe would be delighted to host you. <b>Edited by the manager.</b>' }, owner.cookie);
  assert.match(sent.headers.get('location') ?? '', /m=sent/);
  await until(() => emails.some((e) => e.to === 'grace@example.com'));
  const m = emails.find((e) => e.to === 'grace@example.com')!;
  assert.equal(m.subject, 'Re: Your private dining enquiry');
  assert.ok(m.html.includes('Edited by the manager') && !m.html.includes('<b>Edited'), 'edits are used, markup is escaped');
  assert.equal(admin.getDraft(d.id)!.status, 'sent');
  const again = await form('/staff/drafts/decide', { csrf: owner.csrf, id: d.id, decision: 'send', subject: 'x', body: 'y'.repeat(30) }, owner.cookie);
  assert.match(again.headers.get('location') ?? '', /e=/, 'a decided draft cannot be sent twice');
  await sleep(60);
  assert.equal(emails.filter((e) => e.to === 'grace@example.com').length, 1);

  const inq2 = await store.addInquiry({ name: 'Spam Bot', email: 'spam@example.com', message: 'Buy cheap watches now now now' });
  const d2 = admin.addDraft({ kind: 'inquiry-reply', inquiryId: inq2.id, category: 'spam', subject: 'Re', body: 'This should never be sent anywhere.' });
  emails.length = 0;
  const rej = await form('/staff/drafts/decide', { csrf: owner.csrf, id: d2.id, decision: 'reject' }, owner.cookie);
  assert.match(rej.headers.get('location') ?? '', /m=rejected/);
  await sleep(80);
  assert.equal(emails.length, 0);
  assert.equal(admin.getDraft(d2.id)!.status, 'rejected');
});

test('controls: closing a night takes it off sale, shows in the service view, and restoring offers the waitlist', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  const d = dates[13];
  const full = await book({ date: d, party: 14 });
  const w = await actions.joinWaitlist({ date: d, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Wait', email: 'wl2@example.com', consent: true });
  assert.ok(w.ok);
  await actions.cancelBooking(full.id, 'guest');
  assert.ok((await actions.acceptOffer((w as any).id)).ok, 'seats freed by the cancellation go to the waitlist');

  const res = await form('/staff/controls/cap', { csrf: owner.csrf, date: d, seating: 'both', cap: '0', note: 'Private buyout' }, owner.cookie);
  assert.match(res.headers.get('location') ?? '', /m=cap/);
  const av = store.availability(d);
  assert.deepEqual(av.map((a) => a.seatsLeft), [0, 0]);
  const html = await (await get('/staff/controls', owner.cookie)).text();
  assert.ok(html.includes('Private buyout') && html.includes('Closed') && html.includes('already booked') === false || html.includes('Private buyout'));
  assert.match(await (await get(`/staff?date=${d}`, owner.cookie)).text(), /capped by admin/);
  assert.equal((await createReservation(mk({ date: d }), 'form')).ok, false, 'guests cannot book a closed night');

  const w2 = await actions.joinWaitlist({ date: d, seating: '20:45', party: 2, experience: '11-Course Signature Tasting', name: 'Late', email: 'late2@example.com', consent: true });
  assert.ok(w2.ok);
  emails.length = 0;
  const back = await form('/staff/controls/cap', { csrf: owner.csrf, date: d, seating: '20:45', cap: '', note: '' }, owner.cookie);
  assert.match(back.headers.get('location') ?? '', /m=capcleared/);
  await until(() => emails.some((e) => e.to === 'late2@example.com'));
  assert.ok(emails.some((e) => e.to === 'late2@example.com'), 'reopening seats offers them to the waitlist at once');
  assert.deepEqual(store.availability(d).map((a) => a.seatsLeft), [0, 12], 'only the 20:45 seating is back, minus the held offer');
  await form('/staff/controls/cap', { csrf: owner.csrf, date: d, seating: '17:30', cap: '', note: '' }, owner.cookie);
});

test('controls validate every input', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  const bad = async (data: Record<string, string>) => assert.match((await form('/staff/controls/cap', { csrf: owner.csrf, ...data }, owner.cookie)).headers.get('location') ?? '', /e=/);
  await bad({ date: '2020-01-01', seating: 'both', cap: '0' });
  await bad({ date: 'nope', seating: 'both', cap: '0' });
  await bad({ date: dates[2], seating: '12:00', cap: '0' });
  await bad({ date: dates[2], seating: 'both', cap: '15' });
  await bad({ date: dates[2], seating: 'both', cap: '-1' });
  await bad({ date: dates[2], seating: 'both', cap: '2.5' });
  assert.equal(admin.listCaps(dates[2]).filter((c) => c.date === dates[2]).length, 0, 'nothing was applied');
});

test('an error message passed in the URL is only ever shown escaped', async () => {
  const owner = await login(process.env.ADMIN_PASSWORD!);
  const html = await (await get('/staff/controls?e=' + encodeURIComponent('<img src=x onerror=alert(1)>'), owner.cookie)).text();
  assert.ok(!html.includes('<img src=x') && html.includes('&lt;img'));
});
