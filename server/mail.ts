import type { ReservationRecord } from '../src/shared/booking.ts';
import { formatDate } from '../src/shared/booking.ts';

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

/** Guest-supplied text goes into HTML: escape it, always. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Header values must not carry CR/LF (header injection). */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').slice(0, 200);

export async function send(mail: Mail): Promise<boolean> {
  const { key, from } = cfg();
  if (!key) return false;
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
    if (!res.ok) {
      console.error(`[mail] Resend ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[mail] send failed', err instanceof Error ? err.message : err);
    return false;
  }
}

const shell = (title: string, body: string) => `<!doctype html><html><body style="margin:0;background:#11100e;padding:32px 16px;font-family:Georgia,serif;color:#f3efe6">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto"><tr><td>
<p style="font-size:22px;letter-spacing:.06em;text-transform:uppercase;margin:0 0 24px">Atelier <span style="color:#d9954a">Ochre</span></p>
<h1 style="font-weight:400;font-size:26px;margin:0 0 16px">${esc(title)}</h1>
${body}
<p style="margin:32px 0 0;font-size:13px;color:#a39b8e;font-family:Arial,sans-serif">14 Ochre Way, London · +44 (0) 20 7946 0192<br>Wednesday – Sunday, dinner 17:30 – 23:30</p>
</td></tr></table></body></html>`;

const p = (s: string) => `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#d8d1c5;margin:0 0 14px">${s}</p>`;
const partyText = (n: number) => (n === 14 ? 'Private counter (14)' : `${n} guest${n === 1 ? '' : 's'}`);

export function reservationMails(r: ReservationRecord): Mail[] {
  const c = cfg();
  const when = `${formatDate(r.date)} at ${r.seating}`;
  const details = `${when}, ${partyText(r.party)}, ${r.experience}`;
  const guest: Mail = {
    to: r.email,
    replyTo: c.team,
    idempotencyKey: `res-guest-${r.id}`,
    subject: `Your reservation at Atelier Ochre (${r.id})`,
    text: `Dear ${r.name},\n\nWe have received your reservation request.\n\nReference: ${r.id}\n${details}\n\nTo change or cancel, reply to this email quoting your reference.\n\nAtelier Ochre`,
    html: shell(
      'Reservation received',
      p(`Dear ${esc(r.name)}, thank you. We have your request.`) +
        p(`<strong style="color:#f3efe6">Reference ${esc(r.id)}</strong><br>${esc(details)}`) +
        (r.notes ? p(`Your note: ${esc(r.notes)}`) : '') +
        p('To change or cancel, reply to this email quoting your reference.'),
    ),
  };
  const team: Mail = {
    to: c.team,
    replyTo: r.email,
    idempotencyKey: `res-team-${r.id}`,
    subject: `New booking ${r.id}: ${r.date} ${r.seating} x${r.party}`,
    text: `${r.id}\n${details}\n${r.name} <${r.email}> ${r.phone ?? ''}\nNotes: ${r.notes ?? '-'}`,
    html: shell(
      `New booking ${r.id}`,
      p(`${esc(details)}`) + p(`${esc(r.name)} &lt;${esc(r.email)}&gt; ${esc(r.phone ?? '')}`) + p(`Notes: ${esc(r.notes ?? '-')}`),
    ),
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
    text: `Thank you for subscribing to Atelier Ochre cellar allocations and seasonal releases.\n\nUnsubscribe at any time: ${unsubscribeUrl}`,
    html: shell(
      'Welcome to the Cellar list',
      p('Thank you for subscribing to cellar allocations and seasonal releases from Atelier Ochre.') +
        p(`<a href="${esc(unsubscribeUrl)}" style="color:#c9a06a">Unsubscribe</a> at any time.`),
    ),
  };
}

export function inquiryMail(i: { name: string; email: string; message: string }): Mail {
  return {
    to: cfg().events,
    replyTo: i.email,
    subject: `Private dining enquiry from ${i.name}`,
    text: `${i.name} <${i.email}>\n\n${i.message}`,
    html: shell(`Private dining enquiry`, p(`${esc(i.name)} &lt;${esc(i.email)}&gt;`) + p(esc(i.message).replace(/\n/g, '<br>'))),
  };
}
