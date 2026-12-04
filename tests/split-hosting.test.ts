import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-split-'));
process.env.DATA_DIR = DIR;
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
process.env.SITE_URL = 'https://www.ochre.test';
process.env.ALLOWED_ORIGINS = 'https://preview.ochre.test/, not-a-url, https://x.test/path';
process.env.APP_URL = 'https://api.ochre.test';

const { createApp } = await import('../server/app.ts');
const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

test('the website origin may call the API, and only the exact origins listed', async () => {
  for (const origin of ['https://www.ochre.test', 'https://preview.ochre.test']) {
    const r = await fetch(`${base}/api/health`, { headers: { Origin: origin } });
    assert.equal(r.headers.get('access-control-allow-origin'), origin);
    assert.equal(r.headers.get('vary'), 'Origin');
    assert.equal(r.headers.get('access-control-allow-credentials'), null, 'no cookies cross sites');
  }
  for (const origin of ['https://evil.test', 'https://www.ochre.test.evil.test', 'http://www.ochre.test', 'https://x.test']) {
    const r = await fetch(`${base}/api/health`, { headers: { Origin: origin } });
    assert.equal(r.headers.get('access-control-allow-origin'), null, origin);
  }
});

test('preflight succeeds for the website and carries nothing for strangers', async () => {
  const ok = await fetch(`${base}/api/reservations`, { method: 'OPTIONS', headers: { Origin: 'https://www.ochre.test', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-chat-pass' } });
  assert.equal(ok.status, 204);
  assert.match(ok.headers.get('access-control-allow-headers') || '', /X-Chat-Pass/);
  const bad = await fetch(`${base}/api/reservations`, { method: 'OPTIONS', headers: { Origin: 'https://evil.test', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(bad.status, 204);
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
});

test('the chat origin check accepts the website but not other sites', async () => {
  const post = (origin: string) => fetch(`${base}/api/chat`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' });
  assert.notEqual((await post('https://www.ochre.test')).status, 403);
  assert.equal((await post('https://evil.test')).status, 403);
});

test('emails link to the website for site pages and to this server for signed pages', async () => {
  const { siteUrl, appUrl } = await import('../server/env.ts');
  assert.equal(siteUrl(), 'https://www.ochre.test');
  assert.equal(appUrl(), 'https://api.ochre.test');
  const { unsubscribeUrl } = await import('../server/unsubscribe.ts');
  assert.ok(unsubscribeUrl('a@b.co').startsWith('https://api.ochre.test/unsubscribe'));
});

test('the Vercel config rewrites only the read-only pages, adds security headers, and the host script keeps it valid', () => {
  const v = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8'));
  // Same-origin proxy to the VPS: every proxied destination is https and ends with its own source path.
  const proxied = v.rewrites.filter((r: any) => /^https:/.test(r.destination));
  for (const r of proxied) assert.ok(r.destination.endsWith(r.source), r.source);
  for (const want of ['/api/:path*', '/staff/:path*', '/privacy', '/.well-known/security.txt']) assert.ok(proxied.some((r: any) => r.source === want), want);
  assert.ok(!proxied.some((r: any) => r.source.startsWith('/api/agent')), 'the agent API is never proxied');
  const keys = v.headers.flatMap((h: any) => h.headers.map((x: any) => x.key));
  for (const k of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy']) assert.ok(keys.includes(k), k);
  const script = fs.readFileSync(path.resolve('scripts/set-api-host.mjs'), 'utf8');
  assert.ok(script.includes('usage: node scripts/set-api-host.mjs api.yourdomain.com'));
});

test('the VPS stack runs the app privately behind Caddy and hides the agent API from the internet', () => {
  const kit = path.resolve('ops/n8n');
  const compose = fs.readFileSync(path.join(kit, 'docker-compose.yml'), 'utf8');
  const caddy = fs.readFileSync(path.join(kit, 'Caddyfile'), 'utf8');
  assert.match(compose, /OCHRE_APP_URL: http:\/\/app:3000/);
  assert.match(compose, /N8N_WEBHOOK_URL: http:\/\/n8n:5678\/webhook\//);
  assert.match(compose, /app_data:\/app\/data/);
  assert.ok(!/^\s+ports:[\s\S]{0,40}3000/m.test(compose), 'the app is not published directly');
  assert.match(caddy, /path \/api\/agent\/\*\s*\n\s*respond @internal 404/);
  assert.match(caddy, /reverse_proxy app:3000/);
  const env = fs.readFileSync(path.join(kit, 'app.env.example'), 'utf8');
  assert.match(env, /^STAFF_PASSWORD=/m);
  assert.ok(!/^(APP_URL|DATA_DIR|PORT)=/m.test(env), 'values the compose file sets are not repeated');
});

test('the app-only stack joins an existing network, publishes no port and passes the shared secrets', () => {
  const dir = path.resolve('ops/app');
  const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
  assert.ok(!/^\s+ports:/m.test(compose), 'no published ports');
  assert.match(compose, /external: true/);
  for (const k of ['OCHRE_AGENT_TOKEN', 'OCHRE_EXPORT_TOKEN', 'OCHRE_WEBHOOK_SECRET', 'API_DOMAIN', 'SITE_URL', 'SHARED_NETWORK', 'N8N_CONTAINER']) {
    assert.match(fs.readFileSync(path.join(dir, '.env.example'), 'utf8'), new RegExp(`^#?\\s*${k}=`, 'm'), k);
  }
  assert.match(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'), /respond @internal 404/);
  const rewrites = JSON.parse(fs.readFileSync(path.resolve('vercel.json'), 'utf8')).rewrites as { source: string; destination: string }[];
  // Vercel uses the first matching rewrite, so the agent API block must come before the /api proxy.
  const firstApi = rewrites.findIndex((r) => r.source.startsWith('/api'));
  assert.equal(rewrites[firstApi].source, '/api/agent');
  assert.ok(rewrites.slice(0, 2).every((r) => r.source.startsWith('/api/agent') && !r.destination.startsWith('http')), 'agent API is not proxied');
  for (const r of rewrites.filter((x) => x.destination.startsWith('http'))) assert.match(r.destination, /^https:\/\//);
  assert.ok(rewrites.some((r) => r.source === '/privacy' && r.destination.endsWith('/privacy')));
});
