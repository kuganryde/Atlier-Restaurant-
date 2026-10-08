import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  SEATS_PER_SEATING,
  SEATINGS,
  type ReservationInput,
  type ReservationRecord,
  type Seating,
} from '../src/shared/booking.ts';

// Append-only JSONL files. Fine for a single-instance restaurant site; swap for
// Postgres/Supabase behind the same interface when running multiple instances.
const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const RES_FILE = path.join(DATA_DIR, 'reservations.jsonl');
const NEWS_FILE = path.join(DATA_DIR, 'newsletter.jsonl');
const INQ_FILE = path.join(DATA_DIR, 'inquiries.jsonl');

try {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  // Prove the directory is writable now, not at the first booking.
  fs.accessSync(DATA_DIR, fs.constants.W_OK);
} catch (err) {
  throw new Error(`DATA_DIR (${DATA_DIR}) is not writable. On Render, attach a persistent disk and mount it there. ${(err as Error).message}`);
}
if (process.env.NODE_ENV === 'production') {
  if (process.env.DATA_DIR) console.log(`[store] writing to ${DATA_DIR}`);
  else console.warn('[store] DATA_DIR is not set: data lives on the container filesystem and is lost on every redeploy or restart.');
}

function readLines<T>(file: string): T[] {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l) as T];
      } catch {
        return []; // skip a torn line rather than fail every request
      }
    });
}

function append(file: string, row: unknown) {
  fs.appendFileSync(file, JSON.stringify(row) + '\n', { mode: 0o600 });
}

// Serialises writes so two simultaneous bookings cannot both pass the capacity check.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => T): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next as Promise<T>;
}

export function seatsTaken(date: string): Record<Seating, number> {
  const out = Object.fromEntries(SEATINGS.map((s) => [s, 0])) as Record<Seating, number>;
  for (const r of readLines<ReservationRecord>(RES_FILE)) {
    if (r.date === date && r.seating in out) out[r.seating] += r.party;
  }
  return out;
}

export function availability(date: string) {
  const taken = seatsTaken(date);
  return SEATINGS.map((seating) => ({
    seating,
    seatsLeft: Math.max(0, SEATS_PER_SEATING - taken[seating]),
  }));
}

export type BookResult =
  | { ok: true; record: ReservationRecord }
  | { ok: false; reason: 'full'; seatsLeft: number };

export function book(input: ReservationInput): Promise<BookResult> {
  return serial<BookResult>(() => {
    const left = SEATS_PER_SEATING - seatsTaken(input.date)[input.seating];
    if (input.party > left) return { ok: false, reason: 'full', seatsLeft: Math.max(0, left) };
    const { website: _w, consent: _c, ...rest } = input;
    const record: ReservationRecord = {
      ...rest,
      id: 'AO-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
      createdAt: new Date().toISOString(),
    };
    append(RES_FILE, record);
    return { ok: true, record };
  });
}

// The newsletter file is an event log: `{email, createdAt}` subscribes,
// `{email, unsubscribedAt}` unsubscribes. The latest event per address wins,
// so history is kept and someone can re-subscribe later.
type NewsEvent = { email: string; createdAt?: string; unsubscribedAt?: string };

function isActive(email: string): boolean {
  let active = false;
  for (const e of readLines<NewsEvent>(NEWS_FILE)) if (e.email === email) active = !e.unsubscribedAt;
  return active;
}

export function subscribe(email: string): Promise<{ created: boolean }> {
  return serial(() => {
    if (isActive(email)) return { created: false };
    append(NEWS_FILE, { email, createdAt: new Date().toISOString() });
    return { created: true };
  });
}

export function unsubscribe(email: string): Promise<{ removed: boolean }> {
  return serial(() => {
    if (!isActive(email)) return { removed: false };
    append(NEWS_FILE, { email, unsubscribedAt: new Date().toISOString() });
    return { removed: true };
  });
}

export function addInquiry(row: { name: string; email: string; message: string }) {
  return serial(() => append(INQ_FILE, { ...row, createdAt: new Date().toISOString() }));
}
