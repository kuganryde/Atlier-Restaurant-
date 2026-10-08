import { DINNER_HOURS, formatDate, slotStartMs, type ReservationRecord } from '../src/shared/booking.ts';
import { VENUE, addressLine } from '../src/shared/venue.ts';

// Minimal RFC 5545 calendar file: opens in Apple Calendar, Outlook and Google Calendar.

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Lines over 75 octets must be folded with CRLF + space. */
function fold(line: string): string {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let i = 0;
  let first = true;
  while (i < bytes.length) {
    const size = first ? 75 : 74;
    let end = Math.min(i + size, bytes.length);
    // Never split in the middle of a multi-byte character.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    out.push((first ? '' : ' ') + bytes.subarray(i, end).toString('utf8'));
    i = end;
    first = false;
  }
  return out.join('\r\n');
}

export function reservationIcs(r: ReservationRecord, manageUrl: string, now = Date.now()): string {
  const start = slotStartMs(r.date, r.seating);
  const end = start + DINNER_HOURS * 3600_000;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Atelier Ochre//Reservations//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${r.id}@atelierochre`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`Dinner at ${VENUE.name}`)}`,
    `LOCATION:${esc(`${VENUE.name}, ${addressLine()}, ${VENUE.country}`)}`,
    `DESCRIPTION:${esc(`${r.experience}. ${r.party} ${r.party === 1 ? 'guest' : 'guests'}. Reference ${r.id}. Change or cancel: ${manageUrl}`)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT3H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(`Dinner at ${VENUE.name} at ${r.seating}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** One-click "Add to Google Calendar" link for mail clients that ignore attachments. */
export function googleCalendarUrl(r: ReservationRecord): string {
  const start = slotStartMs(r.date, r.seating);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: `Dinner at ${VENUE.name}`,
    dates: `${stamp(start)}/${stamp(start + DINNER_HOURS * 3600_000)}`,
    location: `${VENUE.name}, ${addressLine()}, ${VENUE.country}`,
    details: `${r.experience}. Reference ${r.id}. ${formatDate(r.date)}.`,
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
