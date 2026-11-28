import crypto from 'crypto';
import { appUrl } from './env.ts';

// Signed links for self-service pages (manage booking, waitlist offers). A link proves the holder
// received the email, so it is the only credential and must be unguessable and per-purpose.
// Set UNSUBSCRIBE_SECRET (shared by every signed link) in production; without it links only
// survive until the process restarts.
let secret = process.env.UNSUBSCRIBE_SECRET || process.env.AI_CONFIRM_SECRET;
if (!secret) secret = crypto.randomBytes(32).toString('hex');

export type LinkKind = 'manage' | 'offer';

const mac = (kind: LinkKind, id: string) => crypto.createHmac('sha256', secret!).update(`link:${kind}:${id}`).digest('hex').slice(0, 32);

export function verifyLink(kind: LinkKind, id: unknown, token: unknown): id is string {
  if (typeof id !== 'string' || typeof token !== 'string' || token.length !== 32 || id.length > 40) return false;
  const a = Buffer.from(mac(kind, id));
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const url = (path: string, kind: LinkKind, id: string) => `${appUrl()}${path}?id=${encodeURIComponent(id)}&t=${mac(kind, id)}`;
export const manageUrl = (reservationId: string) => url('/booking', 'manage', reservationId);
export const offerUrl = (waitlistId: string) => url('/waitlist/offer', 'offer', waitlistId);

/** Signed link that downloads the booking as a calendar file. Same credential as the manage link. */
export const calendarUrl = (reservationId: string) => url('/booking/calendar.ics', 'manage', reservationId);
