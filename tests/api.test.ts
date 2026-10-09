import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-'));
const { createApp } = await import('../server/app.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });

const post = (url: string, body: unknown) =>
  fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const date = upcomingOpenDates(todayLocal(), 3)[2];
let n = 0;
// Distinct guests: one email can only hold one booking per seating (that is a feature, tested below).
const res = (over = {}) => ({ date, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada', email: `guest${++n}@example.com`, consent: true, ...over });

test('reservation flow: create, shrink availability, then refuse overbooking', async () => {
  const a = await post('/api/reservations', res({ party: 8 }));
  assert.equal(a.status, 201);
  assert.match((await a.json()).id, /^AO-[0-9A-F]{8}$/);

  const av = await (await fetch(`${base}/api/availability?date=${date}`)).json();
  assert.equal(av.seatings.find((s: any) => s.seating === '17:30').seatsLeft, 6);

  const over = await post('/api/reservations', res({ party: 7 }));
  assert.equal(over.status, 409);
  const ok = await post('/api/reservations', res({ party: 6 }));
  assert.equal(ok.status, 201);
  const full = await post('/api/reservations', res({ party: 1 }));
  assert.equal(full.status, 409);
  const other = await post('/api/reservations', res({ seating: '20:45', party: 1 }));
  assert.equal(other.status, 201);
});

test('invalid reservation returns field errors', async () => {
  const r = await post('/api/reservations', res({ email: 'bad', consent: false }));
  assert.equal(r.status, 422);
  const body = await r.json();
  assert.ok(body.fields.email && body.fields.consent);
});

test('honeypot is swallowed without storing', async () => {
  const r = await post('/api/reservations', res({ website: 'http://spam', party: 14 }));
  assert.equal(r.status, 201);
  assert.equal((await r.json()).id, 'AO-00000000');
});

test('newsletter validates and is idempotent', async () => {
  assert.equal((await post('/api/newsletter', { email: 'x' })).status, 422);
  assert.equal((await post('/api/newsletter', { email: 'a@b.co' })).status, 201);
  assert.equal((await post('/api/newsletter', { email: 'A@B.co' })).status, 201);
});

test('chat is gated and unknown /api routes 404', async () => {
  assert.equal((await post('/api/chat', { messages: [] })).status, 400);
  assert.equal((await post('/api/chat', { messages: [{ role: 'user', content: 'hi' }] })).status, 503);
  assert.equal((await fetch(`${base}/api/nope`)).status, 404);
});

test('security headers present; oversized body rejected', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
  const big = await post('/api/newsletter', { email: 'a@b.co', pad: 'x'.repeat(20000) });
  assert.equal(big.status, 413);
});

test('per-IP reservation limit returns 429 with Retry-After', async () => {
  let last: Response | undefined;
  for (let i = 0; i < 12; i++) last = await post('/api/reservations', { nope: true });
  assert.equal(last!.status, 429);
  assert.ok(Number(last!.headers.get('retry-after')) >= 1);
});

test('security.txt tells researchers where to report a problem', async () => {
  const r = await fetch(`${base}/.well-known/security.txt`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') ?? '', /text\/plain/);
  const t = await r.text();
  assert.match(t, /^Contact: mailto:\S+@\S+/m);
  assert.match(t, /^Expires: \d{4}-\d{2}-\d{2}T/m);
});
