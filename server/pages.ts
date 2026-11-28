import type { Express, Request, RequestHandler, Response } from 'express';
import { MAX_ADVANCE_DAYS, PARTY_SIZES, SEATINGS, SEATS_PER_SEATING, addDays, formatDate, isOpenDay, todayLocal, type ReservationRecord, type Seating } from '../src/shared/booking.ts';
import { VENUE } from '../src/shared/venue.ts';
import * as store from './store.ts';
import { alternatives } from './bookingService.ts';
import { acceptOffer, canChange, cancelBooking, changeBooking, declineOffer, reconfirmBooking } from './bookingActions.ts';
import { esc } from './emailTemplate.ts';
import { siteUrl } from './env.ts';
import { manageUrl, offerUrl, verifyLink } from './links.ts';
import { reservationIcs } from './ics.ts';

// Small server-rendered pages for email links. No JavaScript is needed (the site's CSP allows none
// inline), a GET never changes anything (mail scanners prefetch links), and every action is a POST
// carrying the signed token, which an attacker cannot know, so it is also CSRF-safe.

const css = `body{margin:0;background:#11100e;color:#f3efe6;font-family:Georgia,serif;padding:24px;display:grid;place-items:center;min-height:100vh}
main{width:100%;max-width:560px}h1{font-weight:400;font-size:30px;margin:8px 0 18px}p,li,label,td,th,select,input,summary{font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#d8d1c5}
.brand{font-size:22px;letter-spacing:.14em;text-transform:uppercase}.brand b{color:#d9954a;font-weight:400}
table{width:100%;border:1px solid #5a4a33;background:#171513;border-collapse:collapse;margin:0 0 22px}td,th{padding:12px 16px;text-align:left;border-top:1px solid #2a2520}tr:first-child td,tr:first-child th{border-top:0}th{color:#a39b8e;font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:400;white-space:nowrap}td{color:#f3efe6;text-align:right;font-family:Georgia,serif;font-size:17px}
form{margin:0 0 18px}fieldset{border:1px solid #3a332b;padding:14px 16px;margin:0 0 14px}legend{color:#a39b8e;font-size:12px;letter-spacing:.14em;text-transform:uppercase}
select{width:100%;min-height:44px;background:#0f0e0c;color:#f3efe6;border:1px solid #3a332b;padding:0 10px;margin:6px 0 10px}label.r{display:block;padding:6px 0}
button{min-height:48px;padding:0 30px;border:0;border-radius:999px;background:linear-gradient(135deg,#e8963f,#c9692a);color:#1a1109;font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:600;cursor:pointer}
button.ghost{background:transparent;border:1px solid #6b5638;color:#e3c9a0}button.danger{background:transparent;border:1px solid #8a4a3a;color:#f0a58a}
a{color:#e3c9a0}.note{color:#a39b8e;font-size:13px}.ok{color:#e3c9a0}details{margin-top:8px}summary{cursor:pointer;color:#f0a58a}`;

const shell = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · ${esc(VENUE.name)}</title><style>${css}</style></head><body><main><div class="brand">Atelier <b>Ochre</b></div><h1>${esc(title)}</h1>${body}<p class="note"><a href="${esc(siteUrl())}/">Back to the website</a></p></main></body></html>`;

const send = (res: Response, status: number, title: string, body: string) => res.status(status).type('html').send(shell(title, body));
const invalid = (res: Response) => send(res, 400, 'This link is not valid', `<p>The link is incomplete or has expired. Please email <a href="mailto:${esc(VENUE.email)}">${esc(VENUE.email)}</a> and we will help.</p>`);
const partyText = (n: number) => (n === 14 ? 'Private counter (14)' : `${n} guest${n === 1 ? '' : 's'}`);
const hidden = (id: string, t: string) => `<input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="t" value="${esc(t)}">`;
const rows = (r: [string, string][]) => `<table>${r.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
const detail = (r: ReservationRecord): [string, string][] => [['Reference', r.id], ['Date', formatDate(r.date)], ['Seating', `${r.seating} ${VENUE.timeZoneLabel}`], ['Guests', partyText(r.party)], ['Experience', r.experience]];

function changeForm(r: ReservationRecord, t: string): string {
  const today = todayLocal();
  const options: string[] = [];
  for (let i = 0; i <= MAX_ADVANCE_DAYS; i++) {
    const d = addDays(today, i);
    if (!isOpenDay(d)) continue;
    const av = store.availability(d);
    options.push(`<option value="${d}"${d === r.date ? ' selected' : ''}>${esc(formatDate(d))} · ${av.map((a) => `${a.seating}: ${a.seatsLeft} left`).join(', ')}</option>`);
  }
  return `<form method="post" action="/booking/change">${hidden(r.id, t)}<fieldset><legend>Change your booking</legend>
<label for="d">Date</label><select id="d" name="date">${options.join('')}</select>
${SEATINGS.map((s) => `<label class="r"><input type="radio" name="seating" value="${s}"${s === r.seating ? ' checked' : ''}> ${s} ${VENUE.timeZoneLabel}</label>`).join('')}
<label for="p">Guests</label><select id="p" name="party">${PARTY_SIZES.map((n) => `<option value="${n}"${n === r.party ? ' selected' : ''}>${esc(partyText(n))}</option>`).join('')}</select>
<button class="ghost" type="submit">Save changes</button></fieldset></form>`;
}

function managePage(res: Response, r: ReservationRecord, t: string, notice = '') {
  const note = notice ? `<p class="ok">${esc(notice)}</p>` : '';
  if (r.status === 'cancelled') return send(res, 200, 'Reservation cancelled', `${note}${rows(detail(r))}<p>This reservation has been cancelled. We would be glad to host you another evening.</p><p><a href="${esc(siteUrl())}/#reserve">Book another evening</a></p>`);
  if (!canChange(r)) return send(res, 200, 'Your reservation', `${note}${rows(detail(r))}<p>Service for this seating has begun, so it can no longer be changed online. Please call or email us.</p>`);
  const confirm = r.reconfirmedAt
    ? `<p class="ok">Thank you, you are reconfirmed.</p>`
    : `<form method="post" action="/booking/reconfirm">${hidden(r.id, t)}<p>Will you be joining us?</p><button type="submit">Yes, I will be there</button></form>`;
  return send(res, 200, 'Your reservation', `${note}${rows(detail(r))}${confirm}${changeForm(r, t)}
<details><summary>Cancel this reservation</summary><form method="post" action="/booking/cancel">${hidden(r.id, t)}<p>Your seats will be released to guests on our waitlist.</p><button class="danger" type="submit">Yes, cancel my reservation</button></form></details>`);
}

export function registerPages(app: Express, limit: RequestHandler) {
  const lookup = (req: Request, res: Response, src: 'query' | 'body'): { id: string; t: string; r: ReservationRecord } | null => {
    const q = (src === 'query' ? req.query : req.body) as Record<string, unknown>;
    const id = String(q?.id ?? '');
    const t = String(q?.t ?? '');
    const r = verifyLink('manage', id, t) ? store.getReservation(id) : undefined;
    if (!r) {
      invalid(res);
      return null;
    }
    return { id, t, r };
  };

  // Add to calendar: the file a guest downloads from the confirmation screen or the email.
  app.get('/booking/calendar.ics', limit, (req, res) => {
    const id = String(req.query.id ?? '');
    const r = verifyLink('manage', id, String(req.query.t ?? '')) ? store.getReservation(id) : undefined;
    if (!r || r.status === 'cancelled') return res.status(404).type('text').send('Not found');
    res.type('text/calendar; charset=utf-8').setHeader('Content-Disposition', `attachment; filename="atelier-ochre-${r.id}.ics"`);
    res.send(reservationIcs(r, manageUrl(r.id)));
  });

  app.get('/booking', limit, (req, res) => {
    const x = lookup(req, res, 'query');
    if (x) managePage(res, x.r, x.t);
  });

  app.post('/booking/reconfirm', limit, async (req, res) => {
    const x = lookup(req, res, 'body');
    if (!x) return;
    if (!canChange(x.r)) return managePage(res, x.r, x.t);
    const out = await reconfirmBooking(x.id);
    managePage(res, store.getReservation(x.id)!, x.t, out.ok ? 'Thank you. You are reconfirmed and your seat is secure.' : 'That reservation is no longer active.');
  });

  app.post('/booking/cancel', limit, async (req, res) => {
    const x = lookup(req, res, 'body');
    if (!x) return;
    if (!canChange(x.r)) return managePage(res, x.r, x.t);
    await cancelBooking(x.id, 'guest');
    managePage(res, store.getReservation(x.id)!, x.t, 'Your reservation has been cancelled. A confirmation email is on its way.');
  });

  app.post('/booking/change', limit, async (req, res) => {
    const x = lookup(req, res, 'body');
    if (!x) return;
    if (!canChange(x.r)) return managePage(res, x.r, x.t);
    const date = String(req.body?.date ?? '');
    const seating = String(req.body?.seating ?? '') as Seating;
    const party = Number(req.body?.party);
    const out = await changeBooking(x.id, { date, seating, party });
    if (out.ok) return managePage(res, store.getReservation(x.id)!, x.t, 'Your reservation has been updated. A confirmation email is on its way.');
    const reason = { unknown: 'That reservation could not be found.', cancelled: 'That reservation is cancelled.', invalid: 'Please choose an open evening within the booking window.', past: 'That seating has already started.', duplicate: 'You already have a reservation at that seating.', full: out.seatsLeft ? `Only ${out.seatsLeft} seat${out.seatsLeft === 1 ? '' : 's'} left at that seating.` : 'That seating is fully booked.' }[out.reason];
    const alts = alternatives(date, Number.isInteger(party) && party > 0 ? party : x.r.party, undefined, 4).map((s) => `<li>${esc(formatDate(s.date))} at ${esc(s.seating)} (${s.seatsLeft} left)</li>`).join('');
    send(res, 409, 'We could not make that change', `<p>${esc(reason)}</p>${alts ? `<p>Nearest options:</p><ul>${alts}</ul>` : ''}<p><a href="${esc(manageUrl(x.id))}">Back to your reservation</a></p>`);
  });

  // ---- waitlist offers ----
  const offerLookup = (req: Request, res: Response, src: 'query' | 'body') => {
    const q = (src === 'query' ? req.query : req.body) as Record<string, unknown>;
    const id = String(q?.id ?? '');
    const t = String(q?.t ?? '');
    const e = verifyLink('offer', id, t) ? store.getWaitlistEntry(id) : undefined;
    if (!e) {
      invalid(res);
      return null;
    }
    return { id, t, e };
  };
  const live = (e: NonNullable<ReturnType<typeof store.getWaitlistEntry>>) => e.status === 'offered' && Date.parse(e.offerExpiresAt!) > Date.now();

  app.get('/waitlist/offer', limit, (req, res) => {
    const x = offerLookup(req, res, 'query');
    if (!x) return;
    const { e } = x;
    if (e.status === 'accepted') return send(res, 200, 'Seat confirmed', `<p class="ok">You have already claimed this seat. Thank you.</p>${e.reservationId ? `<p><a href="${esc(manageUrl(e.reservationId))}">Manage your reservation</a></p>` : ''}`);
    if (!live(e)) return send(res, 200, 'This offer has ended', `<p>The hold on these seats has ended and they were offered to the next guest. You are welcome to choose another evening.</p><p><a href="${esc(siteUrl())}/#reserve">Book another evening</a></p>`);
    const until = new Intl.DateTimeFormat('en-GB', { timeZone: VENUE.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(e.offerExpiresAt!));
    send(res, 200, 'Your table is ready to claim', `${rows([['Evening', `${formatDate(e.date)} at ${e.offerSeating} ${VENUE.timeZoneLabel}`], ['Guests', partyText(e.party)], ['Held until', `${until} ${VENUE.timeZoneLabel}`]])}
<form method="post" action="/waitlist/accept">${hidden(e.id, x.t)}<button type="submit">Claim these seats</button></form>
<form method="post" action="/waitlist/decline">${hidden(e.id, x.t)}<button class="ghost" type="submit">No thank you</button></form>`);
  });

  app.post('/waitlist/accept', limit, async (req, res) => {
    const x = offerLookup(req, res, 'body');
    if (!x) return;
    const out = await acceptOffer(x.id);
    if (out.ok) return send(res, 200, 'Your seat is confirmed', `${rows(detail(out.record))}<p class="ok">A confirmation email is on its way, with a link to change or cancel.</p><p><a href="${esc(manageUrl(out.record.id))}">Manage your reservation</a></p>`);
    const msg = { unknown: 'We could not find that offer.', expired: 'Sorry, the hold on these seats has ended and they were offered to the next guest.', full: 'Sorry, those seats are no longer available.', duplicate: 'You already have a reservation at that seating.', not_offered: 'This offer is no longer open.' }[out.reason];
    send(res, 409, 'We could not claim those seats', `<p>${esc(msg)}</p>`);
  });

  app.post('/waitlist/decline', limit, async (req, res) => {
    const x = offerLookup(req, res, 'body');
    if (!x) return;
    await declineOffer(x.id);
    send(res, 200, 'No problem', `<p>Thank you for letting us know. We have passed the seats to the next guest.</p>`);
  });
}

export { offerUrl, SEATS_PER_SEATING };
