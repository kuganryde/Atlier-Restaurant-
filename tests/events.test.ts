import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-events-'));
process.env.DATA_DIR = DIR;
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
process.env.STAFF_PASSWORD = 'correct horse battery';
process.env.STAFF_LOGINS_PER_MIN = '50';
process.env.DEEPSEEK_API_KEY = 'sk-test-deepseek-key-0000';
process.env.EVENTS_RETRY_BASE_MS = '10';
process.env.EVENTS_MAX_TRIES = '3';
process.env.EVENTS_MAX_QUEUE = '4';
const SECRET = 'n8n-shared-secret-0123456789abcdef';
const HOOK = 'http://n8n.test/webhook/ochre-events';

const { createApp } = await import('../server/app.ts');
const ev = await import('../server/events.ts');
const admin = await import('../server/admin.ts');
const { createReservation } = await import('../server/bookingService.ts');
const actions = await import('../server/bookingActions.ts');
const store = await import('../server/store.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

type Hit = { headers: Record<string, string>; raw: string; body: any };
const hits: Hit[] = [];
let respond: () => Promise<Response> | Response = () => new Response('ok', { status: 200 });
let providerCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  const u = String(url);
  if (u === HOOK) {
    hits.push({ headers: init.headers, raw: init.body, body: JSON.parse(init.body) });
    return respond();
  }
  if (u.startsWith('https://api.deepseek.com')) {
    providerCalls++;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Welcome to the hearth.' } }], usage: { prompt_tokens: 1200, completion_tokens: 80 } }), { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;
const on = () => { process.env.N8N_WEBHOOK_URL = HOOK; process.env.N8N_WEBHOOK_SECRET = SECRET; };
const off = () => { delete process.env.N8N_WEBHOOK_URL; delete process.env.N8N_WEBHOOK_SECRET; };
const types = () => hits.map((h) => h.body.type);
const dates = upcomingOpenDates(todayLocal(), 14);
const mk = (over: Record<string, unknown> = {}) => ({ date: dates[8], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada Lovelace', email: `e${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });

test('nothing is sent unless both the URL and a long-enough secret are configured', async () => {
  off();
  hits.length = 0;
  ev.emit('x.test', {});
  await createReservation(mk(), 'form');
  await ev.drain();
  assert.equal(hits.length, 0);
  process.env.N8N_WEBHOOK_URL = HOOK;
  process.env.N8N_WEBHOOK_SECRET = 'short';
  assert.equal(ev.eventsEnabled(), false, 'a short secret counts as not configured');
  off();
});

test('events are signed so n8n can verify them, and tampering or replay is rejected', async () => {
  on();
  hits.length = 0;
  ev.emit('reservation.created', { id: 'AO-1' });
  await ev.drain();
  assert.equal(hits.length, 1);
  const h = hits[0];
  const ts = h.headers['X-Ochre-Timestamp'];
  const sig = h.headers['X-Ochre-Signature'];
  assert.match(sig, /^sha256=[0-9a-f]{64}$/);
  assert.equal(h.headers['X-Ochre-Event'], 'reservation.created');
  assert.ok(ev.verifySignature(SECRET, ts, h.raw, sig));
  // what n8n does: re-stringify the parsed body and verify
  assert.ok(ev.verifySignature(SECRET, ts, JSON.stringify(h.body), sig));
  assert.equal(ev.verifySignature(SECRET, ts, h.raw.replace('AO-1', 'AO-2'), sig), false, 'body changed');
  assert.equal(ev.verifySignature('another-secret-another-secret-12', ts, h.raw, sig), false, 'wrong secret');
  assert.equal(ev.verifySignature(SECRET, ts, h.raw, sig, Date.now() + 10 * 60_000), false, 'old timestamp (replay)');
  assert.equal(h.body.v, 1);
  assert.match(h.body.id, /^evt_[0-9a-f]{16}$/);
  off();
});

test('booking, cancel, change, waitlist and attendance each announce themselves, with no guest details', async () => {
  on();
  hits.length = 0;
  const a = await createReservation(mk({ party: 6, notes: 'Severe nut allergy', name: 'Secret Name', email: 'secret@example.com' }), 'ai');
  assert.ok(a.ok);
  await actions.changeBooking((a as any).record.id, { date: dates[8], seating: '20:45', party: 5 });
  await actions.reconfirmBooking((a as any).record.id);
  await actions.cancelBooking((a as any).record.id, 'staff');
  await ev.drain();
  assert.deepEqual(types(), ['reservation.created', 'reservation.changed', 'reservation.reconfirmed', 'reservation.cancelled']);
  const created = hits[0].body.data;
  assert.equal(created.source, 'ai');
  assert.deepEqual(created.flags.sort(), ['dietary', 'large']);
  assert.equal(hits[3].body.data.by, 'staff');
  const wire = hits.map((h) => h.raw).join('');
  assert.ok(!/Secret Name|secret@example|nut allergy|Lovelace/.test(wire), 'events carry ids and facts, never names, emails or notes');
  off();
});

test('waitlist joined, offered and accepted are announced', async () => {
  on();
  hits.length = 0;
  const d = dates[9];
  const full = await createReservation(mk({ date: d, party: 14 }), 'form');
  assert.ok(full.ok);
  const w = await actions.joinWaitlist({ date: d, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Wait Guest', email: 'wait@example.com', consent: true });
  assert.ok(w.ok);
  await actions.cancelBooking((full as any).record.id, 'guest');
  await ev.drain();
  assert.ok(types().includes('waitlist.joined'));
  assert.ok(types().includes('waitlist.offered'));
  const acc = await actions.acceptOffer((w as any).id);
  assert.ok(acc.ok);
  await ev.drain();
  assert.ok(types().includes('waitlist.accepted'));
  off();
});

test('a failing receiver is retried with backoff, then the event is abandoned without harming the booking', async () => {
  on();
  hits.length = 0;
  let n = 0;
  respond = () => (++n < 3 ? new Response('boom', { status: 502 }) : new Response('ok', { status: 200 }));
  ev.emit('retry.test', {});
  await ev.drain();
  assert.equal(hits.length, 3, 'two failures then a success');
  assert.equal(ev.eventBacklog(), 0);

  const failedBefore = ev.status.failed;
  hits.length = 0;
  respond = () => new Response('down', { status: 500 });
  const booked = await createReservation(mk({ date: dates[10] }), 'form');
  assert.ok(booked.ok, 'the booking succeeds whatever n8n does');
  await ev.drain();
  assert.equal(hits.length, 3, 'EVENTS_MAX_TRIES attempts');
  assert.equal(ev.status.failed, failedBefore + 1);
  assert.match(ev.status.lastError ?? '', /HTTP 500/);
  respond = () => new Response('ok', { status: 200 });
  off();
});

test('the queue is bounded: a long outage drops the oldest events, never grows without limit', async () => {
  on();
  hits.length = 0;
  const dropped = ev.status.dropped;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  respond = async () => { await gate; return new Response('ok', { status: 200 }); };
  for (let i = 0; i < 9; i++) ev.emit('flood.test', { i });
  assert.ok(ev.eventBacklog() <= 4, `backlog ${ev.eventBacklog()}`);
  assert.ok(ev.status.dropped >= dropped + 5);
  release();
  respond = () => new Response('ok', { status: 200 });
  await ev.drain();
  assert.equal(ev.eventBacklog(), 0);
  off();
});

test('enquiries and attendance are announced from the HTTP layer too', async () => {
  on();
  hits.length = 0;
  const r = await realFetch(base + '/api/inquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.7.0.1' }, body: JSON.stringify({ name: 'Grace', email: 'grace@example.com', message: 'Dinner for twenty in December, please.' }) });
  assert.equal(r.status, 201);
  await ev.drain();
  const inq = hits.find((h) => h.body.type === 'inquiry.received');
  assert.ok(inq && /^inq_[0-9a-f]{8}$/.test(inq.body.data.id));
  assert.ok(store.getInquiry(inq!.body.data.id), 'the id resolves to the stored enquiry');
  assert.ok(!hits.map((h) => h.raw).join('').includes('grace@example.com'));

  const rec = await createReservation(mk({ date: dates[11] }), 'form');
  assert.ok(rec.ok);
  const login = await realFetch(base + '/staff/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password: process.env.STAFF_PASSWORD! }) });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  const html = await (await realFetch(`${base}/staff?date=${dates[11]}`, { headers: { cookie } })).text();
  const csrf = /name="csrf" value="([a-f0-9]{32})"/.exec(html)![1];
  hits.length = 0;
  await realFetch(base + '/staff/act', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: new URLSearchParams({ id: (rec as any).record.id, op: 'arrived', csrf, date: dates[11] }) });
  await ev.drain();
  const att = hits.find((h) => h.body.type === 'attendance.marked');
  assert.ok(att && att.body.data.state === 'arrived' && att.body.data.id === (rec as any).record.id);
  off();
});

test('every concierge chat is costed and logged, and the owner can switch it off or cap it', async () => {
  on();
  hits.length = 0;
  const chat = (ip: string, content: string) => realFetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ messages: [{ role: 'user', content }] }) });
  const before = admin.listRuns(1000, 'concierge').length;
  const callsBefore = providerCalls;
  const r = await chat('10.8.0.1', 'What time do you open?');
  assert.equal(r.status, 200);
  const runs = admin.listRuns(1000, 'concierge');
  assert.equal(runs.length, before + 1);
  assert.equal(runs[0].tokensIn, 1200);
  assert.equal(runs[0].tokensOut, 80);
  assert.ok(runs[0].costUsd > 0 && runs[0].costUsd < 0.01, `estimated cost ${runs[0].costUsd}`);
  await ev.drain();
  assert.ok(hits.some((h) => h.body.type === 'chat.completed' && h.body.data.tokensIn === 1200));

  admin.setAgent('concierge', { enabled: false });
  const off1 = await chat('10.8.0.2', 'Are you open on Sunday?');
  assert.equal(off1.status, 503);
  assert.equal(providerCalls, callsBefore + 1, 'switched off: the provider is not called');
  admin.setAgent('concierge', { enabled: true });

  admin.setAgent('concierge', { monthlyCapUsd: 0.000001 });
  const off2 = await chat('10.8.0.3', 'Do you have a vegetarian menu?');
  assert.equal(off2.status, 503, 'over the monthly cap');
  assert.equal(providerCalls, callsBefore + 1);
  admin.setAgent('concierge', { monthlyCapUsd: 50 });
  assert.equal((await chat('10.8.0.4', 'Is there parking nearby?')).status, 200);
  off();
});
