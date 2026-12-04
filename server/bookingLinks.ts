import type { ReservationRecord } from '../src/shared/booking.ts';
import { googleCalendarUrl } from './ics.ts';
import { calendarUrl, manageUrl } from './links.ts';

/** What a guest can do with a booking they just made: manage it, or put it in a calendar. */
export const bookingLinks = (r: ReservationRecord) => ({ manage: manageUrl(r.id), calendar: calendarUrl(r.id), google: googleCalendarUrl(r) });
export type BookingLinks = ReturnType<typeof bookingLinks>;
