import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import type { AddressInfo } from 'net';

const SRC = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-restore-src-'));
process.env.DATA_DIR = SRC;
process.env.UNSUBSCRIBE_SECRET = 'test-secret-test-secret-test-secret';
const EXPORT = 'export-token-0123456789-0123456789-abcdef';
process.env.AGENT_EXPORT_TOKEN = EXPORT;
const { createApp } = await import('../server/app.ts');
const { createReservation } = await import('../server/bookingService.ts');
const actions = await import('../server/bookingActions.ts');
const store = await import('../server/store.ts');
const admin = await import('../server/admin.ts');
const { parseBundle, restoreBundle, digestOf, RestoreError, DATA_FILES } = await import('../scripts/restore.ts');
const { upcomingOpenDates, todayLocal } = await import('../src/shared/booking.ts');

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const temps: string[] = [SRC];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ochre-restore-')); temps.push(d); return d; };
after(() => { server.close(); for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });

const dates = upcomingOpenDates(todayLocal(), 8);
const mk = (over: Record<string, unknown> = {}) => ({ date: dates[4], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Ada', email: `r${Math.random().toString(36).slice(2)}@example.com`, consent: true, ...over });

async function exportBundle() {
  const r = await fetch(base + '/api/agent/export', { headers: { Authorization: `Bearer ${EXPORT}` } });
  assert.equal(r.status, 200);
  return r.text();
}

test('backup then restore reproduces the restaurant: bookings, cancellations, waitlist, notes, caps and VIPs', async () => {
  const a = await createReservation(mk({ party: 4, notes: 'Shellfish allergy' }), 'form');
  const b = await createReservation(mk({ date: dates[5], party: 14 }), 'form');
  assert.ok(a.ok && b.ok);
  await store.setAttendance((a as any).record.id, 'arrived');
  await store.setStaffNote((a as any).record.id, 'Window seat');
  const w = await actions.joinWaitlist({ date: dates[5], seating: '17:30', party: 2, experience: '11-Course Signature Tasting', name: 'Wait', email: 'w@example.com', consent: true });
  assert.ok(w.ok);
  await actions.cancelBooking((b as any).record.id, 'guest');
  await actions.setCapacity(dates[6], '20:45', 6, 'Held for press');
  admin.setVip('vip@example.com', true, 'Corner seat');

  const raw = await exportBundle();
  const dest = tmp();
  const result = restoreBundle(parseBundle(raw), dest);
  assert.ok(result.counts['reservations.jsonl'] >= 2);
  const read = (d: string, f: string) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8') : ''); // a file never written is an empty one
  for (const f of DATA_FILES) assert.equal(read(dest, f), read(SRC, f), `${f} is identical after restore`);

  // and a brand new process, started on the restored folder, sees the same restaurant
  const probe = `
    const store = await import('./server/store.ts'); const admin = await import('./server/admin.ts');
    const rows = store.reservationsBetween('2000-01-01', '2999-12-31');
    console.log(JSON.stringify({ n: rows.length, noted: rows.filter((r) => r.staffNote === 'Window seat').length, cancelled: rows.filter((r) => r.status === 'cancelled').length,
      cap: admin.capFor(${JSON.stringify(dates[6])}, '20:45'), vip: admin.getVip('vip@example.com')?.note, wait: store.waitlistBetween('2000-01-01','2999-12-31').length }));`;
  const out = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', probe], { env: { ...process.env, DATA_DIR: dest }, encoding: 'utf8' }).trim().split('\n').pop()!);
  assert.equal(out.n, store.reservationsBetween('2000-01-01', '2999-12-31').length);
  assert.equal(out.noted, 1);
  assert.equal(out.cancelled, 1);
  assert.equal(out.cap, 6);
  assert.equal(out.vip, 'Corner seat');
  assert.equal(out.wait, 1);
});

test('restore refuses to overwrite live bookings, and --force copies them aside first', async () => {
  const bundle = parseBundle(await exportBundle());
  const dest = tmp();
  restoreBundle(bundle, dest);
  fs.appendFileSync(path.join(dest, 'reservations.jsonl'), JSON.stringify({ id: 'AO-LIVE0001', date: dates[1], seating: '17:30', party: 2, experience: 'x', name: 'Live', email: 'live@example.com', createdAt: new Date().toISOString() }) + '\n');
  assert.throws(() => restoreBundle(bundle, dest), /already holds bookings/);
  assert.ok(fs.readFileSync(path.join(dest, 'reservations.jsonl'), 'utf8').includes('AO-LIVE0001'), 'nothing was changed');
  const r = restoreBundle(bundle, dest, { force: true });
  assert.ok(r.savedTo && fs.readFileSync(path.join(r.savedTo, 'reservations.jsonl'), 'utf8').includes('AO-LIVE0001'), 'the live data was copied aside');
  assert.ok(!fs.readFileSync(path.join(dest, 'reservations.jsonl'), 'utf8').includes('AO-LIVE0001'));
});

test('a damaged, edited or hostile bundle is refused', async () => {
  const good = JSON.parse(await exportBundle());
  assert.throws(() => parseBundle('not json'), RestoreError);
  assert.throws(() => parseBundle('{"hello":1}'), /not a backup bundle/);
  assert.throws(() => parseBundle(JSON.stringify({ files: { 'reservations.jsonl': '', '../../etc/passwd': 'x' } })), /unexpected file name/);
  assert.throws(() => parseBundle(JSON.stringify({ files: { 'reservations.jsonl': '', 'evil.sh': 'x' } })), /unexpected file name/);
  assert.throws(() => parseBundle(JSON.stringify({ files: { 'admin.jsonl': '' } })), /no reservations/);
  const tampered = { ...good, files: { ...good.files, 'reservations.jsonl': good.files['reservations.jsonl'] + '{"id":"AO-FAKE0001"}\n' } };
  assert.throws(() => restoreBundle(parseBundle(JSON.stringify(tampered)), tmp()), /checksum/);
  assert.equal(good.sha256, digestOf(good.files), 'the export digest matches what restore computes');
});

test('a torn last line from a backup taken mid-write is dropped, not restored half-written', () => {
  const files: Record<string, string> = { 'reservations.jsonl': '{"id":"AO-1","date":"2026-12-01"}\n{"id":"AO-2","date":"2026-12', 'admin.jsonl': '' };
  const dest = tmp();
  const r = restoreBundle({ files }, dest);
  assert.equal(r.counts['reservations.jsonl'], 1);
  assert.equal(fs.readFileSync(path.join(dest, 'reservations.jsonl'), 'utf8'), '{"id":"AO-1","date":"2026-12-01"}\n');
  assert.equal(fs.statSync(path.join(dest, 'reservations.jsonl')).mode & 0o077, 0, 'private to the owner');
});

test('the command line works end to end', async () => {
  const file = path.join(tmp(), 'backup.json');
  fs.writeFileSync(file, await exportBundle());
  const dest = tmp();
  const out = execFileSync(process.execPath, ['--import', 'tsx', 'scripts/restore.ts', file, '--data-dir', dest], { encoding: 'utf8' });
  assert.match(out, /Restored into/);
  assert.match(out, /reservations\.jsonl: \d+ records/);
  let failed = false;
  try { execFileSync(process.execPath, ['--import', 'tsx', 'scripts/restore.ts', file, '--data-dir', dest], { encoding: 'utf8', stdio: 'pipe' }); } catch { failed = true; }
  assert.ok(failed, 'a second restore into the same folder is refused');
});
