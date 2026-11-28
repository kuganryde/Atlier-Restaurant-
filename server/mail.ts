import type { ReservationRecord } from '../src/shared/booking.ts';
import { formatDate, slotStartMs, type WaitlistEntry } from '../src/shared/booking.ts';
import { googleCalendarUrl, reservationIcs } from './ics.ts';
import { manageUrl, offerUrl } from './links.ts';
import { VENUE, addressLine } from '../src/shared/venue.ts';
import { appUrl, siteUrl } from './env.ts';
import { button, detailCard, esc, layout, p } from './emailTemplate.ts';

export { esc };

// Resend over plain HTTPS: no SDK dependency to audit or keep patched.
// Everything is best-effort: a mail outage must never lose or fail a booking
// (the record is already stored), so failures are logged, not thrown.

const API = 'https://api.resend.com/emails';

export interface Mail {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  idempotencyKey?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: string; content_type?: string }[]; // content is base64
}

const cfg = () => ({
  key: process.env.RESEND_API_KEY,
  from: process.env.MAIL_FROM || 'Atelier Ochre <reservations@atelierochre.com>',
  team: process.env.MAIL_TO_RESERVATIONS || 'reservations@atelierochre.com',
  events: process.env.MAIL_TO_EVENTS || 'events@atelierochre.com',
});

export const mailEnabled = () => !!cfg().key;

/** Header values must not carry CR/LF (header injection). */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').slice(0, 200);

async function deliver(mail: Mail): Promise<'sent' | 'retry' | 'fail'> {
  const { key, from } = cfg();
  if (!key) return 'fail';
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: mail.to,
        subject: oneLine(mail.subject),
        html: mail.html,
        text: mail.text,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
        ...(mail.headers ? { headers: mail.headers } : {}),
        ...(mail.attachments ? { attachments: mail.attachments } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return 'sent';
    console.error(`[mail] Resend ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    // 429 (rate limited) and 5xx are worth retrying; other 4xx will never succeed.
    return res.status === 429 || res.status >= 500 ? 'retry' : 'fail';
  } catch (err) {
    console.error('[mail] send failed', err instanceof Error ? err.message : err);
    return 'retry';
  }
}

/**
 * Outbound queue. A burst of thousands of bookings must not become thousands of simultaneous
 * calls to the email provider (it rate-limits, and we would lose confirmations). Mails go through
 * one worker at MAIL_RATE_PER_SEC, retry with backoff, and the backlog is bounded.
 * Idempotency keys make a retry safe: the provider never sends the same email twice.
 */
const queue: { mail: Mail; tries: number; done: (ok: boolean) => void }[] = [];
let running = false;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const mailBacklog = () => queue.length;

async function pump() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const job = queue.shift()!;
      const result = await deliver(job.mail);
      if (result === 'retry' && job.tries < Number(process.env.MAIL_MAX_TRIES || 5)) {
        job.tries++;
        const base = Number(process.env.MAIL_RETRY_BASE_MS || 1000);
        // Back off, then re-queue at the END so one stuck mail does not block everything behind it.
        void sleep(base * 2 ** (job.tries - 1)).then(() => {
          queue.push(job);
          void pump();
        });
      } else {
        job.done(result === 'sent');
      }
      const perSec = Number(process.env.MAIL_RATE_PER_SEC || 2);
      await sleep(Math.ceil(1000 / perSec));
    }
  } finally {
    running = false;
  }
}

export function send(mail: Mail): Promise<boolean> {
  if (!cfg().key) return Promise.resolve(false);
  if (queue.length >= Number(process.env.MAIL_QUEUE_MAX || 5000)) {
    console.error('[mail] queue full, dropping mail');
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    queue.push({ mail, tries: 0, done: resolve });
    void pump();
  });
}

const partyText = (n: number) => (n === 14 ? 'Private counter (14)' : `${n} guest${n === 1 ? '' : 's'}`);
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'Guest';

export function reservationMails(r: ReservationRecord): Mail[] {
  const c = cfg();
  const when = formatDate(r.date);
  const seating = `${r.seating} ${VENUE.timeZoneLabel}`;
  const details = `${when} at ${seating}, ${partyText(r.party)}, ${r.experience}`;
  const manage = manageUrl(r.id);
  const needsReconfirm = slotStartMs(r.date, r.seating) - Date.parse(r.createdAt) > 48 * 3600_000;

  const guest: Mail = {
    to: r.email,
    replyTo: c.team,
    idempotencyKey: `res-guest-${r.id}`,
    subject: `Your reservation at Atelier Ochre (${r.id})`,
    attachments: [{ filename: 'atelier-ochre-dinner.ics', content: Buffer.from(reservationIcs(r, manage)).toString('base64'), content_type: 'text/calendar; charset=utf-8; method=PUBLISH' }],
    text: [
      `Dear ${firstName(r.name)},`,
      '',
      'Thank you. We have received your reservation request and look forward to welcoming you at the hearth.',
      '',
      `Reference: ${r.id}`,
      `Date: ${when}`,
      `Seating: ${seating}`,
      `Guests: ${partyText(r.party)}`,
      `Experience: ${r.experience}`,
      ...(r.notes ? ['', `Your note: ${r.notes}`] : []),
      '',
      `Change or cancel your booking any time before service: ${manage}`,
      `Add to your calendar: ${googleCalendarUrl(r)}`,
      ...(needsReconfirm ? ['', 'We will email you 48 hours before to ask you to reconfirm.'] : []),
      'Please arrive a few minutes before your seating. To share dietary needs, reply to this email.',
      '',
      `Atelier Ochre, ${addressLine()}, ${VENUE.country}`,
    ].join('\n'),
    html: layout({
      title: 'Reservation received',
      preheader: `Your seat at the hearth: ${when} at ${seating}. Reference ${r.id}.`,
      eyebrow: 'Reservation received',
      heading: 'Your seat at the hearth',
      banner: true,
      body:
        p(`Dear ${esc(firstName(r.name))},`) +
        p('Thank you. We have received your request and look forward to welcoming you for an evening of fire, spice and slow craft.') +
        detailCard(
          [
            ['Reference', r.id],
            ['Date', when],
            ['Seating', seating],
            ['Guests', partyText(r.party)],
            ['Experience', r.experience],
          ],
          true,
        ) +
        (r.notes ? p(`<span style="color:#a39b8e">Your note</span><br>${esc(r.notes)}`) : '') +
        button(manage, 'Change or cancel') +
        p(`<a href="${esc(googleCalendarUrl(r))}" style="color:#e3a867">Add to Google Calendar</a>. A calendar file is attached for Apple and Outlook.`, 'margin-top:14px') +
        (needsReconfirm ? p('We will email you 48 hours before the evening to ask you to reconfirm. This keeps every seat in use for guests who will dine.') : '') +
        p('Please arrive a few minutes before your seating so we can greet you properly. To tell us about dietary needs, simply reply to this email.'),
    }),
  };

  const team: Mail = {
    to: c.team,
    replyTo: r.email,
    idempotencyKey: `res-team-${r.id}`,
    subject: `New booking ${r.id}: ${r.date} ${r.seating} x${r.party}`,
    text: `${r.id}\n${details}\n${r.name} <${r.email}> ${r.phone ?? ''}\nNotes: ${r.notes ?? '-'}`,
    html: layout({
      title: `New booking ${r.id}`,
      preheader: `${r.name}, ${when} at ${seating}, ${partyText(r.party)}`,
      eyebrow: 'Staff copy',
      heading: `New booking ${r.id}`,
      body:
        detailCard([
          ['Guest', r.name],
          ['Email', r.email],
          ['Phone', r.phone ?? '-'],
          ['Date', when],
          ['Seating', seating],
          ['Party', partyText(r.party)],
          ['Experience', r.experience],
          ['Notes', r.notes ?? '-'],
        ]) + button(`mailto:${r.email}?subject=${encodeURIComponent(`Your reservation ${r.id}`)}`, 'Reply to guest'),
    }),
  };
  return [guest, team];
}

/** Double opt-in: sent when someone asks to subscribe. Nothing is subscribed until they click through. */
export function newsletterConfirmMail(email: string, confirmUrl: string): Mail {
  return {
    to: email,
    replyTo: cfg().team,
    subject: 'Please confirm your subscription to the Cellar list',
    text: `Someone asked to add this address to the Atelier Ochre Cellar list.\n\nTo confirm, open: ${confirmUrl}\n\nIf this was not you, ignore this email and nothing will happen.`,
    html: layout({
      title: 'Confirm your subscription',
      preheader: 'One tap to confirm your place on the Cellar list.',
      eyebrow: 'The Cellar List',
      heading: 'Confirm your subscription',
      body:
        p('Someone asked to add this address to the Atelier Ochre Cellar list: cellar allocations, rare pours and the seasonal menu as it changes.') +
        p('If that was you, confirm below. If not, ignore this email and nothing will happen.') +
        button(confirmUrl, 'Confirm subscription'),
    }),
  };
}

export function newsletterMail(email: string, unsubscribeUrl: string): Mail {
  return {
    to: email,
    replyTo: cfg().team,
    subject: 'Welcome to the Cellar list',
    // RFC 8058 one-click unsubscribe: mail clients show their own "Unsubscribe" button.
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    text: `Welcome to the Cellar list.\n\nThank you for subscribing to cellar allocations and seasonal releases from Atelier Ochre.\n\nUnsubscribe at any time: ${unsubscribeUrl}`,
    html: layout({
      title: 'Welcome to the Cellar list',
      preheader: 'Cellar allocations and seasonal releases, before anyone else.',
      eyebrow: 'The Cellar List',
      heading: 'Welcome to the Cellar',
      body:
        p('Thank you for joining us. You will be among the first to hear of new cellar allocations, rare pours and the seasonal menu as it changes.') +
        p('Expect letters only when there is something worth saying.') +
        button(`${siteUrl()}/#menu`, 'Explore the menu'),
      footerNote: `You are receiving this because you subscribed on our website. <a href="${esc(unsubscribeUrl)}" style="color:#e3a867">Unsubscribe</a> at any time.`,
    }),
  };
}

export function inquiryMail(i: { name: string; email: string; message: string }): Mail {
  return {
    to: cfg().events,
    replyTo: i.email,
    subject: `Private dining enquiry from ${i.name}`,
    text: `${i.name} <${i.email}>\n\n${i.message}`,
    html: layout({
      title: 'Private dining enquiry',
      preheader: `${i.name} would like to enquire about private dining.`,
      eyebrow: 'Private dining',
      heading: 'New enquiry',
      body:
        detailCard([
          ['From', i.name],
          ['Email', i.email],
        ]) +
        p(esc(i.message).replace(/\n/g, '<br>'), 'color:#f3efe6') +
        button(`mailto:${i.email}?subject=${encodeURIComponent('Your private dining enquiry')}`, 'Reply to guest'),
    }),
  };
}

// ---------------- lifecycle emails (cancel, change, reminders, waitlist) ----------------

const clock = (ms: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: VENUE.timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)) +
  ` ${VENUE.timeZoneLabel}`;
const slotText = (r: { date: string; seating: string }) => `${formatDate(r.date)} at ${r.seating} ${VENUE.timeZoneLabel}`;
export const teamTo = () => cfg().team;

/** Reconfirmation must arrive this long before service, or the seat is released. */
export const RECONFIRM_HOURS_BEFORE = 24;
export const reconfirmDeadline = (r: ReservationRecord) => slotStartMs(r.date, r.seating) - RECONFIRM_HOURS_BEFORE * 3600_000;

function simple(o: { to: string; subject: string; key: string; eyebrow: string; heading: string; preheader: string; lines: string[]; cta?: [string, string]; rows?: [string, string][]; textExtra?: string[] }): Mail {
  return {
    to: o.to,
    replyTo: teamTo(),
    idempotencyKey: o.key,
    subject: o.subject,
    text: [...o.lines, ...(o.rows ?? []).map(([k, v]) => `${k}: ${v}`), ...(o.cta ? ['', `${o.cta[1]}: ${o.cta[0]}`] : []), ...(o.textExtra ?? [])].join('\n'),
    html: layout({
      title: o.heading,
      preheader: o.preheader,
      eyebrow: o.eyebrow,
      heading: o.heading,
      body: o.lines.map((l) => p(esc(l))).join('') + (o.rows ? detailCard(o.rows) : '') + (o.cta ? button(o.cta[0], o.cta[1]) : ''),
    }),
  };
}

const rowsFor = (r: ReservationRecord): [string, string][] => [
  ['Reference', r.id],
  ['Date', formatDate(r.date)],
  ['Seating', `${r.seating} ${VENUE.timeZoneLabel}`],
  ['Guests', partyText(r.party)],
];

export function staffNote(subject: string, lines: string[], key: string): Mail {
  return { to: teamTo(), idempotencyKey: key, subject, text: lines.join('\n'), html: layout({ title: subject, preheader: lines[0] ?? subject, eyebrow: 'Staff note', heading: subject, body: lines.map((l) => p(esc(l))).join('') }) };
}

/** An agent's report to the team. The text is escaped: an agent can never inject markup into our emails. */
export function staffReportMail(subject: string, text: string, key?: string): Mail {
  const paras = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return {
    to: teamTo(),
    idempotencyKey: key,
    subject,
    text,
    html: layout({
      title: subject,
      preheader: (paras[0] ?? subject).slice(0, 120),
      eyebrow: 'Staff report',
      heading: subject,
      body: paras.map((b) => p(esc(b).replace(/\n/g, '<br>'))).join('') + button(`${appUrl()}/staff`, 'Open the dashboard'),
    }),
  };
}

/** After a guest has dined (marked arrived by staff). Sent once; the review link is optional. */
export function thankYouMail(r: ReservationRecord, reviewUrl?: string): Mail {
  return simple({
    to: r.email,
    key: `thanks-${r.id}`,
    subject: 'Thank you for dining with us',
    eyebrow: 'With thanks',
    heading: 'It was a pleasure',
    preheader: 'Thank you for joining us at the hearth.',
    lines: [
      `Dear ${firstName(r.name)},`,
      'Thank you for joining us at the hearth. We hope the evening was everything you wanted from it, and we would be glad to host you again.',
      ...(reviewUrl ? ['If you enjoyed it, a few words from you help other guests find us.'] : []),
    ],
    cta: reviewUrl ? [reviewUrl, 'Share your experience'] : [`${siteUrl()}/#reserve`, 'Book another evening'],
  });
}

/** A reply drafted by the enquiries agent, sent only after a person approves it in the dashboard. */
export function inquiryReplyMail(i: { name: string; email: string }, subject: string, body: string, key: string): Mail {
  const paras = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return {
    to: i.email,
    replyTo: teamTo(),
    idempotencyKey: key,
    subject,
    text: body,
    html: layout({
      title: subject,
      preheader: (paras[0] ?? subject).slice(0, 120),
      eyebrow: 'Atelier Ochre',
      heading: subject,
      body: paras.map((b) => p(esc(b).replace(/\n/g, '<br>'))).join(''),
    }),
  };
}

export function cancelledMails(r: ReservationRecord, by: 'guest' | 'system' | 'staff'): Mail[] {
  const why = by === 'system' ? 'It was released because it was not reconfirmed in time.' : 'Your cancellation is confirmed.';
  return [
    simple({
      to: r.email,
      key: `cancel-guest-${r.id}`,
      subject: `Reservation ${r.id} cancelled`,
      eyebrow: 'Reservation cancelled',
      heading: 'Your reservation is cancelled',
      preheader: `${slotText(r)}. ${why}`,
      lines: [`Dear ${firstName(r.name)},`, why, 'We would love to host you another evening.'],
      rows: rowsFor(r),
      cta: [`${siteUrl()}/#reserve`, 'Book another evening'],
    }),
    staffNote(`Cancelled ${r.id} (${by})`, [`${r.name} <${r.email}>`, `${slotText(r)}, ${partyText(r.party)}`, `Cancelled by: ${by}. Seats are back on sale.`], `cancel-staff-${r.id}`),
  ];
}

export function changedMails(r: ReservationRecord, before: { date: string; seating: string; party: number }): Mail[] {
  const manage = manageUrl(r.id);
  return [
    {
      ...simple({
        to: r.email,
        key: `change-guest-${r.id}-${slotStartMs(r.date, r.seating)}-${r.party}`,
        subject: `Reservation ${r.id} updated`,
        eyebrow: 'Reservation updated',
        heading: 'Your new details',
        preheader: `Now ${slotText(r)}, ${partyText(r.party)}.`,
        lines: [`Dear ${firstName(r.name)},`, 'Your reservation has been changed as follows.'],
        rows: [...rowsFor(r), ['Previously', `${slotText(before)}, ${partyText(before.party)}`]],
        cta: [manage, 'Manage booking'],
      }),
      attachments: [{ filename: 'atelier-ochre-dinner.ics', content: Buffer.from(reservationIcs(r, manage)).toString('base64'), content_type: 'text/calendar; charset=utf-8; method=PUBLISH' }],
    },
    staffNote(`Changed ${r.id}`, [`${r.name} <${r.email}>`, `Now: ${slotText(r)}, ${partyText(r.party)}`, `Was: ${slotText(before)}, ${partyText(before.party)}`], `change-staff-${r.id}-${slotStartMs(r.date, r.seating)}-${r.party}`),
  ];
}

/** 48 hours out: ask the guest to reconfirm, with a deadline. */
export function reminder48Mail(r: ReservationRecord): Mail {
  const by = clock(reconfirmDeadline(r));
  return simple({
    to: r.email,
    key: `r48-${r.id}`,
    subject: `Please reconfirm your table at Atelier Ochre (${r.id})`,
    eyebrow: 'Two days to go',
    heading: 'Will you be joining us?',
    preheader: `Reconfirm by ${by} to keep your seat.`,
    lines: [`Dear ${firstName(r.name)},`, `We are looking forward to ${slotText(r)}. With only ${14} seats, every one matters, so please reconfirm by ${by}. If we do not hear from you, we will release the seat to a guest on our waitlist.`],
    rows: rowsFor(r),
    cta: [manageUrl(r.id), 'Reconfirm or change'],
  });
}

export function nudge30Mail(r: ReservationRecord): Mail {
  const by = clock(reconfirmDeadline(r));
  return simple({
    to: r.email,
    key: `r30-${r.id}`,
    subject: `Last chance to reconfirm (${r.id})`,
    eyebrow: 'Last reminder',
    heading: 'Your seat is held until ' + by,
    preheader: `Reconfirm by ${by} or the seat is released.`,
    lines: [`Dear ${firstName(r.name)},`, `We have not yet heard whether you are joining us on ${slotText(r)}. Please reconfirm by ${by}, or cancel if your plans have changed so another guest can take your seat.`],
    rows: rowsFor(r),
    cta: [manageUrl(r.id), 'Reconfirm or cancel'],
  });
}

export function releasedMails(r: ReservationRecord): Mail[] {
  return [
    simple({
      to: r.email,
      key: `released-guest-${r.id}`,
      subject: `Your reservation ${r.id} was released`,
      eyebrow: 'Reservation released',
      heading: 'We have released your seat',
      preheader: 'We did not receive a reconfirmation in time.',
      lines: [`Dear ${firstName(r.name)},`, 'We did not receive your reconfirmation, so your seat has been offered to another guest. If you still wish to dine with us, we would be glad to find you another evening.'],
      rows: rowsFor(r),
      cta: [`${siteUrl()}/#reserve`, 'Book again'],
    }),
  ];
}

export function dayOfMail(r: ReservationRecord): Mail {
  return simple({
    to: r.email,
    key: `r4-${r.id}`,
    subject: `Tonight at Atelier Ochre: ${r.seating}`,
    eyebrow: 'Tonight',
    heading: 'We will see you this evening',
    preheader: `${r.seating} ${VENUE.timeZoneLabel}, ${addressLine()}.`,
    lines: [`Dear ${firstName(r.name)},`, `Your table is ready for ${r.seating} ${VENUE.timeZoneLabel}. We are at ${addressLine()}, ${VENUE.country}. Please arrive a few minutes early. If anything has changed, use the link below or reply to this email.`],
    rows: rowsFor(r),
    cta: [manageUrl(r.id), 'Manage booking'],
  });
}

export function waitlistJoinedMails(e: WaitlistEntry, position: number): Mail[] {
  const slot = `${formatDate(e.date)}${e.seating === 'any' ? '' : ` at ${e.seating} ${VENUE.timeZoneLabel}`}`;
  return [
    simple({
      to: e.email,
      key: `wl-join-${e.id}`,
      subject: `You are on the Atelier Ochre waitlist (${e.id})`,
      eyebrow: 'Waitlist',
      heading: 'You are on the list',
      preheader: `${slot}. We will email you the moment a seat opens.`,
      lines: [`Dear ${firstName(e.name)},`, `That evening is fully booked, so we have added you to the waitlist. If a seat opens we will email you straight away and hold it for you for ${cfgMin()} minutes.`],
      rows: [['Waitlist reference', e.id], ['Evening', slot], ['Guests', partyText(e.party)], ['Position', `${position}`]],
    }),
    staffNote(`Waitlist ${e.id}`, [`${e.name} <${e.email}>`, `${slot}, ${partyText(e.party)}, position ${position}`], `wl-join-staff-${e.id}`),
  ];
}

const cfgMin = () => Number(process.env.WAITLIST_OFFER_MIN || 30);

export function waitlistOfferMail(e: WaitlistEntry): Mail {
  const until = clock(Date.parse(e.offerExpiresAt!));
  const slot = `${formatDate(e.date)} at ${e.offerSeating} ${VENUE.timeZoneLabel}`;
  return simple({
    to: e.email,
    key: `wl-offer-${e.id}-${e.offerExpiresAt}`,
    subject: `A seat has opened at Atelier Ochre. Please reply by ${until}`,
    eyebrow: 'A seat has opened',
    heading: 'Your table is ready to claim',
    preheader: `${slot} for ${partyText(e.party)}. Held for you until ${until}.`,
    lines: [`Dear ${firstName(e.name)},`, `Good news: ${partyText(e.party)} can now join us on ${slot}. We are holding the seats for you until ${until}. After that they pass to the next guest.`],
    rows: [['Evening', slot], ['Guests', partyText(e.party)], ['Held until', until]],
    cta: [offerUrl(e.id), 'Claim your seat'],
  });
}

export function waitlistOfferExpiredMail(e: WaitlistEntry): Mail {
  return simple({
    to: e.email,
    key: `wl-expired-${e.id}`,
    subject: 'Your waitlist offer has expired',
    eyebrow: 'Waitlist',
    heading: 'The offer has lapsed',
    preheader: 'The seat was offered to the next guest.',
    lines: [`Dear ${firstName(e.name)},`, 'We did not hear back in time, so the seats were offered to the next guest on the list. You are welcome to join the waitlist again or choose another evening.'],
    cta: [`${siteUrl()}/#reserve`, 'Choose another evening'],
  });
}
