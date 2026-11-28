import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

// Production hosting path (server.ts in NODE_ENV=production). Built against a throwaway dist/ so
// the test does not depend on `vite build` having run first.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-'));
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-dist-'));
fs.mkdirSync(path.join(dist, 'assets'));
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>spa</title>');
fs.writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');

const { createApp } = await import('../server/app.ts');
const { registerStatic } = await import('../server/static.ts');

const app = createApp({ isProd: true });
registerStatic(app, dist); // threw at boot under Express 5 with the old bare '*' route
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => {
  server.close();
  for (const d of [dist, process.env.DATA_DIR!]) fs.rmSync(d, { recursive: true, force: true });
});

test('SPA fallback serves index.html for the root and deep links', async () => {
  for (const p of ['/', '/menu', '/a/b/c']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    assert.match(await r.text(), /<title>spa<\/title>/, p);
  }
});

test('hashed assets are served with a long, immutable cache', async () => {
  const r = await fetch(`${base}/assets/app-abc123.js`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control') ?? '', /immutable/);
});

test('unknown API routes still return a JSON 404, not the page', async () => {
  const r = await fetch(`${base}/api/nope`);
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: 'Not found.' });
});

test('the page fallback is rate-limited per client', async () => {
  const limited = createApp({ isProd: true });
  registerStatic(limited, dist, { pagesPerMinute: 2 });
  const srv = limited.listen(0);
  try {
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/menu`;
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url)).status, 200);
    const blocked = await fetch(url);
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get('retry-after'));
  } finally {
    srv.close();
  }
});

test('missing dist/ fails loudly at startup', () => {
  assert.throws(() => registerStatic(createApp(), path.join(dist, 'missing')), /dist\/ not found/);
});
