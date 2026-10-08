import test from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreaker, WindowCounter, loadShed } from '../server/limits.ts';

test('WindowCounter: allows up to max, then blocks with a retry hint, then recovers', () => {
  const c = new WindowCounter(3, 1000);
  const t = 10_000;
  assert.ok(c.hit('a', t).ok && c.hit('a', t + 1).ok && c.hit('a', t + 2).ok);
  const blocked = c.hit('a', t + 3);
  assert.ok(!blocked.ok && blocked.retryAfterSec >= 1);
  assert.ok(c.hit('b', t + 3).ok, 'other keys are independent');
  assert.ok(c.hit('a', t + 1001).ok, 'window slides');
});

test('WindowCounter: memory is bounded', () => {
  const c = new WindowCounter(1, 1000, 100);
  for (let i = 0; i < 1000; i++) c.hit(`k${i}`);
  assert.ok(c.count('k0') === 0 && c.count('k999') === 1);
});

test('loadShed: answers 503 past the in-flight cap, releases on finish, never sheds health checks', () => {
  const mw = loadShed(2);
  const mk = (path = '/api/x') => {
    const handlers: Record<string, () => void> = {};
    const headers: Record<string, string> = {};
    const res: any = { statusCode: 200, on: (e: string, f: () => void) => (handlers[e] = f), setHeader: (k: string, v: string) => (headers[k] = v), status(c: number) { this.statusCode = c; return this; }, json() { return this; } };
    return { req: { path } as any, res, handlers, headers };
  };
  let passed = 0;
  const a = mk(), b = mk(), c = mk();
  for (const x of [a, b, c]) mw(x.req, x.res, () => passed++);
  assert.equal(passed, 2);
  assert.equal(c.res.statusCode, 503);
  assert.equal(c.headers['Retry-After'], '5');
  mw(mk('/api/health').req, mk().res, () => passed++);
  assert.equal(passed, 3);
  a.handlers.finish(); // a request completes: capacity returns
  const d = mk();
  mw(d.req, d.res, () => passed++);
  assert.equal(passed, 4);
});

test('CircuitBreaker: opens after N failures, closes after cool-down', () => {
  const b = new CircuitBreaker(3, 1000);
  b.failure(0); b.failure(1);
  assert.ok(!b.isOpen(2));
  b.failure(2);
  assert.ok(b.isOpen(500));
  assert.ok(!b.isOpen(1500));
});
