import crypto from 'crypto';
import * as store from './store.ts';

export type N8nEventType =
  | 'reservation.created'
  | 'reservation.reconfirmed'
  | 'reservation.modified'
  | 'reservation.cancelled'
  | 'waitlist.joined'
  | 'waitlist.offered'
  | 'waitlist.accepted'
  | 'inquiry.created'
  | 'attendance.updated';

export interface N8nDispatchLog {
  id: string;
  event: N8nEventType;
  target: string;
  at: string;
  ok: boolean;
  status?: number;
  error?: string;
}

const recentLog: N8nDispatchLog[] = [];
const MAX_LOG = 40;

function recordLog(entry: N8nDispatchLog) {
  recentLog.unshift(entry);
  if (recentLog.length > MAX_LOG) recentLog.length = MAX_LOG;
}

export const n8nWebhookBase = () => (process.env.N8N_WEBHOOK_BASE || '').replace(/\/$/, '');
export const n8nApiSecret = () => process.env.N8N_API_SECRET || process.env.UNSUBSCRIBE_SECRET || '';
export const n8nEnabled = () => !!n8nWebhookBase() && store.getRuntimeConfig().n8nEventsEnabled;
export const recentN8nEvents = () => recentLog.slice(0, 20);

function webhookPathFor(event: N8nEventType): string {
  if (event === 'inquiry.created') return process.env.N8N_INQUIRY_WEBHOOK || 'atelier-ochre-inquiry';
  return process.env.N8N_RESERVATION_WEBHOOK || 'atelier-ochre-events';
}

/**
 * Non-blocking signed webhook dispatch to n8n. Never throws or blocks a guest booking.
 */
export function emitN8nEvent(event: N8nEventType, payload: Record<string, unknown>): void {
  const base = n8nWebhookBase();
  if (!base || !store.getRuntimeConfig().n8nEventsEnabled) return;

  const id = 'evt_' + crypto.randomBytes(6).toString('hex');
  const at = new Date().toISOString();
  const target = `${base}/${webhookPathFor(event)}`;
  const body = JSON.stringify({ id, event, timestamp: at, venue: 'Atelier Ochre', data: payload });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Atelier-Event': event,
    'X-Atelier-Event-Id': id,
  };
  const secret = n8nApiSecret();
  if (secret) {
    headers['X-Atelier-Signature'] = crypto.createHmac('sha256', secret).update(body).digest('hex');
  }

  void fetch(target, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(Number(process.env.N8N_TIMEOUT_MS || 6_000)),
  })
    .then((res) => {
      recordLog({ id, event, target, at, ok: res.ok, status: res.status });
      if (!res.ok) console.warn(`[n8n] ${event} -> ${res.status}`);
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : 'network error';
      recordLog({ id, event, target, at, ok: false, error: msg });
      console.warn(`[n8n] ${event} failed: ${msg}`);
    });
}
