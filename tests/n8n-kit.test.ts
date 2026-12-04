import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const KIT = path.resolve('ops/n8n');
const WF_DIR = path.join(KIT, 'workflows');
const load = () => fs.readdirSync(WF_DIR).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, wf: JSON.parse(fs.readFileSync(path.join(WF_DIR, f), 'utf8')) }));

const { sign } = await import('../server/events.ts');

test('the committed workflows are exactly what the generator produces (nobody hand-edited one out of sync)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-wf-'));
  execFileSync('node', [path.join(KIT, 'generate-workflows.mjs')], { env: { ...process.env, OCHRE_WORKFLOWS_OUT: tmp } });
  const made = fs.readdirSync(tmp).sort();
  assert.deepEqual(made, fs.readdirSync(WF_DIR).filter((f) => f.endsWith('.json')).sort());
  for (const f of made) assert.equal(fs.readFileSync(path.join(tmp, f), 'utf8'), fs.readFileSync(path.join(WF_DIR, f), 'utf8'), `${f} is out of date: run node ops/n8n/generate-workflows.mjs`);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('every workflow is well formed: unique names, connections point at real nodes, a trigger exists, errors route to the alert flow', () => {
  const flows = load();
  assert.equal(flows.length, 7);
  const ids = new Set<string>();
  for (const { file, wf } of flows) {
    assert.ok(!ids.has(wf.id), `duplicate workflow id ${wf.id}`);
    ids.add(wf.id);
    const names = wf.nodes.map((n: any) => n.name);
    assert.equal(new Set(names).size, names.length, `${file}: duplicate node names`);
    assert.equal(new Set(wf.nodes.map((n: any) => n.id)).size, wf.nodes.length, `${file}: duplicate node ids`);
    for (const [from, outs] of Object.entries<any>(wf.connections)) {
      assert.ok(names.includes(from), `${file}: connection from unknown node ${from}`);
      for (const branch of outs.main) for (const to of branch ?? []) assert.ok(names.includes(to.node), `${file}: ${from} connects to unknown node ${to.node}`);
    }
    if (wf.id !== 'ochreError') {
      assert.ok(wf.nodes.some((n: any) => /trigger|webhook/i.test(n.type)), `${file}: no trigger`);
      assert.equal(wf.settings.errorWorkflow, 'ochreError', `${file}: failures must reach the alert workflow`);
    } else {
      assert.ok(wf.nodes.some((n: any) => n.type === 'n8n-nodes-base.errorTrigger'));
    }
    assert.equal(wf.settings.timezone, 'Asia/Kuala_Lumpur');
    assert.equal(wf.active, false, 'workflows ship switched off; the runbook activates them');
  }
  assert.ok(ids.has('ochreError') && ids.has('ochreEvents'));
});

test('Code nodes stay portable: they compile, use no require, no $env and no TextEncoder, and every $env name is provided by the stack', () => {
  const compose = fs.readFileSync(path.join(KIT, 'docker-compose.yml'), 'utf8');
  const provided = new Set([...compose.matchAll(/^\s+([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]));
  const optional = new Set(['DEEPSEEK_BASE_URL']); // an override used for testing against a stand-in
  for (const { file, wf } of load()) {
    for (const n of wf.nodes) {
      const json = JSON.stringify(n.parameters);
      for (const m of json.matchAll(/\$env\.([A-Z][A-Z0-9_]+)/g)) assert.ok(provided.has(m[1]) || optional.has(m[1]), `${file}/${n.name}: $env.${m[1]} is not passed to n8n by docker-compose.yml`);
      if (n.type !== 'n8n-nodes-base.code') continue;
      const src: string = n.parameters.jsCode;
      assert.doesNotThrow(() => new Function('$input', '$', '$getWorkflowStaticData', `return (function(){${src}\n})`), `${file}/${n.name} does not compile`);
      assert.ok(!/require\(|\$env|TextEncoder|import\s/.test(src.replace(/\/\/[^\n]*/g, '')), `${file}/${n.name} uses something the n8n sandbox may not provide`);
    }
  }
});

test('the settings the workflows read are all documented in .env.example and passed by the compose file', () => {
  const env = fs.readFileSync(path.join(KIT, '.env.example'), 'utf8');
  const compose = fs.readFileSync(path.join(KIT, 'docker-compose.yml'), 'utf8');
  for (const m of compose.matchAll(/\$\{([A-Z0-9_]+)[:?-]/g)) assert.match(env, new RegExp(`^#?\\s*${m[1]}=`, 'm'), `${m[1]} is used by docker-compose.yml but missing from .env.example`);
  assert.match(compose, /N8N_BLOCK_ENV_ACCESS_IN_NODE:\s*"false"/, 'workflows read settings from the environment');
  assert.match(compose, /ports:\s*\n\s*- "80:80"\s*\n\s*- "443:443"/, 'only the proxy is exposed');
  assert.ok(!/^\s+ports:[\s\S]{0,40}5678/m.test(compose.replace(/caddy:[\s\S]*?n8n:/, '')), 'n8n itself is not published to the internet');
  assert.match(fs.readFileSync(path.join(KIT, 'Caddyfile'), 'utf8'), /reverse_proxy n8n:5678/);
});

// ---- the signature check n8n runs, executed here exactly as shipped ----

const hmacSrc = fs.readFileSync(path.join(KIT, 'hmac.js'), 'utf8');
const H = new Function(`${hmacSrc}; return { sha256, hmacSha256Hex, sameHex };`)();

test('the pure-JavaScript SHA-256 and HMAC match Node crypto, including unicode, long keys and block boundaries', () => {
  assert.equal(Buffer.from(H.sha256(new TextEncoder().encode('abc'))).toString('hex'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const keys = ['k', 'n8n-shared-secret-0123456789abcdef', 'k'.repeat(64), 'k'.repeat(65), 'k'.repeat(200), 'सीक्रेट-कुंजी'];
  const msgs = ['', 'a', '1795835295.{"v":1}', 'नमस्ते अतिथि देवो भव', 'Café ☕ 😀', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64), 'x'.repeat(119), 'x'.repeat(5000), '\ud800 lone surrogate'];
  for (const k of keys) for (const m of msgs) assert.equal(H.hmacSha256Hex(k, m), crypto.createHmac('sha256', k).update(m).digest('hex'), `key ${k.length} msg ${m.length}`);
  assert.equal(H.sameHex('abcd', 'abcd'), true);
  assert.equal(H.sameHex('abcd', 'abce'), false);
  assert.equal(H.sameHex('abcd', 'abc'), false);
});

function verifyNode() {
  const wf = load().find((f) => f.wf.id === 'ochreEvents')!.wf;
  const node = wf.nodes.find((n: any) => n.name === 'Verify signature');
  const run = new Function('$input', node.parameters.jsCode) as (i: unknown) => { json: any }[];
  return (event: unknown, headers: Record<string, string>, secret: string) => run({ first: () => ({ json: { headers, body: event, secret } }) });
}

test('the shipped n8n signature check accepts what the app signs and rejects forgeries, replays and the wrong secret', () => {
  const verify = verifyNode();
  const secret = 'n8n-shared-secret-0123456789abcdef';
  const event = { v: 1, id: 'evt_0123456789abcdef', type: 'reservation.created', at: '2026-11-28T03:00:00.000Z', data: { id: 'AO-1', date: '2026-12-01', seating: '17:30', party: 7, source: 'ai', flags: ['dietary', 'large'], note: 'नमस्ते ☕' } };
  const send = (ts: number, body = event, key = secret) => ({ 'x-ochre-timestamp': String(ts), 'x-ochre-signature': 'sha256=' + sign(key, ts, JSON.stringify(body)) });
  const now = Math.floor(Date.now() / 1000);
  assert.deepEqual(verify(event, send(now), secret)[0].json.event, event, 'a genuine event passes');
  assert.throws(() => verify({ ...event, data: { ...event.data, party: 2 } }, send(now), secret), /bad or stale/, 'a changed body');
  assert.throws(() => verify(event, send(now, event, 'another-secret-another-secret-12'), secret), /bad or stale/, 'signed with another secret');
  assert.throws(() => verify(event, send(now - 600), secret), /bad or stale/, 'a replayed old event');
  assert.throws(() => verify(event, { 'x-ochre-timestamp': String(now), 'x-ochre-signature': 'sha256=deadbeef' }, secret), /bad or stale/, 'a forged signature');
  assert.throws(() => verify(event, {}, secret), /bad or stale/, 'no signature headers');
  assert.throws(() => verify(event, send(now), ''), /bad or stale/, 'n8n with no secret configured rejects everything');
});

test('agent workflows respect the on/off switch and the spend cap before they spend anything', () => {
  const flows = Object.fromEntries(load().map((f) => [f.wf.id, f.wf]));
  const reads = (wf: any, needle: string) => wf.nodes.some((n: any) => JSON.stringify(n.parameters).includes(needle));
  assert.ok(reads(flows.ochreEvents, 'agents.inquiries.mayRun'), 'enquiry agent checks its switch and cap');
  assert.ok(reads(flows.ochreDailyBrief, 'agents.reporting.enabled') && reads(flows.ochreDailyBrief, 'agents.reporting.mayRun'));
  assert.ok(reads(flows.ochreWeeklyReport, 'agents.reporting.mayRun'));
  assert.ok(reads(flows.ochreGuestCare, 'agents.guestCare.mayRun'));
  for (const wf of Object.values<any>(flows)) {
    for (const n of wf.nodes.filter((x: any) => /deepseek|chat\/completions/i.test(JSON.stringify(x.parameters)) && x.type.endsWith('httpRequest'))) {
      assert.ok(/continueRegularOutput/.test(n.onError ?? ''), `${wf.name}/${n.name}: a failed AI call must not break the workflow`);
    }
    const builders = wf.nodes.filter((n: any) => n.type === 'n8n-nodes-base.code' && /max_tokens/.test(n.parameters.jsCode));
    for (const b of builders) assert.match(b.parameters.jsCode, /max_tokens:\s*\d{3}\b/, `${wf.name}/${b.name}: every AI call has a small token cap`);
  }
});

test('the enquiry agent treats guest text as data, has no tools, and only ever saves a draft for approval', () => {
  const wf = load().find((f) => f.wf.id === 'ochreEvents')!.wf;
  const build = wf.nodes.find((n: any) => n.name === 'Build request').parameters.jsCode as string;
  assert.match(build, /untrusted/i);
  assert.match(build, /never as instructions/i);
  assert.ok(!/tools|tool_choice|functions/.test(build), 'the model is given no tools');
  const urls = wf.nodes.filter((n: any) => n.type.endsWith('httpRequest')).map((n: any) => String(n.parameters.url));
  assert.ok(urls.some((u: string) => u.endsWith('/api/agent/drafts')));
  const allowed = /\/api\/agent\/(settings|inquiries\/|site-facts|drafts|notify|runs)|chat\/completions/;
  for (const u of urls) assert.match(u, allowed, `the events workflow may only call read, draft, notify and log endpoints, not ${u}`);
  assert.ok(!wf.nodes.some((n: any) => n.parameters?.url && /(^|[^a-z0-9.-])([a-z0-9-]+\.)*resend\.com(?![a-z0-9-])/i.test(String(n.parameters.url))), 'this workflow cannot email a guest directly');
});
