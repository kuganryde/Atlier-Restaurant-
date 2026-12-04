import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Provider selection and failover for the concierge's model client.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-prov-'));
const KEY = 'sk-test-deepseek-key-0000';
const { complete, activeProvider, aiEnabled } = await import('../server/agent/deepseek.ts');

const hits: { host: string; auth: string; body: any }[] = [];
let deepseekStatus = 200;
globalThis.fetch = (async (url: any, init: any) => {
  const u = new URL(String(url));
  hits.push({ host: u.host, auth: init.headers.Authorization, body: JSON.parse(init.body) });
  if (u.host === 'api.deepseek.com' && deepseekStatus !== 200) return new Response('{}', { status: deepseekStatus });
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `from ${u.host}` } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 });
}) as typeof fetch;

const msgs = [{ role: 'user' as const, content: 'hi' }];
const env = (o: Record<string, string | undefined>) => { for (const [k, v] of Object.entries(o)) v === undefined ? delete process.env[k] : (process.env[k] = v); };

test('no provider configured: concierge reports offline', async () => {
  env({ DEEPSEEK_API_KEY: undefined, OLLAMA_BASE_URL: undefined, AI_PROVIDER: undefined });
  assert.equal(aiEnabled(), false);
  assert.equal(activeProvider().provider, 'none');
  await assert.rejects(complete(msgs));
});

test('AI_PROVIDER=ollama keeps chats local and never sends the DeepSeek key there', async () => {
  env({ DEEPSEEK_API_KEY: KEY, OLLAMA_BASE_URL: 'http://127.0.0.1:11434', AI_PROVIDER: 'ollama' });
  hits.length = 0;
  const r = await complete(msgs);
  assert.equal(r.content, 'from 127.0.0.1:11434');
  assert.equal(hits.length, 1);
  assert.ok(!hits[0].auth.includes(KEY));
  assert.equal(hits[0].body.max_tokens, 240);
});

test('auto: DeepSeek first, Ollama only if DeepSeek fails; hosted tokens are metered, local ones are not', async () => {
  env({ AI_PROVIDER: 'auto' });
  hits.length = 0;
  const m = { calls: 0, tokensIn: 0, tokensOut: 0 };
  assert.equal((await complete(msgs, [], m)).content, 'from api.deepseek.com');
  assert.deepEqual(m, { calls: 1, tokensIn: 10, tokensOut: 5 });

  deepseekStatus = 503;
  hits.length = 0;
  const r = await complete(msgs, [], m);
  assert.equal(r.content, 'from 127.0.0.1:11434');
  assert.deepEqual(hits.map((h) => h.host), ['api.deepseek.com', '127.0.0.1:11434']);
  assert.deepEqual(m, { calls: 2, tokensIn: 10, tokensOut: 5 });
  deepseekStatus = 200;
});

test('no fallback when Ollama is not configured: the error surfaces so the chat degrades to the form', async () => {
  env({ OLLAMA_BASE_URL: undefined, AI_PROVIDER: 'auto' });
  deepseekStatus = 400;
  await assert.rejects(complete(msgs));
  deepseekStatus = 200;
});
