import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-legal-'));
delete process.env.LEGAL_REVIEWED;
const { createApp } = await import('../server/app.ts');
const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }); });

test('privacy, terms and accessibility pages exist and are marked as drafts until reviewed', async () => {
  for (const p of ['/privacy', '/terms', '/accessibility']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    const html = await r.text();
    assert.match(html, /Draft for legal review/, p);
    assert.match(html, /<h1>/, p);
  }
});

test('the privacy policy discloses DeepSeek, Resend, Render and the PDPA', async () => {
  const html = await (await fetch(base + '/privacy')).text();
  for (const s of ['DeepSeek', 'Resend', 'Render', 'PDPA', 'dietary']) assert.ok(html.toLowerCase().includes(s.toLowerCase()), s);
});

test('the terms state the 24h auto-release rule that the scheduler enforces', async () => {
  const html = await (await fetch(base + '/terms')).text();
  assert.match(html, /24 hours before service/);
  assert.match(html, /automatically released/);
});

test('the draft banner disappears once LEGAL_REVIEWED=true', async () => {
  process.env.LEGAL_REVIEWED = 'true';
  const html = await (await fetch(base + '/privacy')).text();
  assert.ok(!html.includes('Draft for legal review'));
  delete process.env.LEGAL_REVIEWED;
});
