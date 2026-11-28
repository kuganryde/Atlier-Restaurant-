import { SEATINGS, addDays, isOpenDay, type ReservationRecord, type Seating } from '../src/shared/booking.ts';
import * as store from './store.ts';
import { capFor } from './admin.ts';

// Numbers for the dashboard's Reports tab and for the reporting agent. One function, so what the
// owner sees on screen and what the weekly email says can never disagree.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dow = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Optional: average spend per guest in MYR. Revenue lines appear only when this is set, and are estimates. */
export const spendPerGuest = (): number | null => {
  const n = Number(process.env.AVG_SPEND_PER_GUEST_MYR);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export interface Stats {
  range: { from: string; to: string; days: number };
  bookings: { total: number; active: number; cancelled: number; bySource: Record<string, number> };
  covers: { booked: number; arrived: number; noShow: number; unmarked: number; cancelled: number };
  cancellations: { guest: number; system: number; staff: number };
  noShowRate: number | null; // of covers with a marked outcome
  fillRate: number | null; // covers booked / seats on sale on open days
  seatsOnSale: number;
  waitlist: { joined: number; offered: number; accepted: number; refilledCovers: number };
  autoReleased: { bookings: number; covers: number };
  leadTimeDays: number | null;
  byWeekday: { day: string; covers: number; seats: number }[];
  bySeating: { seating: Seating; covers: number; seats: number }[];
  byExperience: { experience: string; bookings: number; covers: number }[];
  daily: { date: string; covers: number; seats: number }[];
  revenue: null | { perGuestMyr: number; bookedMyr: number; arrivedMyr: number; lostToNoShowMyr: number; refilledMyr: number };
}

export function computeStats(from: string, to: string, today: string): Stats {
  const rows = store.reservationsBetween(from, to);
  const wl = store.waitlistBetween(from, to);
  const active = rows.filter((r) => r.status !== 'cancelled');
  const cancelled = rows.filter((r) => r.status === 'cancelled');
  const sum = (rs: ReservationRecord[]) => rs.reduce((n, r) => n + r.party, 0);
  const arrived = sum(active.filter((r) => r.attendance === 'arrived'));
  const noShow = sum(active.filter((r) => r.attendance === 'noshow'));
  const past = active.filter((r) => r.date < today);
  const unmarked = sum(past.filter((r) => !r.attendance));

  // Seats on sale across every open night in range, honouring admin closures and held-back seats.
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const daily = days.filter(isOpenDay).map((date) => ({ date, covers: sum(active.filter((r) => r.date === date)), seats: SEATINGS.reduce((n, s) => n + capFor(date, s), 0) }));
  const seatsOnSale = daily.reduce((n, d) => n + d.seats, 0);
  const booked = sum(active);

  const byWeekday = WEEKDAYS.map((day, i) => {
    const ds = daily.filter((d) => dow(d.date) === i);
    return { day, covers: ds.reduce((n, d) => n + d.covers, 0), seats: ds.reduce((n, d) => n + d.seats, 0) };
  }).filter((d) => d.seats > 0);
  const bySeating = SEATINGS.map((seating) => ({
    seating,
    covers: sum(active.filter((r) => r.seating === seating)),
    seats: daily.reduce((n, d) => n + capFor(d.date, seating), 0),
  }));
  const exp = new Map<string, { bookings: number; covers: number }>();
  for (const r of active) {
    const e = exp.get(r.experience) ?? { bookings: 0, covers: 0 };
    e.bookings++;
    e.covers += r.party;
    exp.set(r.experience, e);
  }
  const bySource: Record<string, number> = {};
  for (const r of rows) bySource[r.source ?? 'unknown'] = (bySource[r.source ?? 'unknown'] ?? 0) + 1;
  const lead = active.map((r) => daysBetween(r.createdAt.slice(0, 10), r.date)).filter((n) => n >= 0);
  const system = cancelled.filter((r) => r.cancelledBy === 'system');
  const accepted = wl.filter((e) => e.status === 'accepted');
  const refilledCovers = accepted.reduce((n, e) => n + e.party, 0);
  const price = spendPerGuest();

  return {
    range: { from, to, days: days.length },
    bookings: { total: rows.length, active: active.length, cancelled: cancelled.length, bySource },
    covers: { booked, arrived, noShow, unmarked, cancelled: sum(cancelled) },
    cancellations: { guest: cancelled.filter((r) => r.cancelledBy === 'guest').length, system: system.length, staff: cancelled.filter((r) => r.cancelledBy === 'staff').length },
    noShowRate: arrived + noShow ? noShow / (arrived + noShow) : null,
    fillRate: seatsOnSale ? booked / seatsOnSale : null,
    seatsOnSale,
    waitlist: { joined: wl.length, offered: wl.filter((e) => e.status === 'offered' || e.status === 'accepted' || e.status === 'expired' || e.status === 'declined').length, accepted: accepted.length, refilledCovers },
    autoReleased: { bookings: system.length, covers: sum(system) },
    leadTimeDays: lead.length ? lead.reduce((a, b) => a + b, 0) / lead.length : null,
    byWeekday,
    bySeating,
    byExperience: [...exp.entries()].map(([experience, v]) => ({ experience, ...v })).sort((a, b) => b.covers - a.covers),
    daily,
    revenue: price ? { perGuestMyr: price, bookedMyr: booked * price, arrivedMyr: arrived * price, lostToNoShowMyr: noShow * price, refilledMyr: refilledCovers * price } : null,
  };
}

/** Previous period of the same length ending the day before `from`, for week-on-week style comparisons. */
export function previousRange(from: string, to: string) {
  const len = daysBetween(from, to) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}
