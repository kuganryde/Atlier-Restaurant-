import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { SEATINGS, SEATS_PER_SEATING, type Seating } from '../src/shared/booking.ts';
import { VENUE } from '../src/shared/venue.ts';

// Admin-controlled state that the booking engine and the agents both read: capacity overrides
// (close a night, hold seats back), agent switches and spend caps, VIP flags, agent drafts awaiting
// approval, the agent run log and archived reports. One append-only JSONL file replayed into memory
// at startup, like the rest of the store: durable first, then the in-memory index.

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'admin.jsonl');
try {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
} catch {
  /* store.ts reports an unwritable DATA_DIR with a clear message */
}

export const AGENTS = ['concierge', 'guestCare', 'reporting', 'inquiries', 'watchdog'] as const;
export type AgentKey = (typeof AGENTS)[number];
export const AGENT_LABEL: Record<AgentKey, string> = {
  concierge: 'Reservation concierge',
  guestCare: 'Guest care',
  reporting: 'Reporting',
  inquiries: 'Inbox and enquiries',
  watchdog: 'Watchdog and backups',
};

export interface AgentSetting {
  enabled: boolean;
  /** Monthly LLM spend ceiling in USD (0 = no LLM spend allowed). Only LLM agents use it. */
  monthlyCapUsd: number;
}
export interface Run {
  id: string;
  at: string;
  agent: AgentKey;
  status: 'ok' | 'error' | 'skipped';
  summary: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  durationMs: number;
}
export interface Draft {
  id: string;
  at: string;
  kind: 'inquiry-reply';
  inquiryId: string;
  category: string;
  subject: string;
  body: string;
  status: 'pending' | 'sent' | 'rejected';
  decidedAt?: string;
}
export interface Report {
  id: string;
  at: string;
  kind: string;
  period: string;
  title: string;
  text: string;
}

type Ev =
  | { type: 'cap'; date: string; seating: Seating; cap: number | null; note?: string; at: string }
  | { type: 'agent'; agent: AgentKey; enabled?: boolean; monthlyCapUsd?: number; at: string }
  | { type: 'vip'; email: string; vip: boolean; note?: string; at: string }
  | { type: 'draft'; draft: Draft }
  | { type: 'draft-status'; id: string; status: Draft['status']; at: string }
  | { type: 'run'; run: Run }
  | { type: 'report'; report: Report }
  | { type: 'thanked'; id: string; at: string };

const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 && v !== undefined && v !== '' ? Number(v) : d);

const caps = new Map<string, { cap: number; note?: string; at: string }>();
const agents = {} as Record<AgentKey, AgentSetting>;
const vips = new Map<string, { vip: boolean; note?: string }>();
const drafts = new Map<string, Draft>();
const reports: Report[] = [];
const runs: Run[] = [];
const thanked = new Set<string>();
// Default monthly LLM ceilings in USD. Guest care and the watchdog are deterministic and never spend.
const DEFAULT_CAP: Record<AgentKey, number> = { concierge: num(process.env.AI_MONTHLY_CAP_USD, 10), reporting: 2, inquiries: 2, guestCare: 0, watchdog: 0 };
for (const a of AGENTS) agents[a] = { enabled: true, monthlyCapUsd: DEFAULT_CAP[a] };

const key = (date: string, seating: string) => `${date}|${seating}`;
const MAX_RUNS = 1000;
const MAX_REPORTS = 200;

function apply(ev: Ev) {
  switch (ev.type) {
    case 'cap':
      if (ev.cap === null) caps.delete(key(ev.date, ev.seating));
      else caps.set(key(ev.date, ev.seating), { cap: ev.cap, note: ev.note, at: ev.at });
      break;
    case 'agent':
      if (ev.enabled !== undefined) agents[ev.agent].enabled = ev.enabled;
      if (ev.monthlyCapUsd !== undefined) agents[ev.agent].monthlyCapUsd = ev.monthlyCapUsd;
      break;
    case 'vip':
      if (ev.vip) vips.set(ev.email, { vip: true, note: ev.note });
      else vips.delete(ev.email);
      break;
    case 'draft':
      drafts.set(ev.draft.id, { ...ev.draft });
      break;
    case 'draft-status': {
      const d = drafts.get(ev.id);
      if (d) {
        d.status = ev.status;
        d.decidedAt = ev.at;
      }
      break;
    }
    case 'run':
      runs.push(ev.run);
      if (runs.length > MAX_RUNS) runs.shift();
      break;
    case 'report':
      reports.unshift(ev.report);
      if (reports.length > MAX_REPORTS) reports.pop();
      break;
    case 'thanked':
      thanked.add(ev.id);
      break;
  }
}
function write(ev: Ev) {
  fs.appendFileSync(FILE, JSON.stringify(ev) + '\n', { mode: 0o600 });
  apply(ev);
}
if (fs.existsSync(FILE)) {
  for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      apply(JSON.parse(line) as Ev);
    } catch {
      /* skip a torn line */
    }
  }
}

const id = (p: string) => p + crypto.randomBytes(5).toString('hex');
const now = () => new Date().toISOString();

// ---------------- capacity ----------------

/** Seats on sale for a seating: the default counter size unless an admin closed or held back seats. */
export function capFor(date: string, seating: string): number {
  const o = caps.get(key(date, seating));
  return o ? Math.max(0, Math.min(SEATS_PER_SEATING, o.cap)) : SEATS_PER_SEATING;
}
/** cap = null clears the override. 0 closes the seating. */
export function setCap(date: string, seating: Seating, cap: number | null, note?: string) {
  if (!SEATINGS.includes(seating)) throw new Error('bad seating');
  if (cap !== null && (!Number.isInteger(cap) || cap < 0 || cap > SEATS_PER_SEATING)) throw new Error('bad cap');
  write({ type: 'cap', date, seating, cap, note: note?.slice(0, 120), at: now() });
}
export const listCaps = (from: string) =>
  [...caps.entries()]
    .map(([k, v]) => ({ date: k.split('|')[0], seating: k.split('|')[1] as Seating, ...v }))
    .filter((c) => c.date >= from)
    .sort((a, b) => a.date.localeCompare(b.date) || a.seating.localeCompare(b.seating));

// ---------------- agents ----------------

export const agentSettings = (): Record<AgentKey, AgentSetting> => JSON.parse(JSON.stringify(agents));
export const agentEnabled = (a: AgentKey) => agents[a].enabled;
export function setAgent(a: AgentKey, patch: { enabled?: boolean; monthlyCapUsd?: number }) {
  if (!AGENTS.includes(a)) throw new Error('bad agent');
  if (patch.monthlyCapUsd !== undefined && (!Number.isFinite(patch.monthlyCapUsd) || patch.monthlyCapUsd < 0 || patch.monthlyCapUsd > 1000)) throw new Error('bad cap');
  write({ type: 'agent', agent: a, ...patch, at: now() });
}

/** First instant of the venue's current month, as epoch ms (Malaysia has no DST, so the fixed offset is exact). */
const monthStartMs = (t: number) => {
  const ym = new Intl.DateTimeFormat('en-CA', { timeZone: VENUE.timeZone, year: 'numeric', month: '2-digit' }).format(new Date(t));
  return Date.parse(`${ym}-01T00:00:00${VENUE.utcOffset}`);
};
export const monthSpendUsd = (a: AgentKey, t = Date.now()) =>
  runs.filter((r) => r.agent === a && Date.parse(r.at) >= monthStartMs(t)).reduce((n, r) => n + r.costUsd, 0);
/** May this agent act? Switched on, and (for an LLM agent) still under its monthly cap. A cap of 0 means "never spends": allowed. */
export const mayRun = (a: AgentKey, t = Date.now()) => agents[a].enabled && (!LLM_AGENTS.includes(a) || monthSpendUsd(a, t) < agents[a].monthlyCapUsd);
export const LLM_AGENTS: AgentKey[] = ['concierge', 'reporting', 'inquiries'];

export function addRun(r: Omit<Run, 'id' | 'at'>, at = now()): Run {
  const run: Run = { ...r, id: id('run_'), at, summary: r.summary.slice(0, 300) };
  write({ type: 'run', run });
  return run;
}
export const listRuns = (limit = 50, agent?: AgentKey) => [...runs].reverse().filter((r) => !agent || r.agent === agent).slice(0, limit);
export const runsSince = (sinceMs: number) => runs.filter((r) => Date.parse(r.at) >= sinceMs);

// ---------------- VIPs ----------------

export const setVip = (email: string, vip: boolean, note?: string) => write({ type: 'vip', email: email.toLowerCase(), vip, note: note?.slice(0, 200), at: now() });
export const getVip = (email: string) => vips.get(email.toLowerCase());
export const listVips = () => [...vips.entries()].map(([email, v]) => ({ email, ...v }));

// ---------------- drafts and reports ----------------

export function addDraft(d: Omit<Draft, 'id' | 'at' | 'status'>): Draft {
  const draft: Draft = { ...d, id: id('drf_'), at: now(), status: 'pending', subject: d.subject.slice(0, 200), body: d.body.slice(0, 4000) };
  write({ type: 'draft', draft });
  return { ...draft };
}
export const getDraft = (i: string) => (drafts.has(i) ? { ...drafts.get(i)! } : undefined);
export const listDrafts = (status?: Draft['status']) => [...drafts.values()].filter((d) => !status || d.status === status).sort((a, b) => b.at.localeCompare(a.at)).map((d) => ({ ...d }));
export const setDraftStatus = (i: string, status: Draft['status']) => write({ type: 'draft-status', id: i, status, at: now() });

export function addReport(r: Omit<Report, 'id' | 'at'>): Report {
  const report: Report = { ...r, id: id('rep_'), at: now(), title: r.title.slice(0, 160), text: r.text.slice(0, 20_000) };
  write({ type: 'report', report });
  return report;
}
export const listReports = (limit = 30) => reports.slice(0, limit).map((r) => ({ ...r }));
export const getReport = (i: string) => reports.find((r) => r.id === i);

// ---------------- guest-care markers ----------------

export const wasThanked = (reservationId: string) => thanked.has(reservationId);
export const markThanked = (reservationId: string) => write({ type: 'thanked', id: reservationId, at: now() });
