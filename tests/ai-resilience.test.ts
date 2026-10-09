import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-res-'));
process.env.DEEPSEEK_API_KEY = 'sk-test-deepseek-key-0000';
const { createApp } = await import('../server/app.ts');
const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });

let providerCalls = 0;
let mode: 'down' | 'ok' = 'down';
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  if (String(url).startsWith('https://api.deepseek.com')) {
    providerCalls++;
    return mode === 'down' ? new Response('boom', { status: 503 }) : new Response(JSON.stringify({ choices: [{ message: { content: 'Hello from the hearth.' } }] }), { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;

let n = 0; // distinct text each call, so the repeated-message guard is not what these tests exercise
const chat = (content = `hi ${++n}`) => realFetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content }] }) });

test('when DeepSeek is down the API degrades gracefully, then stops calling it (circuit breaker)', async () => {
  for (let i = 0; i < 5; i++) {
    const r = await chat();
    assert.equal(r.status, 503);
    assert.match((await r.json()).error, /booking form/);
  }
  assert.equal(providerCalls, 5);
  const before = providerCalls;
  assert.equal((await chat()).status, 503);
  assert.equal(providerCalls, before, 'breaker is open: no further calls reach the provider');
});

test('chat is rate limited per IP', async () => {
  const codes: number[] = [];
  for (let i = 0; i < 14; i++) codes.push((await chat()).status);
  assert.ok(codes.includes(429), `expected a 429 in ${codes.join(',')}`);
});

test('bad chat payloads are rejected before any model call', async () => {
  const before = providerCalls;
  const post = (body: unknown) => realFetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const rs = await Promise.all([post({}), post({ messages: 'x' }), post({ messages: [{ role: 'assistant', content: 'hi' }] }), post({ messages: [{ role: 'user', content: '   ' }] })]);
  assert.ok(rs.every((r) => r.status === 400 || r.status === 429));
  assert.equal(providerCalls, before);
});
