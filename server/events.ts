import crypto from 'crypto';

// Outbound events to n8n (the agents' orchestrator on the VPS). Design rules:
//   * The app stays the system of record. An event is only a doorbell: it carries ids and PII-free
//     facts, and n8n reads whatever else it needs over the authenticated /api/agent API.
//   * Never block or fail a booking: emit() returns immediately and delivery happens in the background.
//   * Signed (HMAC-SHA256 over "<timestamp>.<body>") so n8n can reject anything not sent by this app.
//   * Retried with backoff, bounded in memory. A lost event is harmless because every agent that
//     matters also runs on a schedule and re-reads the truth.

export interface AppEvent {
  v: 1;
  id: string;
  type: string;
  at: string;
  data: Record<string, unknown>;
}

const cfg = () => ({
  url: process.env.N8N_WEBHOOK_URL ?? '',
  secret: process.env.N8N_WEBHOOK_SECRET ?? '',
  maxTries: Number(process.env.EVENTS_MAX_TRIES || 5),
  timeoutMs: Number(process.env.EVENTS_TIMEOUT_MS || 8000),
  maxQueue: Number(process.env.EVENTS_MAX_QUEUE || 1000),
});
export const eventsEnabled = () => {
  const c = cfg();
  return /^https?:\/\//.test(c.url) && c.secret.length >= 24;
};

export const sign = (secret: string, timestamp: number | string, body: string) => crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

/** What n8n runs to verify a delivery. Exported so tests prove the exact algorithm the runbook documents. */
export function verifySignature(secret: string, timestamp: string, body: string, signature: string, now = Date.now(), toleranceSec = 300): boolean {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > toleranceSec) return false;
  const want = Buffer.from(sign(secret, timestamp, body));
  const got = Buffer.from(signature.replace(/^sha256=/, ''));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

interface Delivery { event: AppEvent; tries: number; nextAt: number }
const queue: Delivery[] = [];
let pumping = false;
let timer: NodeJS.Timeout | undefined;
export const status: { delivered: number; failed: number; dropped: number; lastOkAt?: string; lastErrorAt?: string; lastError?: string; lastType?: string } = { delivered: 0, failed: 0, dropped: 0 };
export const eventBacklog = () => queue.length;

async function post(event: AppEvent): Promise<{ ok: boolean; status: number; ms: number; error?: string }> {
  const c = cfg();
  const body = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000);
  const t0 = Date.now();
  try {
    const res = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Ochre-Event': event.type, 'X-Ochre-Delivery': event.id, 'X-Ochre-Timestamp': String(ts), 'X-Ochre-Signature': `sha256=${sign(c.secret, ts, body)}` },
      body,
      signal: AbortSignal.timeout(c.timeoutMs),
    });
    return { ok: res.ok, status: res.status, ms: Date.now() - t0, error: res.ok ? undefined : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: err instanceof Error ? err.name : 'error' };
  }
}

const make = (type: string, data: Record<string, unknown>): AppEvent => ({ v: 1, id: 'evt_' + crypto.randomBytes(8).toString('hex'), type, at: new Date().toISOString(), data });

/** Fire and forget. Safe to call from anywhere on the booking path. */
export function emit(type: string, data: Record<string, unknown> = {}): void {
  if (!eventsEnabled()) return;
  const c = cfg();
  if (queue.length >= c.maxQueue) {
    queue.shift(); // oldest first: newer events are more useful
    status.dropped++;
    console.error('[events] queue full, dropped the oldest event');
  }
  queue.push({ event: make(type, data), tries: 0, nextAt: 0 });
  void pump();
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const now = Date.now();
      const i = queue.findIndex((d) => d.nextAt <= now);
      if (i === -1) break;
      const d = queue[i];
      const r = await post(d.event);
      const drop = () => {
        const at = queue.indexOf(d); // -1 if the overflow guard already evicted it while it was in flight
        if (at >= 0) queue.splice(at, 1);
      };
      if (r.ok) {
        drop();
        status.delivered++;
        status.lastOkAt = new Date().toISOString();
        status.lastType = d.event.type;
        continue;
      }
      status.lastErrorAt = new Date().toISOString();
      status.lastError = r.error;
      d.tries++;
      if (d.tries >= cfg().maxTries) {
        drop();
        status.failed++;
        console.error(`[events] gave up on ${d.event.type} after ${d.tries} tries (${r.error})`);
      } else {
        d.nextAt = Date.now() + Math.min(60_000, Number(process.env.EVENTS_RETRY_BASE_MS || 2000) * 2 ** (d.tries - 1));
      }
    }
  } finally {
    pumping = false;
  }
  if (queue.length) {
    const wait = Math.max(50, Math.min(...queue.map((d) => d.nextAt)) - Date.now());
    clearTimeout(timer);
    timer = setTimeout(() => void pump(), wait);
    timer.unref(); // a pending retry must never keep the process alive
  }
}

/** Immediate, unqueued delivery for the dashboard's "test connection" button. */
export async function sendTest() {
  if (!eventsEnabled()) return { ok: false, status: 0, ms: 0, error: 'Not configured: set N8N_WEBHOOK_URL and N8N_WEBHOOK_SECRET (24+ characters).' };
  return post(make('system.ping', { from: 'dashboard' }));
}

/** Test helper: resolves when everything queued has been delivered or abandoned. */
export async function drain(timeoutMs = 5000) {
  const end = Date.now() + timeoutMs;
  while ((queue.length || pumping) && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
}
