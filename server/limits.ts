import type { NextFunction, Request, Response } from 'express';

// Everything here is in-memory and per-process: right for the single-instance deployment this
// app uses (the booking store is a local file). Behind several instances, move counters to Redis.

const int = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
export const cfgInt = int;

/** Sliding-window counter keyed by string. Memory is capped: oldest keys are evicted first. */
export class WindowCounter {
  private hits = new Map<string, number[]>();
  constructor(
    readonly max: number,
    private windowMs: number,
    private maxKeys = 10_000,
  ) {}

  /** Records a hit; returns { ok, retryAfterSec }. Does not record when over the limit. */
  hit(key: string, now = Date.now()): { ok: boolean; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const arr = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (arr.length >= this.max) {
      this.hits.set(key, arr);
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((arr[0] + this.windowMs - now) / 1000)) };
    }
    arr.push(now);
    this.hits.delete(key); // re-insert so Map order tracks recency
    this.hits.set(key, arr);
    if (this.hits.size > this.maxKeys) this.hits.delete(this.hits.keys().next().value!);
    return { ok: true, retryAfterSec: 0 };
  }

  count(key: string, now = Date.now()): number {
    return (this.hits.get(key) ?? []).filter((t) => t > now - this.windowMs).length;
  }
}

const tooMany = (res: Response, retryAfterSec: number, msg = 'Too many requests. Please try again shortly.') => {
  res.setHeader('Retry-After', String(retryAfterSec));
  return res.status(429).json({ error: msg });
};

/** Per-IP limit. Pass several windows (e.g. per minute AND per hour) for burst plus sustained caps. */
export function rateLimit(...windows: [max: number, windowMs: number][]) {
  const counters = windows.map(([max, ms]) => new WindowCounter(max, ms));
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    // Check all windows before recording so a rejected request does not burn quota.
    for (const c of counters) {
      if (c.count(key) >= c.max) {
        const r = c.hit(key);
        return tooMany(res, r.retryAfterSec);
      }
    }
    for (const c of counters) c.hit(key);
    next();
  };
}

/** One shared budget for all callers (protects email provider and AI spend). */
export function globalLimit(max: number, windowMs: number, msg: string) {
  const c = new WindowCounter(max, windowMs, 1);
  return (_req: Request, res: Response, next: NextFunction) => {
    const r = c.hit('*');
    if (!r.ok) return tooMany(res, r.retryAfterSec, msg);
    next();
  };
}

/**
 * Load shedding: when too many requests are in flight, answer 503 immediately instead of
 * queueing work until memory or latency collapses. Health checks always pass.
 */
export function loadShed(maxInFlight: number) {
  let inFlight = 0;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/api/health') return next();
    if (inFlight >= maxInFlight) {
      res.setHeader('Retry-After', '5');
      return res.status(503).json({ error: 'We are very busy right now. Please try again in a few seconds.' });
    }
    inFlight++;
    let done = false;
    const release = () => {
      if (!done) {
        done = true;
        inFlight--;
      }
    };
    res.on('finish', release);
    res.on('close', release);
    next();
  };
}

/** Circuit breaker: after N consecutive failures, fail fast for a cool-down instead of piling on. */
export class CircuitBreaker {
  private failures = 0;
  private openUntil = 0;
  constructor(
    private threshold = 5,
    private coolDownMs = 60_000,
  ) {}
  isOpen(now = Date.now()) {
    return now < this.openUntil;
  }
  success() {
    this.failures = 0;
  }
  failure(now = Date.now()) {
    if (++this.failures >= this.threshold) {
      this.openUntil = now + this.coolDownMs;
      this.failures = 0;
    }
  }
}

export class BusyError extends Error {
  constructor(msg = 'busy') {
    super(msg);
  }
}
