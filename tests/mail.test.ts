import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-mail-'));
process.env.RESEND_API_KEY = 're_test_key';
process.env.MAIL_RATE_PER_SEC = '1000'; // the real queue paces sends; tests need not wait for it
process.env.MAIL_RETRY_BASE_MS = '5';
const { createApp } = await import('../server/app.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const realFetch = globalThis.fetch;
const sent: any[] = [];
const recordingFetch = (async (url: any, init: any) => {
  if (String(url).startsWith('https://api.resend.com')) {
    sent.push({ headers: init.headers, body: JSON.parse(init.body) });
    return new Response('{"id":"x"}', { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;
globalThis.fetch = recordingFetch;
after(() => { server.close(); fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });

const post = (url: string, body: unknown) => realFetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Mail is sent fire-and-forget after the response, so wait for the expected count (not a fixed delay),
// then a short grace period so an unexpected extra send would still be caught.
const settle = async (expected = 1) => {
  for (let i = 0; i < 150 && sent.length < expected; i++) await sleep(20);
  await sleep(40);
};

test('booking emails the guest and the team, with escaped HTML', async () => {
  sent.length = 0;
  const date = upcomingOpenDates(todayLocal(), 2)[1];
  const r = await post('/api/reservations', { date, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: '<b>Ada</b>', email: 'ada@example.com', notes: '<script>x</script>', consent: true });
  assert.equal(r.status, 201);
  await settle(2);
  assert.equal(sent.length, 2);
  const guest = sent.find((m) => m.body.to === 'ada@example.com');
  const team = sent.find((m) => m.body.to === 'reservations@atelierochre.com');
  assert.ok(guest && team);
  assert.equal(guest.headers.Authorization, 'Bearer re_test_key');
  assert.ok(!guest.body.html.includes('<script>') && !guest.body.html.includes('<b>Ada'));
  assert.equal(team.body.reply_to, 'ada@example.com');
});

test('newsletter welcome is sent once per address', async () => {
  sent.length = 0;
  await post('/api/newsletter', { email: 'n@example.com' });
  await post('/api/newsletter', { email: 'n@example.com' });
  await settle();
  assert.equal(sent.length, 1);
});

test('inquiry goes to events with reply-to; Resend failure does not fail the request', async () => {
  sent.length = 0;
  const ok = await post('/api/inquiries', { name: 'Grace', email: 'g@example.com', message: 'Dinner for twenty in November' });
  assert.equal(ok.status, 201);
  await settle();
  assert.equal(sent[0].body.to, 'events@atelierochre.com');
  assert.equal(sent[0].body.reply_to, 'g@example.com');

  process.env.MAIL_MAX_TRIES = '1'; // no retries here, so a leftover retry cannot leak into later tests
  globalThis.fetch = (async (url: any, init: any) => String(url).startsWith('https://api.resend.com') ? new Response('boom', { status: 500 }) : realFetch(url, init)) as typeof fetch;
  const still = await post('/api/inquiries', { name: 'Grace', email: 'g@example.com', message: 'Second enquiry for the salon' });
  assert.equal(still.status, 201);
  await settle();
  delete process.env.MAIL_MAX_TRIES;
});

test('welcome email carries a working signed unsubscribe link and one-click headers', async () => {
  globalThis.fetch = recordingFetch; // an earlier test swaps in a failing Resend
  sent.length = 0;
  await post('/api/newsletter', { email: 'unsub@example.com' });
  await settle();
  const m = sent[0].body;
  assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const url = new URL(m.headers['List-Unsubscribe'].slice(1, -1));
  assert.ok(m.html.includes('Unsubscribe') && m.text.includes(url.pathname));
  const local = base + url.pathname + url.search;

  // GET only shows a confirmation page and changes nothing
  assert.equal((await realFetch(local)).status, 200);
  // tampered token is refused
  // (always change the first token character: a fixed replacement was a no-op 1 time in 16)
  const tampered = local.replace(/t=(\w)/, (_m, c) => 't=' + (c === '0' ? '1' : '0'));
  assert.equal((await realFetch(tampered)).status, 400);
  // POST (one-click) unsubscribes
  const done = await realFetch(local, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.equal(done.status, 200);
  assert.match(await done.text(), /unsubscribed/i);

  // re-subscribing afterwards sends a fresh welcome
  sent.length = 0;
  await post('/api/newsletter', { email: 'unsub@example.com' });
  await settle();
  assert.equal(sent.length, 1);
});

test('emails use the Malaysian venue and the luxury layout; guest text stays escaped', async () => {
  globalThis.fetch = recordingFetch;
  sent.length = 0;
  const date = upcomingOpenDates(todayLocal(), 4)[3];
  await post('/api/reservations', { date, seating: '20:45', party: 3, experience: '11-Course Signature Tasting', name: 'Mei <i>Ling</i>', email: 'mei@example.com', consent: true });
  await settle(2);
  const guest = sent.find((m) => m.body.to === 'mei@example.com')!.body;
  assert.ok(guest.html.includes('Kuala Lumpur') && guest.text.includes('Kuala Lumpur'));
  assert.ok(!/London|\+44/.test(guest.html + guest.text));
  assert.ok(guest.html.includes('MYT') && guest.html.includes('Your seat at the hearth'));
  assert.ok(!guest.html.includes('<i>Ling'));
});
