import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-human-'));
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
process.env.STAFF_PASSWORD = '';
const { createApp } = await import('../server/app.ts');
const { chatPassValid, issueChatPass } = await import('../server/humanCheck.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });

let verifyCalls = 0;
let cloudflare: 'normal' | 'down' = 'normal';
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  if (String(url).startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) {
    verifyCalls++;
    if (cloudflare === 'down') throw new Error('network');
    const body = new URLSearchParams(String(init.body));
    assert.equal(body.get('secret'), 'secret-key-0000');
    return new Response(JSON.stringify({ success: body.get('response') === 'good-token-0000' }), { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;

const on = () => { process.env.TURNSTILE_SITE_KEY = 'site-key-0000'; process.env.TURNSTILE_SECRET_KEY = 'secret-key-0000'; };
const off = () => { delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY; delete process.env.TURNSTILE_FAIL_OPEN; };
const post = (p: string, body: unknown, headers: Record<string, string> = {}) =>
  realFetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.0.1', ...headers }, body: JSON.stringify(body) });
const date = upcomingOpenDates(todayLocal(), 6)[5];
const booking = (over: Record<string, unknown> = {}) => ({ date, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada', email: `h${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });

test('with no keys configured nothing changes: forms work and /api/config reports no site key', async () => {
  off();
  assert.deepEqual(await (await realFetch(base + '/api/config')).json(), { turnstileSiteKey: null });
  assert.equal((await post('/api/reservations', booking())).status, 201);
  const before = verifyCalls;
  assert.equal(verifyCalls, before);
});

test('with keys configured, the site key is published and half a configuration counts as off', async () => {
  on();
  assert.deepEqual(await (await realFetch(base + '/api/config')).json(), { turnstileSiteKey: 'site-key-0000' });
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.deepEqual(await (await realFetch(base + '/api/config')).json(), { turnstileSiteKey: null });
  off();
});

test('every public form rejects a missing or invalid token and accepts a valid one', async () => {
  on();
  const forms: [string, () => Record<string, unknown>, number][] = [
    ['/api/reservations', () => booking(), 201],
    ['/api/waitlist', () => booking({ date: upcomingOpenDates(todayLocal(), 4)[3] }), 409], // valid human, but that night has seats: the waitlist politely declines
    ['/api/newsletter', () => ({ email: 'ok@example.com' }), 201],
    ['/api/inquiries', () => ({ name: 'Grace', email: 'g@example.com', message: 'Dinner for twenty in November' }), 201],
  ];
  for (const [p, mk, okStatus] of forms) {
    const before = verifyCalls;
    const none = await post(p, mk());
    assert.equal(none.status, 403, `${p} without a token`);
    assert.equal((await none.json()).code, 'human_check');
    assert.equal((await post(p, { ...mk(), turnstileToken: 'bad-token-00000' })).status, 403, `${p} with a bad token`);
    const good = await post(p, { ...mk(), turnstileToken: 'good-token-0000' });
    assert.equal(good.status, okStatus, `${p} with a good token`);
    assert.ok(verifyCalls > before, `${p} verified with Cloudflare`);
  }
  off();
});

test('a bot that skips the token never creates a booking', async () => {
  on();
  const email = 'bot@example.com';
  assert.equal((await post('/api/reservations', booking({ email }))).status, 403);
  const rows = fs.existsSync(path.join(process.env.DATA_DIR!, 'reservations.jsonl')) ? fs.readFileSync(path.join(process.env.DATA_DIR!, 'reservations.jsonl'), 'utf8') : '';
  assert.ok(!rows.includes(email));
  off();
});

test('when Cloudflare is unreachable we fail closed, unless the owner chose to fail open', async () => {
  on();
  cloudflare = 'down';
  const r = await post('/api/newsletter', { email: 'down@example.com', turnstileToken: 'good-token-0000' });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).code, 'human_check_unavailable');
  process.env.TURNSTILE_FAIL_OPEN = 'true';
  assert.equal((await post('/api/newsletter', { email: 'down@example.com', turnstileToken: 'good-token-0000' })).status, 201);
  cloudflare = 'normal';
  off();
});

test('chat needs a pass once checked: no pass is 401, a pass is tied to its address, and bad ones fail', async () => {
  on();
  const chat = (headers: Record<string, string> = {}) => post('/api/chat', { messages: [{ role: 'user', content: 'hello there' }] }, headers);
  const none = await chat();
  assert.equal(none.status, 401);
  assert.equal((await none.json()).code, 'pass_required');

  assert.equal((await post('/api/chat/pass', {})).status, 403, 'a pass needs a valid token');
  const issued = await post('/api/chat/pass', { turnstileToken: 'good-token-0000' });
  assert.equal(issued.status, 200);
  const { pass } = await issued.json();
  assert.ok(pass);

  assert.notEqual((await chat({ 'X-Chat-Pass': pass })).status, 401, 'a valid pass is accepted (the AI itself is off in this test)');
  assert.equal((await chat({ 'X-Chat-Pass': pass, 'X-Forwarded-For': '10.9.0.2' })).status, 401, 'a pass stolen to another address is useless');
  assert.equal((await chat({ 'X-Chat-Pass': pass.replace(/.$/, (c: string) => (c === '0' ? '1' : '0')) })).status, 401, 'a tampered pass fails');
  assert.equal(chatPassValid(issueChatPass('10.9.0.1', Date.now() - 31 * 60_000).pass, '10.9.0.1'), false, 'an expired pass fails');
  off();
  assert.notEqual((await chat()).status, 401, 'no checking configured: chat is open as before');
});

test('the production CSP allows Cloudflare Turnstile and nothing else new', async () => {
  const prod = createApp({ isProd: true }).listen(0);
  try {
    const r = await realFetch(`http://127.0.0.1:${(prod.address() as AddressInfo).port}/api/health`);
    const csp = r.headers.get('content-security-policy')!;
    assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com;/);
    assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com;/);
    assert.match(csp, /connect-src 'self' https:\/\/challenges\.cloudflare\.com;/);
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'still no inline scripts');
  } finally {
    prod.close();
  }
});

test('typefaces are self-hosted: no Google Fonts link, and the production CSP names no font host', async () => {
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(html), 'index.html must not load fonts from Google');
  const prod = createApp({ isProd: true }).listen(0);
  try {
    const r = await realFetch(`http://127.0.0.1:${(prod.address() as AddressInfo).port}/api/health`);
    const csp = r.headers.get('content-security-policy')!;
    assert.ok(!/googleapis|gstatic/.test(csp));
    assert.match(csp, /font-src 'self' data:;/);
    assert.match(csp, /style-src 'self' 'unsafe-inline';/);
  } finally {
    prod.close();
  }
});
