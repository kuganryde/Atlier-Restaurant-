import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { ipKey } from './limits.ts';

// Human verification with Cloudflare Turnstile (a free, mostly invisible CAPTCHA).
//   - Forms (booking, waitlist, newsletter, enquiry) send a one-time token that we verify with Cloudflare.
//   - The chat verifies once, then gets a short-lived "chat pass" bound to the visitor's address, so
//     the conversation is not interrupted on every message.
// Off until TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are both set, so local development and the
// test suite need no Cloudflare account. https://developers.cloudflare.com/turnstile/

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const turnstileEnabled = () => !!process.env.TURNSTILE_SECRET_KEY && !!process.env.TURNSTILE_SITE_KEY;
export const turnstileSiteKey = () => (turnstileEnabled() ? process.env.TURNSTILE_SITE_KEY! : null);

let secret = process.env.UNSUBSCRIBE_SECRET || process.env.AI_CONFIRM_SECRET;
if (!secret) secret = crypto.randomBytes(32).toString('hex');

export type Verdict = 'ok' | 'invalid' | 'unavailable';

/** Asks Cloudflare whether this one-time token is genuine. Tokens are single use and expire in minutes. */
export async function verifyTurnstile(token: unknown, ip: string): Promise<Verdict> {
  if (typeof token !== 'string' || token.length < 10 || token.length > 2048) return 'invalid';
  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(Number(process.env.TURNSTILE_TIMEOUT_MS || 5000)),
    });
    if (!res.ok) return 'unavailable';
    const body = (await res.json()) as { success?: boolean };
    return body.success === true ? 'ok' : 'invalid';
  } catch {
    return 'unavailable';
  }
}

/**
 * Guards a public POST. Place it AFTER the rate limiter so floods are cut off before we pay for a
 * network call. If Cloudflare itself is unreachable we fail closed (a brief outage is better than an
 * open door); set TURNSTILE_FAIL_OPEN=true to choose availability over protection instead.
 */
export async function requireHuman(req: Request, res: Response, next: NextFunction) {
  if (!turnstileEnabled()) return next();
  const verdict = await verifyTurnstile(req.body?.turnstileToken, req.ip || '');
  if (verdict === 'ok') return next();
  if (verdict === 'unavailable') {
    console.error('[human-check] Cloudflare verification unavailable');
    if (process.env.TURNSTILE_FAIL_OPEN === 'true') return next();
    return res.status(503).json({ error: 'We could not verify your request just now. Please try again in a moment.', code: 'human_check_unavailable' });
  }
  res.status(403).json({ error: 'Please complete the human check and try again.', code: 'human_check' });
}

// ---------- chat pass ----------

const passMinutes = () => Number(process.env.CHAT_PASS_MINUTES || 30);
const passMac = (exp: number, ip: string) => crypto.createHmac('sha256', secret!).update(`chatpass:${exp}:${ipKey(ip)}`).digest('hex').slice(0, 32);

/** A short-lived pass proving this address passed the human check. Useless from any other address. */
export function issueChatPass(ip: string, now = Date.now()) {
  const exp = now + passMinutes() * 60_000;
  return { pass: `${exp}.${passMac(exp, ip)}`, expiresInSec: passMinutes() * 60 };
}

export function chatPassValid(pass: unknown, ip: string, now = Date.now()): boolean {
  if (typeof pass !== 'string' || pass.length > 80) return false;
  const [expStr, tag] = pass.split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < now || !tag) return false;
  const a = Buffer.from(passMac(exp, ip));
  const b = Buffer.from(tag);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function requireChatPass(req: Request, res: Response, next: NextFunction) {
  if (!turnstileEnabled() || chatPassValid(req.get('x-chat-pass'), req.ip || '')) return next();
  res.status(401).json({ error: 'Please verify you are human to chat.', code: 'pass_required' });
}
