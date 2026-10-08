import { SEATINGS, SEATS_PER_SEATING, formatDate, isOpenDay, todayLocal } from '../src/shared/booking.ts';
import { VENUE } from '../src/shared/venue.ts';
import * as store from './store.ts';
import { appUrl } from './env.ts';
import { detailCard, esc, layout, p } from './emailTemplate.ts';
import { send, teamTo, type Mail } from './mail.ts';

// Daily service brief: one email to the team each morning with the night's covers, dietary notes,
// unconfirmed guests and waitlist, so the kitchen and floor start from the same page.

const DIET = /allerg|gluten|nut|shellfish|dairy|lactose|vegan|vegetarian|halal|pork|pregnan|celiac|coeliac|intoleran|jain|kosher/i;

export function briefMail(date: string): Mail | null {
  const active = store.reservationsOn(date).filter((r) => r.status !== 'cancelled');
  if (!active.length) return null;
  const wait = store.waitlistOn(date);
  const link = `${appUrl()}/staff?date=${date}`;
  const covers = active.reduce((n, r) => n + r.party, 0);
  const unconfirmed = active.filter((r) => !r.reconfirmedAt);
  const subject = `Service brief · ${formatDate(date)} · ${covers} covers`;

  const textLines: string[] = [`${VENUE.name} service brief for ${formatDate(date)}`, `${covers} covers · ${unconfirmed.length} unconfirmed · ${wait.length} on waitlist`, ''];
  let body = p(`${covers} covers across ${active.length} bookings. ${unconfirmed.length} not yet reconfirmed, ${wait.length} on the waitlist.`);
  for (const s of SEATINGS) {
    const rows = active.filter((r) => r.seating === s);
    const taken = rows.reduce((n, r) => n + r.party, 0);
    textLines.push(`${s} ${VENUE.timeZoneLabel}: ${taken}/${SEATS_PER_SEATING} seats`);
    const items: [string, string][] = rows.map((r) => {
      const flags = [r.notes && DIET.test(r.notes) ? 'DIETARY' : '', r.reconfirmedAt ? '' : 'unconfirmed'].filter(Boolean).join(', ');
      const line = `${r.name} · ${r.party} · ${r.experience}${r.notes ? ` · ${r.notes}` : ''}${r.staffNote ? ` · [staff] ${r.staffNote}` : ''}${flags ? ` (${flags})` : ''}`;
      textLines.push(`  - ${line}`);
      return [`${r.name}${flags ? ` (${flags})` : ''}`, `${r.party} · ${r.experience}${r.notes ? ` · ${r.notes}` : ''}${r.staffNote ? ` · ${r.staffNote}` : ''}`];
    });
    body += p(`<strong>${esc(s)} ${esc(VENUE.timeZoneLabel)}</strong> · ${taken} of ${SEATS_PER_SEATING} seats`, 'margin-bottom:8px');
    body += rows.length ? detailCard(items) : p('No bookings.');
    textLines.push('');
  }
  if (wait.length) {
    textLines.push(`Waitlist: ${wait.map((e) => `${e.name} x${e.party}`).join(', ')}`);
    body += p(`<strong>Waitlist:</strong> ${esc(wait.map((e) => `${e.name} ×${e.party}`).join(', '))}`);
  }
  textLines.push('', `Open the dashboard: ${link}`);
  body += p(`<a href="${esc(link)}">Open the service dashboard</a>`);
  return {
    to: teamTo(),
    idempotencyKey: `brief-${date}`,
    subject,
    text: textLines.join('\n'),
    html: layout({ title: subject, preheader: `${covers} covers · ${unconfirmed.length} unconfirmed`, eyebrow: 'Service brief', heading: formatDate(date), body }),
  };
}

const localHour = (now: number) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: VENUE.timeZone, hour: '2-digit', hour12: false }).format(new Date(now))) % 24;

let lastSent = '';
/** Called by the scheduler. Sends once per service day, from STAFF_BRIEF_HOUR (default 10:00 venue time). */
export async function maybeSendBrief(now = Date.now()): Promise<boolean> {
  const date = todayLocal(new Date(now));
  if (lastSent === date || !isOpenDay(date)) return false;
  if (localHour(now) < Number(process.env.STAFF_BRIEF_HOUR ?? 10)) return false;
  lastSent = date; // set first: a slow send must not be re-triggered by the next tick
  const m = briefMail(date);
  if (!m) return false;
  await send(m);
  console.log(`[brief] sent for ${date}`);
  return true;
}
export const resetBriefForTests = () => {
  lastSent = '';
};
