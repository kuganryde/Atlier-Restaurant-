import type { ReservationRecord } from '../src/shared/booking.ts';
import { formatDate } from '../src/shared/booking.ts';
import { VENUE, addressLine } from '../src/shared/venue.ts';
import { appUrl } from './env.ts';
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
  const manage = `mailto:${c.team}?subject=${encodeURIComponent(`Booking ${r.id}`)}`;

  const guest: Mail = {
    to: r.email,
    replyTo: c.team,
    idempotencyKey: `res-guest-${r.id}`,
    subject: `Your reservation at Atelier Ochre (${r.id})`,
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
      'To change or cancel, or to share dietary needs, reply to this email quoting your reference.',
      'Please arrive a few minutes before your seating.',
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
        p('Please arrive a few minutes before your seating so we can greet you properly.') +
        p('To change or cancel, or to tell us about dietary needs, simply reply to this email and quote your reference.') +
        button(manage, 'Contact the team'),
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
        button(`${appUrl()}/#menu`, 'Explore the menu'),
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
