import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Concierge tools for existing bookings and private dining, ported from main onto the PR's agent.
// The point of these tests is the ownership check and the per-IP miss cap, not the happy path alone.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-manage-'));
process.env.DEEPSEEK_API_KEY = 'sk-test-deepseek-key-0000';
process.env.RESEND_API_KEY = 're_test_key_000000000000';
process.env.MAIL_RATE_PER_SEC = '1000';
process.env.AI_LOOKUP_MISSES_PER_IP_HOUR = '3';
process.env.AI_ABUSE_STRIKES = '100'; // test the lookup cap on its own, not the general abuse block
const { runAgent } = await import('../server/agent/agent.ts');
const store = await import('../server/store.ts');
const { createReservation } = await import('../server/bookingService.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');

type Reply = { content?: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] };
const script: Reply[] = [];
const modelCalls: any[] = [];
const emails: any[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  const u = String(url);
  if (u.startsWith('https://api.deepseek.com')) {
    modelCalls.push(JSON.parse(init.body));
    const next = script.shift();
    if (!next) return new Response('{}', { status: 500 });
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, ...next } }] }), { status: 200 });
  }
  if (u.startsWith('https://api.resend.com')) {
    emails.push(JSON.parse(init.body));
    return new Response('{"id":"x"}', { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;
after(() => fs.rmSync(process.env.DATA_DIR!, { recursive: true, force: true }));

const call = (name: string, args: unknown = {}) => ({ id: `c${Math.random()}`, type: 'function' as const, function: { name, arguments: JSON.stringify(args) } });
const use = (...calls: ReturnType<typeof call>[]): Reply => ({ tool_calls: calls });
const say = (content: string): Reply => ({ content });
const lastTool = () => JSON.parse(modelCalls.flatMap((c) => c.messages).filter((m: any) => m.role === 'tool').at(-1).content);
const user = (content: string) => [{ role: 'user' as const, content }];
const settle = () => new Promise((r) => setTimeout(r, 80));

const dates = upcomingOpenDates(todayLocal(), 20);
async function booking(email: string, date = dates[3]) {
  const r = await createReservation({ date, seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ana Guest', email, consent: true }, 'form');
  assert.ok(r.ok);
  return r.record;
}
async function tool(name: string, args: Record<string, unknown>, ip: string) {
  script.length = 0;
  modelCalls.length = 0;
  script.push(use(call(name, args)), say('Done.'));
  const out = await runAgent(user('about my booking'), null, ip);
  return { tool: lastTool(), out };
}

test('lookup needs the matching reference AND email, and misses look identical', async () => {
  const r = await booking('owner1@example.com');
  const ok = await tool('lookup_reservation', { reference: r.id.toLowerCase(), email: 'OWNER1@example.com' }, '10.9.0.1');
  assert.equal(ok.tool.ok, true);
  assert.equal(ok.tool.reference, r.id);

  const wrongEmail = await tool('lookup_reservation', { reference: r.id, email: 'someone@example.com' }, '10.9.0.2');
  const wrongRef = await tool('lookup_reservation', { reference: 'AO-00000000', email: 'owner1@example.com' }, '10.9.0.2');
  assert.equal(wrongEmail.tool.ok, false);
  assert.equal(wrongEmail.tool.error, wrongRef.tool.error, 'no hint whether the reference or the email was wrong');
  assert.ok(!JSON.stringify(wrongEmail.tool).includes('Ana'), 'no guest data on a miss');
});

test('reference guessing is capped per IP, even for a later correct pair; other IPs are unaffected', async () => {
  const r = await booking('owner2@example.com');
  const ip = '10.9.1.1';
  for (let i = 0; i < 3; i++) assert.equal((await tool('lookup_reservation', { reference: `AO-0000000${i}`, email: 'x@example.com' }, ip)).tool.ok, false);
  const blocked = await tool('lookup_reservation', { reference: r.id, email: 'owner2@example.com' }, ip);
  assert.equal(blocked.tool.ok, false);
  assert.match(blocked.tool.error, /Too many/);
  assert.equal((await tool('lookup_reservation', { reference: r.id, email: 'owner2@example.com' }, '10.9.1.2')).tool.ok, true);
});

test('modify moves the booking, returns booking links (not a bare manage URL) and rejects malformed input', async () => {
  const r = await booking('owner3@example.com');
  const bad = await tool('modify_reservation', { reference: r.id, email: 'owner3@example.com', date: 'next friday', seating: '17:30', party: 2 }, '10.9.2.1');
  assert.equal(bad.tool.ok, false);
  assert.equal(store.getReservation(r.id)!.date, r.date, 'unchanged');

  const moved = await tool('modify_reservation', { reference: r.id, email: 'owner3@example.com', date: dates[5], seating: '20:45', party: 3 }, '10.9.2.1');
  assert.equal(moved.tool.ok, true);
  const now = store.getReservation(r.id)!;
  assert.deepEqual([now.date, now.seating, now.party], [dates[5], '20:45', 3]);
  assert.ok(moved.out.booking?.links?.manage, 'chat card gets the manage link set');
  assert.equal(moved.out.booking?.date, dates[5]);

  const someoneElse = await tool('modify_reservation', { reference: r.id, email: 'intruder@example.com', date: dates[6], seating: '20:45', party: 3 }, '10.9.2.2');
  assert.equal(someoneElse.tool.ok, false);
  assert.equal(store.getReservation(r.id)!.date, dates[5]);
});

test('cancel needs explicit confirmation and the owner, then frees the seats', async () => {
  const r = await booking('owner4@example.com', dates[7]);
  const left = () => store.availability(dates[7]).find((s) => s.seating === '17:30')!.seatsLeft;
  assert.equal(left(), 12);
  assert.equal((await tool('cancel_reservation', { reference: r.id, email: 'owner4@example.com' }, '10.9.3.1')).tool.ok, false);
  assert.equal((await tool('cancel_reservation', { reference: r.id, email: 'other@example.com', confirm: true }, '10.9.3.1')).tool.ok, false);
  assert.equal(left(), 12);
  assert.equal((await tool('cancel_reservation', { reference: r.id, email: 'owner4@example.com', confirm: true }, '10.9.3.1')).tool.ok, true);
  assert.equal(left(), 14);
  assert.equal((await tool('cancel_reservation', { reference: r.id, email: 'owner4@example.com', confirm: true }, '10.9.3.1')).tool.ok, false, 'already cancelled');
});

test('private dining enquiry needs consent, is stored with an id, and is capped per IP', async () => {
  const base = { name: 'Priya Events', email: 'priya@example.com', message: 'Company dinner for 14 guests in March.' };
  assert.equal((await tool('submit_private_dining_inquiry', base, '10.9.4.1')).tool.ok, false);
  emails.length = 0;
  const ok = await tool('submit_private_dining_inquiry', { ...base, consent: true }, '10.9.4.1');
  assert.equal(ok.tool.ok, true);
  assert.ok(store.getInquiry(ok.tool.inquiryReference), 'stored and retrievable by the agent API');
  await settle();
  assert.ok(emails.length >= 1, 'events team emailed');
  await tool('submit_private_dining_inquiry', { ...base, consent: true }, '10.9.4.1');
  await tool('submit_private_dining_inquiry', { ...base, consent: true }, '10.9.4.1');
  const before = store.listInquiries().length;
  const capped = await tool('submit_private_dining_inquiry', { ...base, consent: true }, '10.9.4.1');
  assert.equal(capped.tool.ok, false);
  assert.equal(store.listInquiries().length, before, 'nothing stored past the cap');
});
