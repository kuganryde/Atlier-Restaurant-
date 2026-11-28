import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  MAX_ADVANCE_DAYS,
  SEATS_PER_SEATING,
  SEATINGS,
  addDays,
  isOpenDay,
  slotStartMs,
  todayLocal,
  type BookingSource,
  type Experience,
  type InquiryRecord,
  type ReservationInput,
  type ReservationRecord,
  type Seating,
  type WaitlistEntry,
} from '../src/shared/booking.ts';
import { cfgInt } from './limits.ts';

// Append-only JSONL files. Fine for a single-instance restaurant site; swap for
// Postgres/Supabase behind the same interface when running multiple instances.
const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const RES_FILE = path.join(DATA_DIR, 'reservations.jsonl');
const NEWS_FILE = path.join(DATA_DIR, 'newsletter.jsonl');
const INQ_FILE = path.join(DATA_DIR, 'inquiries.jsonl');
// Changes to a booking after it is made (cancel, reconfirm, move, reminders) are appended as events,
// never edits in place: the history is auditable and a crash cannot corrupt an existing booking.
const RES_EVENTS = path.join(DATA_DIR, 'reservation-events.jsonl');
const WL_FILE = path.join(DATA_DIR, 'waitlist.jsonl');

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

// In-memory indexes make every booking check O(1) instead of re-reading the whole file, so
// thousands of simultaneous attempts cost microseconds each. The JSONL files stay the durable
// source of truth and the indexes are rebuilt from them at startup.
const byId = new Map<string, ReservationRecord>();
const byEmail = new Map<string, ReservationRecord[]>();
const seatIndex = new Map<string, number>(); // "date|seating" -> seats taken by ACTIVE bookings

const seatKey = (date: string, seating: string) => `${date}|${seating}`;
const isActive = (r: ReservationRecord) => r.status !== 'cancelled';
const seatsAdd = (date: string, seating: string, n: number) => seatIndex.set(seatKey(date, seating), (seatIndex.get(seatKey(date, seating)) ?? 0) + n);

function indexRecord(r: ReservationRecord) {
  byId.set(r.id, r);
  const list = byEmail.get(r.email) ?? [];
  list.push(r);
  byEmail.set(r.email, list);
  if (isActive(r)) seatsAdd(r.date, r.seating, r.party);
}

type ResEvent =
  | { type: 'cancel'; id: string; at: string; by: 'guest' | 'system' | 'staff' }
  | { type: 'reconfirm'; id: string; at: string }
  | { type: 'modify'; id: string; at: string; date: string; seating: Seating; party: number }
  | { type: 'reminder'; id: string; at: string; kind: 'r48' | 'r30' | 'r4' | 'released' }
  | { type: 'attend'; id: string; at: string; state: 'arrived' | 'noshow' | null }
  | { type: 'note'; id: string; at: string; note: string };

function applyEvent(ev: ResEvent) {
  const r = byId.get(ev.id);
  if (!r) return;
  switch (ev.type) {
    case 'cancel':
      if (isActive(r)) seatsAdd(r.date, r.seating, -r.party);
      r.status = 'cancelled';
      r.cancelledAt = ev.at;
      r.cancelledBy = ev.by;
      break;
    case 'reconfirm':
      r.reconfirmedAt = ev.at;
      break;
    case 'modify':
      if (isActive(r)) seatsAdd(r.date, r.seating, -r.party);
      r.date = ev.date;
      r.seating = ev.seating;
      r.party = ev.party;
      if (isActive(r)) seatsAdd(r.date, r.seating, r.party);
      break;
    case 'reminder':
      r.reminders = { ...r.reminders, [ev.kind]: ev.at };
      break;
    case 'attend':
      if (ev.state) r.attendance = ev.state;
      else delete r.attendance;
      break;
    case 'note':
      if (ev.note) r.staffNote = ev.note;
      else delete r.staffNote;
      break;
  }
}

function emit(ev: ResEvent) {
  append(RES_EVENTS, ev); // durable first, then memory
  applyEvent(ev);
}

// ---- waitlist state ----
const wl = new Map<string, WaitlistEntry>();
type WlEvent =
  | { type: 'join'; entry: WaitlistEntry }
  | { type: 'offer'; id: string; seating: Seating; expiresAt: string }
  | { type: 'status'; id: string; status: WaitlistEntry['status']; reservationId?: string };

function applyWl(ev: WlEvent) {
  if (ev.type === 'join') {
    wl.set(ev.entry.id, { ...ev.entry });
    return;
  }
  const e = wl.get(ev.id);
  if (!e) return;
  if (ev.type === 'offer') {
    e.status = 'offered';
    e.offerSeating = ev.seating;
    e.offerExpiresAt = ev.expiresAt;
  } else {
    e.status = ev.status;
    if (ev.reservationId) e.reservationId = ev.reservationId;
  }
}
function emitWl(ev: WlEvent) {
  append(WL_FILE, ev);
  applyWl(ev);
}

for (const r of readLines<ReservationRecord>(RES_FILE)) indexRecord(r);
for (const ev of readLines<ResEvent>(RES_EVENTS)) applyEvent(ev);
for (const ev of readLines<WlEvent>(WL_FILE)) applyWl(ev);

const OFFER_MS = () => cfgInt('WAITLIST_OFFER_MIN', 30) * 60_000;
const liveOffer = (e: WaitlistEntry, now: number) => e.status === 'offered' && Date.parse(e.offerExpiresAt!) > now;

/** Seats promised to waitlisted guests with an open offer. Nobody else can book them meanwhile. */
export function heldSeats(date: string, seating: Seating, now = Date.now(), excludeId?: string): number {
  let n = 0;
  for (const e of wl.values()) if (e.date === date && e.offerSeating === seating && e.id !== excludeId && liveOffer(e, now)) n += e.party;
  return n;
}

export function seatsTaken(date: string): Record<Seating, number> {
  return Object.fromEntries(SEATINGS.map((s) => [s, seatIndex.get(seatKey(date, s)) ?? 0])) as Record<Seating, number>;
}

export function availability(date: string, now = Date.now()) {
  const taken = seatsTaken(date);
  return SEATINGS.map((seating) => ({
    seating,
    seatsLeft: Math.max(0, SEATS_PER_SEATING - taken[seating] - heldSeats(date, seating, now)),
  }));
}

export const reservationCount = () => byId.size;
export const getReservation = (id: string): ReservationRecord | undefined => {
  const r = byId.get(id);
  return r && { ...r, reminders: r.reminders && { ...r.reminders } };
};
/** Snapshot of active bookings that have not started yet (for the reminder scheduler). */
export const upcomingActive = (now = Date.now()): ReservationRecord[] =>
  [...byId.values()].filter((r) => isActive(r) && slotStartMs(r.date, r.seating) > now).map((r) => ({ ...r, reminders: { ...r.reminders } }));

export type BookResult =
  | { ok: true; record: ReservationRecord }
  | { ok: false; reason: 'full'; seatsLeft: number }
  | { ok: false; reason: 'duplicate'; record: ReservationRecord }
  | { ok: false; reason: 'email_limit' }
  | { ok: false; reason: 'past' }
  | { ok: false; reason: 'busy' };

// Bound the backlog: past this many waiting writes we refuse (503) instead of growing memory.
const MAX_PENDING = cfgInt('BOOKING_MAX_PENDING', 500);
// One email cannot hoard seats: at most this many bookings per rolling 24 hours.
const MAX_PER_EMAIL_DAY = cfgInt('BOOKING_MAX_PER_EMAIL_DAY', 3);
let pending = 0;

function newRecord(input: Omit<ReservationInput, 'website' | 'consent'>, source?: BookingSource): ReservationRecord {
  const { date, seating, party, experience, name, email, phone, notes } = input;
  return { date, seating, party, experience, name, email, phone, notes, ...(source ? { source } : {}), id: 'AO-' + crypto.randomBytes(4).toString('hex').toUpperCase(), createdAt: new Date().toISOString() };
}

export function book(input: ReservationInput, source?: BookingSource): Promise<BookResult> {
  if (pending >= MAX_PENDING) return Promise.resolve({ ok: false, reason: 'busy' });
  pending++;
  return serial<BookResult>(() => {
    try {
      if (slotStartMs(input.date, input.seating) <= Date.now()) return { ok: false, reason: 'past' };
      const mine = (byEmail.get(input.email) ?? []).filter(isActive);
      // Same guest, same night and seating: refuse (also makes a retried request idempotent).
      const dupe = mine.find((r) => r.date === input.date && r.seating === input.seating);
      if (dupe) return { ok: false, reason: 'duplicate', record: dupe };
      const dayAgo = Date.now() - 24 * 3600 * 1000;
      if (mine.filter((r) => Date.parse(r.createdAt) > dayAgo).length >= MAX_PER_EMAIL_DAY) return { ok: false, reason: 'email_limit' };
      const left = SEATS_PER_SEATING - (seatIndex.get(seatKey(input.date, input.seating)) ?? 0) - heldSeats(input.date, input.seating);
      if (input.party > left) return { ok: false, reason: 'full', seatsLeft: Math.max(0, left) };
      const record = newRecord(input, source);
      append(RES_FILE, record); // durable first, then the index: a crash never shows a seat that was not saved
      indexRecord(record);
      return { ok: true, record };
    } finally {
      pending--;
    }
  });
}

// ---- self-service changes ----

export type FreedResult = { offers: WaitlistEntry[] };

export function cancel(id: string, by: 'guest' | 'system' | 'staff', now = Date.now()): Promise<({ ok: true; record: ReservationRecord } & FreedResult) | { ok: false; reason: 'unknown' | 'already' }> {
  return serial(() => {
    const r = byId.get(id);
    if (!r) return { ok: false as const, reason: 'unknown' as const };
    if (!isActive(r)) return { ok: false as const, reason: 'already' as const };
    emit({ type: 'cancel', id, at: new Date().toISOString(), by });
    return { ok: true as const, record: { ...r }, offers: offerFreedSeats(r.date, now) };
  });
}

export function reconfirm(id: string): Promise<{ ok: true; record: ReservationRecord } | { ok: false; reason: 'unknown' | 'cancelled' }> {
  return serial(() => {
    const r = byId.get(id);
    if (!r) return { ok: false as const, reason: 'unknown' as const };
    if (!isActive(r)) return { ok: false as const, reason: 'cancelled' as const };
    if (!r.reconfirmedAt) emit({ type: 'reconfirm', id, at: new Date().toISOString() });
    return { ok: true as const, record: { ...r } };
  });
}

export function markReminder(id: string, kind: 'r48' | 'r30' | 'r4' | 'released'): Promise<void> {
  return serial(() => emit({ type: 'reminder', id, kind, at: new Date().toISOString() }));
}

// ---- staff dashboard ----

const copy = (r: ReservationRecord): ReservationRecord => ({ ...r, reminders: r.reminders && { ...r.reminders } });

/** Every booking for a night (cancelled ones included, so staff can see what changed), in service order. */
export const reservationsOn = (date: string): ReservationRecord[] =>
  [...byId.values()]
    .filter((r) => r.date === date)
    .sort((a, b) => a.seating.localeCompare(b.seating) || a.name.localeCompare(b.name))
    .map(copy);

/** Waitlist rows for a night that still matter (waiting or holding an offer), oldest first. */
export const waitlistOn = (date: string): WaitlistEntry[] =>
  [...wl.values()]
    .filter((e) => e.date === date && (e.status === 'waiting' || e.status === 'offered'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((e) => ({ ...e }));

export function setAttendance(id: string, state: 'arrived' | 'noshow' | null): Promise<{ ok: boolean }> {
  return serial(() => {
    const r = byId.get(id);
    if (!r || !isActive(r)) return { ok: false };
    emit({ type: 'attend', id, state, at: new Date().toISOString() });
    return { ok: true };
  });
}

export function setStaffNote(id: string, note: string): Promise<{ ok: boolean }> {
  return serial(() => {
    if (!byId.has(id)) return { ok: false };
    emit({ type: 'note', id, note: note.slice(0, 300), at: new Date().toISOString() });
    return { ok: true };
  });
}

/** Attendance and cover totals over a date range (inclusive): the numbers that prove the system's value. */
export function attendanceStats(from: string, to: string) {
  let booked = 0, covers = 0, arrived = 0, noshow = 0, cancelled = 0, autoReleased = 0;
  for (const r of byId.values()) {
    if (r.date < from || r.date > to) continue;
    if (!isActive(r)) {
      cancelled++;
      if (r.cancelledBy === 'system') autoReleased++;
      continue;
    }
    booked++;
    covers += r.party;
    if (r.attendance === 'arrived') arrived += r.party;
    if (r.attendance === 'noshow') noshow += r.party;
  }
  return { booked, covers, arrived, noshow, cancelled, autoReleased };
}

export type ModifyResult =
  | ({ ok: true; record: ReservationRecord; before: { date: string; seating: Seating; party: number } } & FreedResult)
  | { ok: false; reason: 'unknown' | 'cancelled' | 'invalid' | 'past' | 'duplicate' | 'full'; seatsLeft?: number };

export function modify(id: string, to: { date: string; seating: Seating; party: number }): Promise<ModifyResult> {
  return serial<ModifyResult>(() => {
    const r = byId.get(id);
    if (!r) return { ok: false, reason: 'unknown' };
    if (!isActive(r)) return { ok: false, reason: 'cancelled' };
    const today = todayLocal();
    if (!isOpenDay(to.date) || to.date < today || to.date > addDays(today, MAX_ADVANCE_DAYS) || !SEATINGS.includes(to.seating) || !Number.isInteger(to.party) || to.party < 1 || to.party > SEATS_PER_SEATING) {
      return { ok: false, reason: 'invalid' };
    }
    if (slotStartMs(to.date, to.seating) <= Date.now()) return { ok: false, reason: 'past' };
    if ((byEmail.get(r.email) ?? []).some((o) => o.id !== id && isActive(o) && o.date === to.date && o.seating === to.seating)) return { ok: false, reason: 'duplicate' };
    const sameSlot = r.date === to.date && r.seating === to.seating;
    const taken = (seatIndex.get(seatKey(to.date, to.seating)) ?? 0) - (sameSlot ? r.party : 0);
    const left = SEATS_PER_SEATING - taken - heldSeats(to.date, to.seating);
    if (to.party > left) return { ok: false, reason: 'full', seatsLeft: Math.max(0, left) };
    const before = { date: r.date, seating: r.seating, party: r.party };
    emit({ type: 'modify', id, at: new Date().toISOString(), ...to });
    // A move frees seats at the old slot (or a smaller party frees some at the same one).
    const offers = [...offerFreedSeats(before.date)];
    return { ok: true, record: { ...r }, before, offers };
  });
}

// ---- waitlist ----

export const getWaitlistEntry = (id: string): WaitlistEntry | undefined => {
  const e = wl.get(id);
  return e && { ...e };
};

const waitingFor = (date: string) => [...wl.values()].filter((e) => e.date === date && e.status === 'waiting').sort((a, b) => a.createdAt.localeCompare(b.createdAt));

export function waitlistPosition(id: string): number {
  const e = wl.get(id);
  if (!e || e.status !== 'waiting') return 0;
  return waitingFor(e.date).filter((o) => o.seating === 'any' || e.seating === 'any' || o.seating === e.seating).findIndex((o) => o.id === id) + 1;
}

/**
 * Seats just opened on `date`: offer them, first come first served, to waiting guests whose party
 * fits. Each offer holds its seats for WAITLIST_OFFER_MIN minutes. Must run inside serial().
 */
function offerFreedSeats(date: string, now = Date.now()): WaitlistEntry[] {
  const made: WaitlistEntry[] = [];
  if (slotStartMs(date, SEATINGS[SEATINGS.length - 1]) <= now) return made;
  for (const seating of SEATINGS) {
    if (slotStartMs(date, seating) <= now) continue;
    let free = SEATS_PER_SEATING - (seatIndex.get(seatKey(date, seating)) ?? 0) - heldSeats(date, seating, now);
    for (const e of waitingFor(date)) {
      if (e.status !== 'waiting' || free <= 0) continue;
      if ((e.seating === 'any' || e.seating === seating) && e.party <= free) {
        emitWl({ type: 'offer', id: e.id, seating, expiresAt: new Date(now + OFFER_MS()).toISOString() });
        free -= e.party;
        made.push({ ...wl.get(e.id)! });
      }
    }
  }
  return made;
}

export type JoinResult =
  | { ok: true; entry: WaitlistEntry; position: number }
  | { ok: false; reason: 'available' | 'duplicate' | 'limit' | 'past' };

export function joinWaitlist(input: { date: string; seating: Seating | 'any'; party: number; experience: Experience; name: string; email: string; phone?: string; notes?: string }): Promise<JoinResult> {
  return serial<JoinResult>(() => {
    const now = Date.now();
    const seatings = input.seating === 'any' ? [...SEATINGS] : [input.seating];
    if (seatings.every((s) => slotStartMs(input.date, s) <= now)) return { ok: false, reason: 'past' };
    // Only a genuinely full night needs a waitlist; otherwise they should simply book.
    const fits = seatings.some((s) => slotStartMs(input.date, s) > now && SEATS_PER_SEATING - (seatIndex.get(seatKey(input.date, s)) ?? 0) - heldSeats(input.date, s, now) >= input.party);
    if (fits) return { ok: false, reason: 'available' };
    const mine = [...wl.values()].filter((e) => e.email === input.email && (e.status === 'waiting' || e.status === 'offered'));
    if (mine.some((e) => e.date === input.date && (e.seating === input.seating || e.seating === 'any' || input.seating === 'any'))) return { ok: false, reason: 'duplicate' };
    if (mine.length >= 3) return { ok: false, reason: 'limit' };
    const entry: WaitlistEntry = { ...input, id: 'WL-' + crypto.randomBytes(4).toString('hex').toUpperCase(), createdAt: new Date().toISOString(), status: 'waiting' };
    emitWl({ type: 'join', entry });
    return { ok: true, entry: { ...entry }, position: waitlistPosition(entry.id) };
  });
}

export function leaveWaitlist(id: string, status: 'left' | 'declined' = 'left'): Promise<({ ok: true; entry: WaitlistEntry } & FreedResult) | { ok: false }> {
  return serial(() => {
    const e = wl.get(id);
    if (!e || (e.status !== 'waiting' && e.status !== 'offered')) return { ok: false as const };
    const wasOffered = e.status === 'offered';
    emitWl({ type: 'status', id, status });
    // A declined offer frees its held seats for the next person in line.
    return { ok: true as const, entry: { ...e }, offers: wasOffered ? offerFreedSeats(e.date) : [] };
  });
}

export type AcceptResult = { ok: true; record: ReservationRecord } | { ok: false; reason: 'unknown' | 'expired' | 'full' | 'duplicate' | 'not_offered' };

/** The offered guest takes the held seats: becomes a normal booking, atomically. */
export function acceptOffer(id: string): Promise<AcceptResult> {
  return serial<AcceptResult>(() => {
    const e = wl.get(id);
    if (!e) return { ok: false, reason: 'unknown' };
    if (e.status !== 'offered') return { ok: false, reason: 'not_offered' };
    const now = Date.now();
    if (!liveOffer(e, now)) return { ok: false, reason: 'expired' };
    const seating = e.offerSeating!;
    if ((byEmail.get(e.email) ?? []).some((r) => isActive(r) && r.date === e.date && r.seating === seating)) return { ok: false, reason: 'duplicate' };
    const left = SEATS_PER_SEATING - (seatIndex.get(seatKey(e.date, seating)) ?? 0) - heldSeats(e.date, seating, now, e.id);
    if (e.party > left) return { ok: false, reason: 'full' };
    const record = newRecord({ date: e.date, seating, party: e.party, experience: e.experience, name: e.name, email: e.email, phone: e.phone, notes: e.notes }, 'waitlist');
    append(RES_FILE, record);
    indexRecord(record);
    emitWl({ type: 'status', id, status: 'accepted', reservationId: record.id });
    return { ok: true, record };
  });
}

/** Expire stale offers and waiting entries for slots that have passed; cascade freed seats to the next in line. */
export function sweepWaitlist(now = Date.now()): Promise<{ expired: WaitlistEntry[]; offers: WaitlistEntry[] }> {
  return serial(() => {
    const expired: WaitlistEntry[] = [];
    const dates = new Set<string>();
    for (const e of [...wl.values()]) {
      if (e.status === 'offered' && !liveOffer(e, now)) {
        emitWl({ type: 'status', id: e.id, status: 'expired' });
        expired.push({ ...e });
        dates.add(e.date);
      } else if (e.status === 'waiting' && SEATINGS.every((s) => slotStartMs(e.date, s) <= now)) {
        emitWl({ type: 'status', id: e.id, status: 'expired' });
      }
    }
    const offers = [...dates].flatMap((d) => offerFreedSeats(d, now));
    return { expired, offers };
  });
}

// The newsletter file is an event log, replayed into memory at startup:
//   {email, requestedAt}     a sign-up asked for, waiting for the guest to confirm by email (double opt-in)
//   {email, createdAt}       subscribed (confirmed). Older single-opt-in rows are treated the same way
//   {email, unsubscribedAt}  unsubscribed
// The latest event per address wins, so history is kept and someone can re-subscribe later.
type NewsEvent = { email: string; requestedAt?: string; createdAt?: string; unsubscribedAt?: string };
const news = new Map<string, { active: boolean; requestedAt?: string }>();
function applyNews(e: NewsEvent) {
  const cur = news.get(e.email) ?? { active: false };
  if (e.requestedAt) cur.requestedAt = e.requestedAt;
  if (e.createdAt) { cur.active = true; delete cur.requestedAt; }
  if (e.unsubscribedAt) { cur.active = false; delete cur.requestedAt; }
  news.set(e.email, cur);
}
for (const e of readLines<NewsEvent>(NEWS_FILE)) applyNews(e);
const isSubscribed = (email: string) => news.get(email)?.active === true;

const RESEND_CONFIRM_MS = 24 * 3600_000;

/**
 * A visitor asked to subscribe. Nothing is subscribed yet: they must confirm from the email we send,
 * so typing someone else's address cannot sign them up. `send` tells the caller whether to email;
 * a pending request is not re-sent within 24 hours, so the form cannot be used to pester one address.
 */
export function requestSubscribe(email: string, now = Date.now()): Promise<{ send: boolean }> {
  return serial(() => {
    const cur = news.get(email);
    if (cur?.active) return { send: false };
    if (cur?.requestedAt && now - Date.parse(cur.requestedAt) < RESEND_CONFIRM_MS) return { send: false };
    const ev: NewsEvent = { email, requestedAt: new Date(now).toISOString() };
    append(NEWS_FILE, ev);
    applyNews(ev);
    return { send: true };
  });
}

/** The guest confirmed from the emailed link. Idempotent: `created` is true only the first time. */
export function subscribe(email: string): Promise<{ created: boolean }> {
  return serial(() => {
    if (isSubscribed(email)) return { created: false };
    const ev: NewsEvent = { email, createdAt: new Date().toISOString() };
    append(NEWS_FILE, ev);
    applyNews(ev);
    return { created: true };
  });
}
export function unsubscribe(email: string): Promise<{ removed: boolean }> {
  return serial(() => {
    if (!isSubscribed(email) && !news.get(email)?.requestedAt) return { removed: false };
    const was = isSubscribed(email);
    const ev: NewsEvent = { email, unsubscribedAt: new Date().toISOString() };
    append(NEWS_FILE, ev);
    applyNews(ev);
    return { removed: was };
  });
}

const inquiries: InquiryRecord[] = readLines<InquiryRecord>(INQ_FILE).map((r, i) => ({
  ...r,
  id: r.id || `INQ-${String(i + 1).padStart(4, '0')}`,
}));

export function addInquiry(row: { name: string; email: string; message: string; source?: 'form' | 'ai' }): Promise<InquiryRecord> {
  return serial(() => {
    const rec: InquiryRecord = {
      id: 'INQ-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
      name: row.name,
      email: row.email,
      message: row.message,
      source: row.source ?? 'form',
      createdAt: new Date().toISOString(),
    };
    append(INQ_FILE, rec);
    inquiries.push(rec);
    return rec;
  });
}

export const recentInquiries = (limit = 50): InquiryRecord[] =>
  [...inquiries].reverse().slice(0, limit).map((i) => ({ ...i }));

// ---- Runtime Admin & Agent Controls ----

export interface RuntimeConfig {
  conciergeEnabled: boolean;
  autoReleaseEnabled: boolean;
  n8nEventsEnabled: boolean;
  llmProvider: 'auto' | 'ollama' | 'deepseek';
}

const CONFIG_FILE = path.join(DATA_DIR, 'agent-config.json');
function loadRuntimeConfig(): RuntimeConfig {
  const defaults: RuntimeConfig = {
    conciergeEnabled: true,
    autoReleaseEnabled: process.env.AUTO_RELEASE_UNCONFIRMED !== 'false',
    n8nEventsEnabled: true,
    llmProvider: (process.env.AI_PROVIDER as RuntimeConfig['llmProvider']) || 'auto',
  };
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) as Partial<RuntimeConfig>;
      return { ...defaults, ...parsed };
    }
  } catch { /* fallback to defaults */ }
  return defaults;
}
let runtimeConfig: RuntimeConfig = loadRuntimeConfig();

export const getRuntimeConfig = (): RuntimeConfig => ({ ...runtimeConfig });

export function setRuntimeConfig(patch: Partial<RuntimeConfig>): Promise<RuntimeConfig> {
  return serial(() => {
    runtimeConfig = { ...runtimeConfig, ...patch };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(runtimeConfig, null, 2), { mode: 0o600 });
    return { ...runtimeConfig };
  });
}

// ---- Comprehensive Reservation & Agent Analytics Report ----

export interface ReservationReport {
  generatedAt: string;
  windowDays: number;
  from: string;
  to: string;
  totals: {
    activeBookings: number;
    covers: number;
    reconfirmed: number;
    reconfirmRatePct: number;
    arrivedCovers: number;
    noshowCovers: number;
    noShowRatePct: number;
    cancelledBookings: number;
    autoReleasedBookings: number;
    occupancyPct: number;
  };
  bySource: Record<string, { bookings: number; covers: number }>;
  bySeating: Record<string, { bookings: number; covers: number }>;
  byExperience: Record<string, { bookings: number; covers: number }>;
  waitlist: { waiting: number; offered: number; accepted: number; expired: number; total: number };
  inquiries: { total: number; recent: InquiryRecord[] };
  upcomingNights: { date: string; covers: number; capacity: number; occupancyPct: number; waitlistCount: number; seatings: { seating: Seating; seatsLeft: number }[] }[];
}

export function reportSummary(windowDays = 30, now = Date.now()): ReservationReport {
  const today = todayLocal(new Date(now));
  const from = addDays(today, -windowDays);
  const to = addDays(today, windowDays);

  let activeBookings = 0, covers = 0, reconfirmed = 0, arrivedCovers = 0, noshowCovers = 0, cancelledBookings = 0, autoReleasedBookings = 0;
  const bySource: Record<string, { bookings: number; covers: number }> = {};
  const bySeating: Record<string, { bookings: number; covers: number }> = { '17:30': { bookings: 0, covers: 0 }, '20:45': { bookings: 0, covers: 0 } };
  const byExperience: Record<string, { bookings: number; covers: number }> = {};

  for (const r of byId.values()) {
    if (r.date < from || r.date > to) continue;
    if (!isActive(r)) {
      cancelledBookings++;
      if (r.cancelledBy === 'system') autoReleasedBookings++;
      continue;
    }
    activeBookings++;
    covers += r.party;
    if (r.reconfirmedAt) reconfirmed++;
    if (r.attendance === 'arrived') arrivedCovers += r.party;
    if (r.attendance === 'noshow') noshowCovers += r.party;
    const src = r.source || 'form';
    bySource[src] = bySource[src] || { bookings: 0, covers: 0 };
    bySource[src].bookings++;
    bySource[src].covers += r.party;

    bySeating[r.seating] = bySeating[r.seating] || { bookings: 0, covers: 0 };
    bySeating[r.seating].bookings++;
    bySeating[r.seating].covers += r.party;

    byExperience[r.experience] = byExperience[r.experience] || { bookings: 0, covers: 0 };
    byExperience[r.experience].bookings++;
    byExperience[r.experience].covers += r.party;
  }

  let openNightsInRange = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) if (isOpenDay(d)) openNightsInRange++;
  const totalCapacity = Math.max(1, openNightsInRange * SEATINGS.length * SEATS_PER_SEATING);
  const pastCovers = [...byId.values()].filter((r) => isActive(r) && r.date >= from && r.date <= today).reduce((n, r) => n + r.party, 0);

  const wlStats = { waiting: 0, offered: 0, accepted: 0, expired: 0, total: 0 };
  for (const e of wl.values()) {
    wlStats.total++;
    if (e.status === 'waiting') wlStats.waiting++;
    else if (e.status === 'offered') wlStats.offered++;
    else if (e.status === 'accepted') wlStats.accepted++;
    else if (e.status === 'expired') wlStats.expired++;
  }

  const upcomingNights: ReservationReport['upcomingNights'] = [];
  for (let i = 0; upcomingNights.length < 10 && i < 60; i++) {
    const d = addDays(today, i);
    if (!isOpenDay(d)) continue;
    const av = availability(d, now);
    const cap = SEATINGS.length * SEATS_PER_SEATING;
    const nightCovers = reservationsOn(d).filter(isActive).reduce((n, r) => n + r.party, 0);
    upcomingNights.push({
      date: d,
      covers: nightCovers,
      capacity: cap,
      occupancyPct: Math.round((nightCovers / cap) * 100),
      waitlistCount: waitlistOn(d).length,
      seatings: av,
    });
  }

  const decided = arrivedCovers + noshowCovers;
  return {
    generatedAt: new Date(now).toISOString(),
    windowDays,
    from,
    to,
    totals: {
      activeBookings,
      covers,
      reconfirmed,
      reconfirmRatePct: activeBookings ? Math.round((reconfirmed / activeBookings) * 100) : 0,
      arrivedCovers,
      noshowCovers,
      noShowRatePct: decided ? Math.round((noshowCovers / decided) * 100) : 0,
      cancelledBookings,
      autoReleasedBookings,
      occupancyPct: Math.min(100, Math.round((pastCovers / totalCapacity) * 100)),
    },
    bySource,
    bySeating,
    byExperience,
    waitlist: wlStats,
    inquiries: { total: inquiries.length, recent: recentInquiries(10) },
    upcomingNights,
  };
}
