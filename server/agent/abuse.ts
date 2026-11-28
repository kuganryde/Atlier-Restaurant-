import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { WindowCounter, cfgInt, ipKey } from '../limits.ts';
import { allowedOrigins, appUrl } from '../env.ts';

// Abuse and cost controls for the AI concierge, layered on top of the per-IP and site-wide rate
// limits in app.ts. Each layer answers a different attack:
//   origin check        another website driving visitors' browsers at our chat endpoint
//   temporary block     an address that keeps attempting prompt injection
//   per-IP daily cap    one address slowly draining the provider budget
//   duplicate flood     the same message hammered over and over
//   concurrency cap     a slow provider tying up every worker (we shed instead of queueing)
//   daily provider cap  the hard ceiling on spend, enforced where the money is actually spent
// Everything is in memory and per process, matching the single-instance deployment.

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const perIpDay = new WindowCounter(cfgInt('AI_CHATS_PER_IP_DAY', 80), DAY);
const duplicates = new WindowCounter(cfgInt('AI_DUPLICATE_MAX', 4), 10 * 60_000);
const strikes = new WindowCounter(cfgInt('AI_ABUSE_STRIKES', 5), HOUR);
const providerCalls = new WindowCounter(cfgInt('AI_CALLS_PER_DAY', 20_000), DAY, 1);
const maxConcurrent = cfgInt('AI_MAX_CONCURRENT', 25);
const blockMs = () => cfgInt('AI_BLOCK_MINUTES', 60) * 60_000;

const blocked = new Map<string, number>(); // address key -> blocked until (epoch ms)
let inFlight = 0;

const reject = (res: Response, status: number, msg: string, retryAfterSec?: number) => {
  if (retryAfterSec) res.setHeader('Retry-After', String(retryAfterSec));
  return res.status(status).json({ error: msg });
};

/** Browsers send Origin on cross-site POSTs. If it is present it must be this site (or a local dev host). */
function originAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients: covered by the other layers
  try {
    if (allowedOrigins().includes(origin)) return true;
    const host = new URL(origin).host;
    return host === req.get('host') || host === new URL(appUrl()).host || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  } catch {
    return false;
  }
}

export const isBlocked = (ip: string, now = Date.now()): number => {
  const until = blocked.get(ipKey(ip)) ?? 0;
  return until > now ? until : 0;
};

/** First in line, before any budget is spent: wrong origin, or an address that is serving a block. */
export function chatPrecheck(req: Request, res: Response, next: NextFunction) {
  if (!originAllowed(req)) return reject(res, 403, 'This request is not allowed.');
  const until = isBlocked(req.ip || 'unknown');
  if (until) return reject(res, 429, 'The concierge is unavailable from your connection for a while. Please use the booking form.', Math.ceil((until - Date.now()) / 1000));
  next();
}

const lastUserText = (req: Request): string => {
  const m = Array.isArray(req.body?.messages) ? req.body.messages : [];
  for (let i = m.length - 1; i >= 0; i--) if (m[i]?.role === 'user' && typeof m[i].content === 'string') return m[i].content;
  return '';
};

/** After the shared rate limits: per-address daily cap, repeated-message flood, and the in-flight ceiling. */
export function chatAdmit(req: Request, res: Response, next: NextFunction) {
  const ip = ipKey(req.ip || 'unknown');

  const day = perIpDay.hit(ip);
  if (!day.ok) return reject(res, 429, 'You have reached the daily chat limit. Please use the booking form, or come back tomorrow.', day.retryAfterSec);

  const text = lastUserText(req).trim().toLowerCase().replace(/\s+/g, ' ');
  if (text) {
    const key = `${ip}|${crypto.createHash('sha256').update(text).digest('hex').slice(0, 16)}`;
    const d = duplicates.hit(key);
    if (!d.ok) return reject(res, 429, 'You have sent that message several times. Please wait a few minutes.', d.retryAfterSec);
  }

  // Shed instead of queueing: a slow provider must never stack up unbounded waiting requests.
  if (inFlight >= maxConcurrent) return reject(res, 503, 'The concierge is very busy right now. Please try again in a few seconds.', 3);
  inFlight++;
  let done = false;
  const release = () => { if (!done) { done = true; inFlight--; } };
  res.on('finish', release);
  res.on('close', release);
  next();
}

/** An attempt to subvert the assistant. Repeat offenders lose chat access for a while. */
export function recordStrike(ip: string, now = Date.now()) {
  const key = ipKey(ip);
  strikes.hit(key, now);
  if (strikes.count(key, now) >= strikes.max) {
    blocked.set(key, now + blockMs());
    if (blocked.size > 5_000) for (const [k, until] of blocked) if (until <= now) blocked.delete(k);
    console.warn('[ai] address blocked after repeated abuse attempts');
  }
}

/** Spent once per provider request (a chat can use several), so this caps the real bill. */
export const providerBudgetOk = (now = Date.now()) => providerCalls.hit('*', now).ok;
export const providerCallsToday = (now = Date.now()) => providerCalls.count('*', now);
