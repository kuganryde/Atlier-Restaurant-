import {
  MAX_ADVANCE_DAYS,
  SEATINGS,
  addDays,
  isOpenDay,
  todayLocal,
  validateReservation,
  type FieldErrors,
  type ReservationRecord,
  type Seating,
} from '../src/shared/booking.ts';
import * as store from './store.ts';
import { reservationMails, send } from './mail.ts';
import { emitN8nEvent } from './n8n.ts';

export type CreateOutcome =
  | { ok: true; record: ReservationRecord }
  | { ok: false; status: number; code: 'invalid' | 'full' | 'duplicate' | 'email_limit' | 'past' | 'busy' | 'error'; message: string; fields?: FieldErrors };

/**
 * The single path every booking takes (website form and AI concierge alike), so the same
 * validation, capacity, per-guest limits and confirmation emails apply no matter how it arrives.
 */
export async function createReservation(raw: unknown, source: 'form' | 'ai' | 'staff'): Promise<CreateOutcome> {
  const v = validateReservation(raw);
  if (!v.ok) return { ok: false, status: 422, code: 'invalid', message: 'Please check the highlighted fields.', fields: v.errors };
  try {
    const r = await store.book(v.value, source);
    if (r.ok) {
      // Confirmation goes through the rate-limited mail queue; never awaited, never fails the booking.
      for (const m of reservationMails(r.record)) void send(m);
      emitN8nEvent('reservation.created', {
        id: r.record.id,
        date: r.record.date,
        seating: r.record.seating,
        party: r.record.party,
        experience: r.record.experience,
        source,
        hasDietaryNotes: !!r.record.notes,
      });
      // Log metadata only: no names, emails or notes in application logs.
      console.log(`[reservation] ${r.record.id} ${r.record.date} ${r.record.seating} x${r.record.party} via ${source}`);
      return { ok: true, record: r.record };
    }
    switch (r.reason) {
      case 'full':
        return {
          ok: false,
          status: 409,
          code: 'full',
          message: r.seatsLeft > 0 ? `Only ${r.seatsLeft} seat${r.seatsLeft === 1 ? '' : 's'} left at that seating.` : 'That seating is fully booked. Please choose another.',
        };
      case 'duplicate':
        // Deliberately no reference here: anyone can type someone else's email.
        return { ok: false, status: 409, code: 'duplicate', message: 'A reservation already exists for this email at that seating. Check your confirmation email, or contact us to change it.' };
      case 'email_limit':
        return { ok: false, status: 429, code: 'email_limit', message: 'This email has reached the daily booking limit. Please contact us for larger plans.' };
      case 'past':
        return { ok: false, status: 409, code: 'past', message: 'That seating has already started. Please choose a later one.' };
      case 'busy':
        return { ok: false, status: 503, code: 'busy', message: 'We are very busy right now. Please try again in a few seconds.' };
    }
  } catch (err) {
    console.error('reservation failed', err instanceof Error ? err.message : err);
    return { ok: false, status: 500, code: 'error', message: 'We could not save your reservation. Please email reservations@atelierochre.com.' };
  }
}

export interface Slot {
  date: string;
  seating: Seating;
  seatsLeft: number;
}

/** Nearest open slots that fit the party, ordered by distance from the wanted date. */
export function alternatives(wantedDate: string | undefined, party: number, seating?: Seating, limit = 5): Slot[] {
  const today = todayLocal();
  const last = addDays(today, MAX_ADVANCE_DAYS);
  const pivot = wantedDate && wantedDate >= today && wantedDate <= last ? wantedDate : today;
  const days: string[] = [];
  for (let i = 0; i <= MAX_ADVANCE_DAYS; i++) {
    const d = addDays(today, i);
    if (isOpenDay(d)) days.push(d);
  }
  const dist = (d: string) => Math.abs(Date.parse(d) - Date.parse(pivot));
  const out: Slot[] = [];
  for (const date of days.sort((a, b) => dist(a) - dist(b))) {
    for (const s of store.availability(date)) {
      if (s.seatsLeft >= party && (!seating || s.seating === seating)) out.push({ date, seating: s.seating, seatsLeft: s.seatsLeft });
    }
    if (out.length >= limit) break;
  }
  return out.slice(0, limit);
}

export const seatingList = SEATINGS;
