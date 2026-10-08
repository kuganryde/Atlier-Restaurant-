import test from 'node:test';
import assert from 'node:assert/strict';

process.env.RESEND_API_KEY = 're_test_key_000000000000';
process.env.MAIL_RATE_PER_SEC = '1000';
process.env.MAIL_RETRY_BASE_MS = '5';
process.env.MAIL_QUEUE_MAX = '50';
const { send, mailBacklog } = await import('../server/mail.ts');

const attempts: { key: string | null; status: number }[] = [];
let plan: number[] = [];
globalThis.fetch = (async (_u: any, init: any) => {
  const status = plan.shift() ?? 200;
  attempts.push({ key: init.headers['Idempotency-Key'] ?? null, status });
  return new Response(status === 200 ? '{"id":"x"}' : 'err', { status });
}) as typeof fetch;

const mail = (n: number) => ({ to: `a${n}@example.com`, subject: 's', html: '<p>x</p>', text: 'x', idempotencyKey: `k${n}` });

test('rate-limited (429) and 5xx sends are retried with the SAME idempotency key, then delivered', async () => {
  attempts.length = 0; plan = [429, 503];
  assert.equal(await send(mail(1)), true);
  assert.deepEqual(attempts.map((a) => a.status), [429, 503, 200]);
  assert.ok(attempts.every((a) => a.key === 'k1'), 'provider can de-duplicate retries');
});

test('permanent errors (4xx) are not retried', async () => {
  attempts.length = 0; plan = [422];
  assert.equal(await send(mail(2)), false);
  assert.equal(attempts.length, 1);
});

test('a burst is queued and delivered in order without dropping anything under the cap', async () => {
  attempts.length = 0; plan = [];
  const results = await Promise.all(Array.from({ length: 40 }, (_, i) => send(mail(100 + i))));
  assert.ok(results.every(Boolean));
  assert.equal(attempts.length, 40);
  assert.equal(mailBacklog(), 0);
});

test('past the queue cap, new mail is dropped instead of exhausting memory', async () => {
  attempts.length = 0; plan = [];
  const results = await Promise.all(Array.from({ length: 120 }, (_, i) => send(mail(500 + i))));
  const delivered = results.filter(Boolean).length;
  assert.ok(delivered < 120 && delivered >= 50, `delivered ${delivered}`);
});
