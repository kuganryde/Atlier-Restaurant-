// Shared by the browser and the server so both sides enforce the same rules.
// The server is the source of truth: client checks are UX only.

import { VENUE } from './venue.ts';

export const TIME_ZONE = VENUE.timeZone;
export const SEATS_PER_SEATING = 14; // counter seats around the hearth
export const MAX_ADVANCE_DAYS = 60;
export const OPEN_WEEKDAYS = [0, 3, 4, 5, 6]; // Sun, Wed, Thu, Fri, Sat (closed Mon & Tue)

export const SEATINGS = ['17:30', '20:45'] as const;
export type Seating = (typeof SEATINGS)[number];

export const EXPERIENCES = ['11-Course Signature Tasting', '11-Course Vegetarian Tasting', 'Cellar Reserve Pairing'] as const;
export type Experience = (typeof EXPERIENCES)[number];

export const PARTY_SIZES = [1, 2, 3, 4, 5, 6, 7, 8, 14] as const;

export interface ReservationInput {
  date: string; // YYYY-MM-DD, restaurant local date
  seating: Seating;
  party: number;
  experience: Experience;
  name: string;
  email: string;
  phone?: string;
  notes?: string;
  consent: boolean;
  website?: string; // honeypot: must stay empty
}

export type BookingSource = 'form' | 'ai' | 'staff' | 'waitlist';

export interface ReservationRecord extends Omit<ReservationInput, 'website' | 'consent'> {
  id: string;
  createdAt: string;
  /** Booking channel (form, ai, staff, waitlist). Absent on legacy records. */
  source?: BookingSource;
  /** Absent means active (older records predate cancellations). */
  status?: 'active' | 'cancelled';
  reconfirmedAt?: string;
  cancelledAt?: string;
  cancelledBy?: 'guest' | 'system' | 'staff';
  /** Reminder kinds already sent, so a restart never re-sends one. */
  reminders?: Partial<Record<'r48' | 'r30' | 'r4' | 'released', string>>;
  /** Set by staff on the night: who turned up. Absent until marked. */
  attendance?: 'arrived' | 'noshow';
  /** Private staff note (never shown to guests). */
  staffNote?: string;
}

export interface InquiryRecord {
  id: string;
  name: string;
  email: string;
  message: string;
  source?: 'form' | 'ai';
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  date: string;
  seating: Seating | 'any';
  party: number;
  experience: Experience;
  name: string;
  email: string;
  phone?: string;
  notes?: string;
  createdAt: string;
  status: 'waiting' | 'offered' | 'accepted' | 'expired' | 'declined' | 'left';
  /** Set while status is 'offered': the slot being held and when the hold ends. */
  offerSeating?: Seating;
  offerExpiresAt?: string;
  reservationId?: string;
}

/** Start of a seating as epoch ms (the venue's fixed UTC offset applied). */
export function slotStartMs(date: string, seating: Seating): number {
  return Date.parse(`${date}T${seating}:00${VENUE.utcOffset}`);
}
/** Dinner is a long tasting; calendar entries block this many hours. */
export const DINNER_HOURS = 3;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Pragmatic RFC 5322 subset; real verification happens when we email the guest.
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

/** Today's date in the restaurant's time zone, as YYYY-MM-DD. */
export function todayLocal(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function parseDate(date: string): Date | null {
  if (!DATE_RE.test(date)) return null;
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return null;
  return d;
}

export function addDays(date: string, days: number): string {
  const d = parseDate(date)!;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isOpenDay(date: string): boolean {
  const d = parseDate(date);
  return !!d && OPEN_WEEKDAYS.includes(d.getUTCDay());
}

/** Next `count` bookable dates starting from `today` (inclusive). */
export function upcomingOpenDates(today: string, count = 14): string[] {
  const out: string[] = [];
  for (let i = 0; i <= MAX_ADVANCE_DAYS && out.length < count; i++) {
    const d = addDays(today, i);
    if (isOpenDay(d)) out.push(d);
  }
  return out;
}

export function formatDate(date: string): string {
  const d = parseDate(date);
  if (!d) return date;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export type FieldErrors = Partial<Record<keyof ReservationInput, string>>;

const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';

/** Validates and normalises untrusted input. Never trusts types from the wire. */
export function validateReservation(
  raw: unknown,
  today: string = todayLocal(),
): { ok: true; value: ReservationInput } | { ok: false; errors: FieldErrors } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  const date = clean(r.date, 10);
  if (!parseDate(date)) errors.date = 'Choose a valid date.';
  else if (date < today) errors.date = 'That date has passed.';
  else if (date > addDays(today, MAX_ADVANCE_DAYS)) errors.date = `Bookings open ${MAX_ADVANCE_DAYS} days ahead.`;
  else if (!isOpenDay(date)) errors.date = 'We are closed Monday and Tuesday.';

  const seating = clean(r.seating, 5) as Seating;
  if (!SEATINGS.includes(seating)) errors.seating = 'Choose a seating.';

  const party = Number(r.party);
  if (!Number.isInteger(party) || party < 1 || party > SEATS_PER_SEATING) errors.party = `Party must be 1 to ${SEATS_PER_SEATING}.`;

  const experience = clean(r.experience, 60) as Experience;
  if (!EXPERIENCES.includes(experience)) errors.experience = 'Choose an experience.';

  const name = clean(r.name, 80);
  if (name.length < 2) errors.name = 'Please enter your name.';

  const email = clean(r.email, 320).toLowerCase();
  if (!EMAIL_RE.test(email)) errors.email = 'Enter a valid email address.';

  const phone = clean(r.phone, 30);
  if (phone && !/^[+\d][\d\s().-]{5,}$/.test(phone)) errors.phone = 'Enter a valid phone number.';

  const notes = clean(r.notes, 500);
  if (r.consent !== true) errors.consent = 'Please agree so we can contact you about this booking.';

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { date, seating, party, experience, name, email, phone: phone || undefined, notes: notes || undefined, consent: true },
  };
}

export function validateEmail(raw: unknown): string | null {
  const email = clean(raw, 320).toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}
