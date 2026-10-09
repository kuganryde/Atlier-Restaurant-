import crypto from 'crypto';
import { esc } from './emailTemplate.ts';
import { appUrl } from './env.ts';

// Unsubscribe links are signed so nobody can unsubscribe (or probe) other people's addresses.
// Set UNSUBSCRIBE_SECRET in production; without it links only survive until the process restarts.
let secret = process.env.UNSUBSCRIBE_SECRET;
if (!secret) {
  secret = crypto.randomBytes(32).toString('hex');
  if (process.env.NODE_ENV === 'production') {
    console.warn('[unsubscribe] UNSUBSCRIBE_SECRET not set: links will stop working on restart.');
  }
}


const sign = (email: string, kind: 'unsub' | 'confirm' = 'unsub') =>
  crypto.createHmac('sha256', secret!).update(`${kind}:${email}`).digest('hex').slice(0, 32);

// Double opt-in: the link in the confirmation email proves the owner of the address asked to subscribe.
export function confirmSubscribeUrl(email: string): string {
  return `${appUrl()}/newsletter/confirm?e=${encodeURIComponent(email)}&t=${sign(email, 'confirm')}`;
}
export function verifyConfirmToken(email: unknown, token: unknown): email is string {
  if (typeof email !== 'string' || typeof token !== 'string' || token.length !== 32) return false;
  const a = Buffer.from(sign(email.toLowerCase(), 'confirm'));
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function unsubscribeUrl(email: string): string {
  return `${appUrl()}/unsubscribe?e=${encodeURIComponent(email)}&t=${sign(email)}`;
}

export function verifyToken(email: unknown, token: unknown): email is string {
  if (typeof email !== 'string' || typeof token !== 'string' || token.length !== 32) return false;
  const a = Buffer.from(sign(email.toLowerCase()));
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} · Atelier Ochre</title></head>
<body style="margin:0;background:#11100e;color:#f3efe6;font-family:Georgia,serif;display:grid;min-height:100vh;place-items:center;padding:24px">
<main style="max-width:480px;text-align:center">
<p style="font-size:22px;letter-spacing:.06em;text-transform:uppercase">Atelier <span style="color:#d9954a">Ochre</span></p>
<h1 style="font-weight:400">${esc(title)}</h1>${body}
<p><a href="/" style="color:#c9a06a">Back to the site</a></p></main></body></html>`;

// A GET never changes anything (mail scanners prefetch links); the guest confirms with a POST.
export function confirmPage(email: string, token: string): string {
  return page(
    'Unsubscribe from the Cellar list',
    `<p style="font-family:Arial,sans-serif;color:#d8d1c5">Stop cellar allocation emails to <strong>${esc(email)}</strong>?</p>
<form method="post" action="/unsubscribe"><input type="hidden" name="e" value="${esc(email)}"><input type="hidden" name="t" value="${esc(token)}">
<button type="submit" style="min-height:48px;padding:0 32px;border:0;border-radius:999px;background:#e6d3b3;color:#1a1109;font-size:16px;cursor:pointer">Unsubscribe</button></form>`,
  );
}

export const donePage = () =>
  page('You are unsubscribed', '<p style="font-family:Arial,sans-serif;color:#d8d1c5">We will not email you again. You can re-subscribe from the site at any time.</p>');
export const invalidPage = () =>
  page('This link is not valid', '<p style="font-family:Arial,sans-serif;color:#d8d1c5">The unsubscribe link is incomplete or has expired. Email reservations@atelierochre.com and we will remove you.</p>');

export function confirmSubscribePage(email: string, token: string): string {
  return page(
    'Confirm your subscription',
    `<p style="font-family:Arial,sans-serif;color:#d8d1c5">Subscribe <strong>${esc(email)}</strong> to the Cellar list?</p>
<form method="post" action="/newsletter/confirm"><input type="hidden" name="e" value="${esc(email)}"><input type="hidden" name="t" value="${esc(token)}">
<button type="submit" style="min-height:48px;padding:0 32px;border:0;border-radius:999px;background:#e6d3b3;color:#1a1109;font-size:16px;cursor:pointer">Yes, subscribe me</button></form>`,
  );
}
export const subscribedPage = () =>
  page('You are subscribed', '<p style="font-family:Arial,sans-serif;color:#d8d1c5">Welcome to the Cellar list. A welcome note is on its way, and every email has a one-click unsubscribe.</p>');
export const invalidConfirmPage = () =>
  page('This link is not valid', '<p style="font-family:Arial,sans-serif;color:#d8d1c5">The confirmation link is incomplete or has expired. Please subscribe again from the site.</p>');
