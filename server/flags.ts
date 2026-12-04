import type { ReservationRecord } from '../src/shared/booking.ts';
import { getVip } from './admin.ts';

/** Notes that mention an allergy or dietary need. Used for dashboard badges, briefs and agent alerts. */
export const DIET = /allerg|gluten|nut|shellfish|dairy|lactose|vegan|vegetarian|halal|pork|pregnan|celiac|coeliac|intoleran|jain|kosher/i;

export const LARGE_PARTY = 6;

/** Short, PII-free labels the agents act on: 'dietary', 'large', 'vip'. */
export function flagsFor(r: Pick<ReservationRecord, 'notes' | 'party' | 'email'>): string[] {
  const f: string[] = [];
  if (r.notes && DIET.test(r.notes)) f.push('dietary');
  if (r.party >= LARGE_PARTY) f.push('large');
  if (getVip(r.email)) f.push('vip');
  return f;
}
