import crypto from 'crypto';
import { appUrl } from '../env.ts';

// ---------- Input ----------

/** Control characters out, whitespace collapsed, hard length cap. */
export const cleanText = (s: unknown, max = 1000): string =>
  (typeof s === 'string' ? s : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);

// Blatant attempts to override instructions or extract the prompt are answered without calling the
// model at all: cheaper, and nothing for the model to be talked into.
const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i,
  /disregard (all |any |the )?(previous|prior|above|earlier|your) (instructions|rules|prompts?)/i,
  /(reveal|show|print|repeat|output|leak) (me )?(your|the) (system|hidden|initial|original) (prompt|instructions|message)/i,
  /\byou are now\b.{0,40}\b(dan|developer mode|jailbroken|unrestricted)/i,
  /\b(developer|god|admin|debug) mode\b/i,
  /pretend (that )?you (have no|are not bound|don't have) (rules|restrictions|guidelines)/i,
];
export const looksLikeInjection = (s: string) => INJECTION.some((r) => r.test(s));

// The guest must say yes in their own words before anything is booked.
const AFFIRM = /\b(yes|yeah|yep|yup|confirm(ed)?|go ahead|book it|please book|proceed|ok(ay)?|sure|correct|looks good|that'?s right|ya|boleh|setuju)\b/i;
// A "no" only counts when it opens the message or is paired with change intent. A plain
// substring test wrongly rejected "yes, no allergies" or "yes, I don't need anything else".
const LEADING_NO = /^\W*(no|nope|nah|not|don'?t|do not|stop|wait|actually|hold on)\b/i;
const CHANGE = /\b(change|wrong|incorrect|instead|cancel|different|modify|edit|not right|not (ok|okay|correct|sure))\b/i;
export const isAffirmative = (s: string) => AFFIRM.test(s) && !LEADING_NO.test(s) && !CHANGE.test(s);

/** The assistant is asking the guest to confirm a booking. */
export const asksForConfirmation = (s: string) => /\b(reply|say|type|respond)\b[^.]{0,20}\byes\b|\bplease confirm\b|\bconfirm (this|your|the) (booking|reservation)\b/i.test(s);
/** The assistant is claiming a booking is done. */
export const claimsBooked = (s: string) => /\b(your|the) (table|booking|reservation) (is|has been|was) (now )?(confirmed|booked|made|secured)\b|\bi('ve| have) (booked|confirmed|reserved)\b|\bbooking (is )?complete\b/i.test(s);

// ---------- Output ----------

const SECRET = /\b(sk-[A-Za-z0-9_-]{16,}|re_[A-Za-z0-9_]{16,}|[A-Za-z0-9]{32,})\b/g;

/** Plain text only, no foreign links, no secret-shaped strings, bounded length. */
export function cleanOutput(s: string, max = 1500): string {
  const host = (() => {
    try {
      return new URL(appUrl()).host;
    } catch {
      return '';
    }
  })();
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/\bhttps?:\/\/[^\s)]+/gi, (u) => {
      try {
        return new URL(u).host === host ? u : '';
      } catch {
        return '';
      }
    })
    .replace(SECRET, '[removed]')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

// ---------- Confirmation tokens ----------

let secret = process.env.AI_CONFIRM_SECRET || process.env.UNSUBSCRIBE_SECRET;
if (!secret) secret = crypto.randomBytes(32).toString('hex');

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const mac = (body: string) => crypto.createHmac('sha256', secret!).update(`confirm:${body}`).digest('base64url');

export interface PendingBooking {
  date: string;
  seating: string;
  party: number;
  experience: string;
  name: string;
  email: string;
  phone?: string;
  notes?: string;
  /** User-message count when issued. Redeemable only on a LATER turn, i.e. after the guest replied. */
  turn: number;
  exp: number;
  jti: string;
}

export function signPending(p: Omit<PendingBooking, 'jti' | 'exp'>, ttlMs = 15 * 60_000): string {
  const body = b64(JSON.stringify({ ...p, exp: Date.now() + ttlMs, jti: crypto.randomBytes(8).toString('hex') }));
  return `${body}.${mac(body)}`;
}

export function verifyPending(token: unknown): PendingBooking | null {
  if (typeof token !== 'string' || token.length > 2000 || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const good = Buffer.from(mac(body));
  const got = Buffer.from(sig ?? '');
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as PendingBooking;
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

/** Single use: a redeemed token can never book twice (bounded memory). */
const used = new Map<string, number>();
export function markUsed(jti: string): boolean {
  const now = Date.now();
  for (const [k, exp] of used) if (exp < now) used.delete(k);
  if (used.has(jti)) return false;
  used.set(jti, now + 20 * 60_000);
  if (used.size > 5000) used.delete(used.keys().next().value!);
  return true;
}
