import { SEATINGS, validateReservation, type FieldErrors, type ReservationRecord, type Seating, type WaitlistEntry } from '../src/shared/booking.ts';
import * as store from './store.ts';
import { cancelledMails, changedMails, dayOfMail, nudge30Mail, reminder48Mail, releasedMails, reservationMails, send, staffNote, waitlistJoinedMails, waitlistOfferExpiredMail, waitlistOfferMail, reconfirmDeadline } from './mail.ts';
import { slotStartMs } from '../src/shared/booking.ts';
import { maybeSendBrief } from './brief.ts';
import * as admin from './admin.ts';
import { emit } from './events.ts';
import { flagsFor } from './flags.ts';

// Self-service changes and the waitlist. Every state change goes through here so the right emails
// always follow (cancel -> seats freed -> next waitlisted guest offered -> emails), whichever door
// it came through: the manage page, the reminder scheduler, or the concierge.

const mail = (ms: { to: unknown }[] | { to: unknown }) => {
  for (const m of Array.isArray(ms) ? ms : [ms]) void send(m as Parameters<typeof send>[0]);
};

/** Offers made after seats were freed: tell each guest, and tell staff. */
export function announceOffers(offers: WaitlistEntry[]) {
  for (const e of offers) {
    mail(waitlistOfferMail(e));
    emit('waitlist.offered', { id: e.id, date: e.date, seating: e.offerSeating, party: e.party, expiresAt: e.offerExpiresAt });
    mail(staffNote(`Waitlist offer ${e.id}`, [`${e.name} <${e.email}> offered ${e.date} ${e.offerSeating} x${e.party} until ${e.offerExpiresAt}`], `wl-offer-staff-${e.id}-${e.offerExpiresAt}`));
  }
}

/**
 * Admin changes how many seats are on sale for a seating (0 closes it, null restores the counter).
 * If that frees seats, the waitlist is offered them straight away, exactly as after a cancellation.
 */
export async function setCapacity(date: string, seating: Seating, cap: number | null, note?: string) {
  admin.setCap(date, seating, cap, note);
  const offers = await store.recheckWaitlist(date);
  announceOffers(offers);
  console.log(`[capacity] ${date} ${seating} -> ${cap ?? 'default'}${offers.length ? `, ${offers.length} waitlist offer(s)` : ''}`);
  return { offers: offers.length };
}

export const canChange = (r: Pick<ReservationRecord, 'date' | 'seating'>, now = Date.now()) => slotStartMs(r.date, r.seating) > now;

export async function cancelBooking(id: string, by: 'guest' | 'system' | 'staff', now = Date.now()) {
  const r = await store.cancel(id, by, now);
  if (r.ok) {
    mail(cancelledMails(r.record, by));
    emit('reservation.cancelled', { id: r.record.id, by, date: r.record.date, seating: r.record.seating, party: r.record.party });
    announceOffers(r.offers);
    console.log(`[cancel] ${r.record.id} by ${by}`);
  }
  return r;
}

export async function reconfirmBooking(id: string) {
  const r = await store.reconfirm(id);
  if (r.ok) {
    emit('reservation.reconfirmed', { id: r.record.id, date: r.record.date, seating: r.record.seating });
    console.log(`[reconfirm] ${r.record.id}`);
  }
  return r;
}

export async function changeBooking(id: string, to: { date: string; seating: Seating; party: number }) {
  const r = await store.modify(id, to);
  if (r.ok) {
    mail(changedMails({ ...r.record, ...to }, r.before));
    emit('reservation.changed', { id, date: to.date, seating: to.seating, party: to.party, from: r.before, flags: flagsFor(r.record) });
    announceOffers(r.offers);
    console.log(`[change] ${id}`);
  }
  return r;
}

export type JoinOutcome = { ok: true; id: string; position: number } | { ok: false; status: number; message: string; fields?: FieldErrors };

/** Join the waitlist for a night that is full. Same validation as booking, seating may be "any". */
export async function joinWaitlist(raw: unknown): Promise<JoinOutcome> {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const any = o.seating === 'any';
  const v = validateReservation({ ...o, seating: any ? SEATINGS[0] : o.seating });
  if (!v.ok) return { ok: false, status: 422, message: 'Please check the highlighted fields.', fields: v.errors };
  const { date, party, experience, name, email, phone, notes } = v.value;
  const r = await store.joinWaitlist({ date, seating: any ? 'any' : v.value.seating, party, experience, name, email, phone, notes });
  if (r.ok) {
    mail(waitlistJoinedMails(r.entry, r.position));
    emit('waitlist.joined', { id: r.entry.id, date, party, position: r.position });
    console.log(`[waitlist] ${r.entry.id} ${date} x${party}`);
    return { ok: true, id: r.entry.id, position: r.position };
  }
  const msg = {
    available: 'Seats are available for that evening, so you can book directly.',
    duplicate: 'You are already on the waitlist for that evening.',
    limit: 'You are on the maximum number of waitlists. Please wait for one to resolve.',
    past: 'That seating has already started.',
  }[r.reason];
  return { ok: false, status: 409, message: msg };
}

export async function acceptOffer(id: string) {
  const r = await store.acceptOffer(id);
  if (r.ok) {
    mail(reservationMails(r.record));
    emit('waitlist.accepted', { id, reservationId: r.record.id, date: r.record.date, seating: r.record.seating, party: r.record.party });
    console.log(`[waitlist] ${id} accepted -> ${r.record.id}`);
  }
  return r;
}

export async function declineOffer(id: string) {
  const r = await store.leaveWaitlist(id, 'declined');
  if (r.ok) announceOffers(r.offers);
  return r;
}

export async function leaveWaitlist(id: string) {
  const r = await store.leaveWaitlist(id, 'left');
  if (r.ok) announceOffers(r.offers);
  return r;
}

// ---------------- scheduler work ----------------

const HOUR = 3600_000;
const autoRelease = () => process.env.AUTO_RELEASE_UNCONFIRMED !== 'false';

export interface TickSummary {
  reminded48: number;
  nudged: number;
  released: number;
  dayOf: number;
  expiredOffers: number;
  newOffers: number;
}

/**
 * One pass of the automation. Safe to run repeatedly and after a restart: what was already sent is
 * recorded as events, so nothing is sent twice. `now` is injectable so tests can move the clock.
 */
export async function tick(now = Date.now()): Promise<TickSummary> {
  const s: TickSummary = { reminded48: 0, nudged: 0, released: 0, dayOf: 0, expiredOffers: 0, newOffers: 0 };

  for (const r of store.upcomingActive(now)) {
    const start = slotStartMs(r.date, r.seating);
    const rem = r.reminders ?? {};
    // A booking made inside the 48h window needs no reconfirmation: they just confirmed by booking.
    const needsReconfirm = !r.reconfirmedAt && start - Date.parse(r.createdAt) > 48 * HOUR;

    if (needsReconfirm) {
      const deadline = reconfirmDeadline(r);
      if (now >= deadline) {
        if (autoRelease() && !rem.released) {
          await store.markReminder(r.id, 'released');
          const c = await store.cancel(r.id, 'system', now);
          if (c.ok) {
            mail(releasedMails(r));
            mail(staffNote(`Released ${r.id}`, [`${r.name} did not reconfirm: ${r.date} ${r.seating} x${r.party}. Seats are back on sale.`], `released-staff-${r.id}`));
            announceOffers(c.offers);
            s.released++;
          }
          continue;
        }
      } else if (now >= start - 30 * HOUR && !rem.r30) {
        // Final nudge. If the first reminder was somehow missed (downtime), this one stands in for it.
        await store.markReminder(r.id, 'r30');
        if (!rem.r48) await store.markReminder(r.id, 'r48');
        mail(rem.r48 ? nudge30Mail(r) : reminder48Mail(r));
        rem.r48 ? s.nudged++ : s.reminded48++;
      } else if (now >= start - 48 * HOUR && !rem.r48) {
        await store.markReminder(r.id, 'r48');
        mail(reminder48Mail(r));
        s.reminded48++;
      }
    }

    if (now >= start - 4 * HOUR && !rem.r4) {
      await store.markReminder(r.id, 'r4');
      mail(dayOfMail(r));
      s.dayOf++;
    }
  }

  const sw = await store.sweepWaitlist(now);
  for (const e of sw.expired) mail(waitlistOfferExpiredMail(e));
  announceOffers(sw.offers);
  s.expiredOffers = sw.expired.length;
  s.newOffers = sw.offers.length;
  return s;
}

let timer: NodeJS.Timeout | undefined;
export function startScheduler(everyMs = 30_000) {
  if (timer) return;
  const fail = (err: unknown) => console.error('[scheduler]', err instanceof Error ? err.message : err);
  timer = setInterval(() => {
    void tick().catch(fail);
    void maybeSendBrief().catch(fail);
  }, everyMs);
  timer.unref();
  console.log('[scheduler] reminders and waitlist sweep running');
}
