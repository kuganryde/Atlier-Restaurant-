import crypto from 'crypto';
import type { Request, Response } from 'express';

// Dashboard sign-in. Two roles:
//   staff  the floor team: the service view and guest notes
//   admin  the owner or manager: reports, agents, capacity and everything else
// STAFF_PASSWORD signs in as staff, ADMIN_PASSWORD as admin (each 12+ characters). If ADMIN_PASSWORD is not
// set, STAFF_PASSWORD gives full access (one shared password, as before). Sessions are signed, HttpOnly,
// SameSite=Strict cookies that carry the role inside the signature, so a role cannot be edited in the browser.
// Rotating either password signs every session out.

export type Role = 'staff' | 'admin';
const MIN_PASSWORD = 12;
export const SESSION_HOURS = 12;
export const COOKIE = 'ao_staff';

const pw = (name: 'STAFF_PASSWORD' | 'ADMIN_PASSWORD') => {
  const p = process.env[name] ?? '';
  return p.length >= MIN_PASSWORD ? p : '';
};
export const staffEnabled = () => !!pw('STAFF_PASSWORD') || !!pw('ADMIN_PASSWORD');
export const hasSeparateAdmin = () => !!pw('ADMIN_PASSWORD') && !!pw('STAFF_PASSWORD');

// Session signing key, derived with HKDF from the server secret and both passwords, so rotating any of
// them invalidates every session. Passwords are never stored, only compared and used as key material.
const key = () =>
  Buffer.from(crypto.hkdfSync('sha256', `${pw('STAFF_PASSWORD')}|${pw('ADMIN_PASSWORD')}`, process.env.UNSUBSCRIBE_SECRET ?? '', 'atelier-ochre staff-session v2', 32));
const mac = (data: string) => crypto.createHmac('sha256', key()).update(data).digest('hex');
// Fixed-length digests for a constant-time password compare. Keyed with a random per-process secret: this
// is a comparison, not stored password hashing (passwords live only in env), so a slow KDF adds nothing.
const CMP_KEY = crypto.randomBytes(32);
const sha = (s: string) => crypto.createHmac('sha256', CMP_KEY).update(s).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && crypto.timingSafeEqual(a, b);

/** Constant-time check (both sides hashed, so length cannot leak). Returns the role the password grants, if any. */
export function loginRole(given: unknown): Role | null {
  if (typeof given !== 'string' || given.length > 200) return null;
  const g = sha(given);
  const admin = pw('ADMIN_PASSWORD');
  const staff = pw('STAFF_PASSWORD');
  // Both comparisons always run, so timing does not reveal which password was close.
  const isAdmin = !!admin && same(g, sha(admin));
  const isStaff = !!staff && same(g, sha(staff));
  if (isAdmin) return 'admin';
  if (isStaff) return admin ? 'staff' : 'admin';
  return null;
}

export const newSession = (role: Role, now = Date.now()) => {
  const exp = Math.floor(now / 1000) + SESSION_HOURS * 3600;
  const nonce = crypto.randomBytes(12).toString('hex');
  return `v2.${exp}.${nonce}.${role}.${mac(`session:${exp}.${nonce}.${role}`)}`;
};

/** The role in a valid, unexpired session cookie; null if absent, expired, tampered, or the dashboard is off. */
export function sessionRole(v: string | undefined, now = Date.now()): Role | null {
  if (!v || !staffEnabled()) return null;
  const [ver, exp, nonce, role, tag] = v.split('.');
  if (ver !== 'v2' || !exp || !nonce || !tag || (role !== 'staff' && role !== 'admin') || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return null;
  return same(Buffer.from(mac(`session:${exp}.${nonce}.${role}`)), Buffer.from(tag)) ? role : null;
}

export const csrfFor = (session: string) => mac(`csrf:${session}`).slice(0, 32);
export const csrfOk = (session: string, given: unknown) => typeof given === 'string' && given.length === 32 && same(Buffer.from(csrfFor(session)), Buffer.from(given));

export function cookieOf(req: Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return undefined;
}

export const setCookie = (res: Response, value: string, maxAgeSec: number) =>
  res.append('Set-Cookie', `${COOKIE}=${value}; Path=/staff; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
