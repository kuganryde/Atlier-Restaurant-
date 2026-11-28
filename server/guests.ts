import { todayLocal, type ReservationRecord } from '../src/shared/booking.ts';
import * as store from './store.ts';
import { getVip } from './admin.ts';
import { DIET } from './flags.ts';

// A guest is an email address. The profile is derived from the booking history (so it can never
// drift out of date) plus the one thing staff set by hand: the VIP flag and its note.

export interface GuestProfile {
  email: string;
  name: string;
  bookings: number;
  visits: number; // marked arrived
  noShows: number;
  cancellations: number;
  firstSeen: string;
  lastVisit: string | null; // latest service date they attended
  upcoming: { id: string; date: string; seating: string; party: number }[];
  dietary: string[]; // distinct allergy and diet notes they have given us, newest first
  vip: boolean;
  vipNote?: string;
}

function build(email: string, rows: ReservationRecord[]): GuestProfile {
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const active = rows.filter((r) => r.status !== 'cancelled');
  const today = todayLocal();
  const dietary: string[] = [];
  for (const r of sorted) if (r.notes && DIET.test(r.notes) && !dietary.includes(r.notes)) dietary.push(r.notes);
  const attended = active.filter((r) => r.attendance === 'arrived').map((r) => r.date).sort();
  const vip = getVip(email);
  return {
    email,
    name: sorted[0].name,
    bookings: rows.length,
    visits: attended.length,
    noShows: active.filter((r) => r.attendance === 'noshow').length,
    cancellations: rows.filter((r) => r.status === 'cancelled').length,
    firstSeen: sorted[sorted.length - 1].createdAt.slice(0, 10),
    lastVisit: attended.length ? attended[attended.length - 1] : null,
    upcoming: active.filter((r) => r.date >= today && !r.attendance).sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ id: r.id, date: r.date, seating: r.seating, party: r.party })),
    dietary: dietary.slice(0, 5),
    vip: !!vip,
    vipNote: vip?.note,
  };
}

export function guestProfile(email: string): GuestProfile | null {
  const e = email.trim().toLowerCase();
  const rows = store.allReservations().filter((r) => r.email === e);
  return rows.length ? build(e, rows) : null;
}

export function listGuests(opts: { q?: string; vipOnly?: boolean; limit?: number } = {}): GuestProfile[] {
  const by = new Map<string, ReservationRecord[]>();
  for (const r of store.allReservations()) (by.get(r.email) ?? by.set(r.email, []).get(r.email)!).push(r);
  const q = opts.q?.trim().toLowerCase();
  let out = [...by.entries()].map(([email, rows]) => build(email, rows));
  if (q) out = out.filter((g) => g.email.includes(q) || g.name.toLowerCase().includes(q));
  if (opts.vipOnly) out = out.filter((g) => g.vip);
  return out.sort((a, b) => Number(b.vip) - Number(a.vip) || b.visits - a.visits || b.firstSeen.localeCompare(a.firstSeen)).slice(0, opts.limit ?? 200);
}
