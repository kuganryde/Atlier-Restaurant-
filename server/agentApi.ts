import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, NextFunction, Request, Response } from 'express';
import { SEATINGS, addDays, formatDate, todayLocal } from '../src/shared/booking.ts';
import { VENUE, addressLine } from '../src/shared/venue.ts';
import { COURSES, EXPERIENCE_INFO, SIGNATURES, SOMMELIER } from '../src/shared/siteContent.ts';
import * as store from './store.ts';
import * as admin from './admin.ts';
import { computeStats, previousRange, spendPerGuest } from './reports.ts';
import { guestProfile } from './guests.ts';
import { flagsFor } from './flags.ts';
import { eventBacklog, status as eventStatus, eventsEnabled } from './events.ts';
import { inquiryReplyMail, mailBacklog, send, staffReportMail, thankYouMail } from './mail.ts';
import { WindowCounter, cfgInt, ipKey } from './limits.ts';
import { cleanText } from './agent/guardrails.ts';

// The API n8n (the agents' orchestrator) uses to read the restaurant's state and to act within strict
// limits. Least privilege by construction: agents can read, log, write drafts and send staff reports.
// They cannot create, cancel or move a booking (the engine alone decides seats) and they cannot send
// a guest-facing reply that a person has not approved (only a thank-you after a marked visit).
// Disabled (404) unless AGENT_API_TOKEN is set to 32+ characters.

const sha = (s: string) => crypto.createHash('sha256').update(s).digest();
const tokenOk = (given: string | undefined, want: string | undefined) =>
  !!want && want.length >= 32 && !!given && given.length <= 256 && crypto.timingSafeEqual(sha(given), sha(want));
const bearer = (req: Request) => /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
export const agentApiEnabled = () => (process.env.AGENT_API_TOKEN ?? '').length >= 32;
export const exportEnabled = () => (process.env.AGENT_EXPORT_TOKEN ?? '').length >= 32;

const isDate = (d: unknown): d is string => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; // toISOString throws on an invalid date, so check first
};
const MAX_RANGE_DAYS = 92;

export function registerAgentApi(app: Express) {
  const badAuth = new WindowCounter(cfgInt('AGENT_BAD_AUTH_PER_MIN', 10), 60_000);
  const notify = new WindowCounter(cfgInt('AGENT_NOTIFY_PER_HOUR', 40), 3_600_000, 1);
  const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

  // Everything under /api/agent: invisible when disabled, and a guessing attacker is cut off quickly.
  const gate = (want: () => string | undefined, enabled: () => boolean) => (req: Request, res: Response, next: NextFunction) => {
    if (!enabled()) return res.status(404).json({ error: 'Not found.' });
    const ip = ipKey(req.ip || 'unknown');
    if (badAuth.count(ip) >= badAuth.max) return fail(res, 429, 'Too many failed attempts.');
    if (!tokenOk(bearer(req), want())) {
      badAuth.hit(ip);
      return fail(res, 401, 'Unauthorized.');
    }
    res.setHeader('Cache-Control', 'no-store');
    next();
  };
  const auth = gate(() => process.env.AGENT_API_TOKEN, agentApiEnabled);
  const exportAuth = gate(() => process.env.AGENT_EXPORT_TOKEN, exportEnabled);

  const range = (req: Request, res: Response): { from: string; to: string } | null => {
    const today = todayLocal();
    const from = req.query.from === undefined ? addDays(today, -6) : req.query.from;
    const to = req.query.to === undefined ? today : req.query.to;
    if (!isDate(from) || !isDate(to) || from > to) {
      fail(res, 400, 'from and to must be YYYY-MM-DD dates with from <= to.');
      return null;
    }
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_RANGE_DAYS) {
      fail(res, 400, `Ranges are limited to ${MAX_RANGE_DAYS} days.`);
      return null;
    }
    return { from, to };
  };

  app.get('/api/agent/health', auth, (_req, res) => {
    res.json({
      ok: true,
      time: new Date().toISOString(),
      today: todayLocal(),
      mailBacklog: mailBacklog(),
      events: { enabled: eventsEnabled(), backlog: eventBacklog(), delivered: eventStatus.delivered, failed: eventStatus.failed, lastOkAt: eventStatus.lastOkAt ?? null },
      reservations: store.reservationCount(),
      persistent: !!process.env.DATA_DIR,
    });
  });

  // Which agents may act right now, and how much LLM budget is left. Every workflow asks this first.
  app.get('/api/agent/settings', auth, (_req, res) => {
    const s = admin.agentSettings();
    res.json({
      timezone: VENUE.timeZone,
      spendPerGuestMyr: spendPerGuest(),
      agents: Object.fromEntries(admin.AGENTS.map((a) => [a, { ...s[a], monthSpendUsd: Number(admin.monthSpendUsd(a).toFixed(4)), mayRun: admin.mayRun(a) }])),
    });
  });

  // One service night: the data behind the daily brief. Names and notes, never emails or phone numbers.
  app.get('/api/agent/overview', auth, (req, res) => {
    const date = req.query.date === undefined ? todayLocal() : req.query.date;
    if (!isDate(date)) return fail(res, 400, 'date must be YYYY-MM-DD.');
    const rows = store.reservationsOn(date);
    const av = store.availability(date);
    res.json({
      date,
      label: formatDate(date),
      seatings: SEATINGS.map((seating) => ({
        seating,
        cap: admin.capFor(date, seating),
        seatsLeft: av.find((a) => a.seating === seating)!.seatsLeft,
        bookings: rows
          .filter((r) => r.seating === seating && r.status !== 'cancelled')
          .map((r) => ({ id: r.id, name: r.name, party: r.party, experience: r.experience, notes: r.notes ?? null, staffNote: r.staffNote ?? null, reconfirmed: !!r.reconfirmedAt, attendance: r.attendance ?? null, source: r.source ?? null, flags: flagsFor(r) })),
      })),
      waitlist: store.waitlistOn(date).map((e) => ({ id: e.id, name: e.name, party: e.party, seating: e.seating, status: e.status })),
      cancelledToday: rows.filter((r) => r.status === 'cancelled').length,
    });
  });

  app.get('/api/agent/reservations', auth, (req, res) => {
    const r = range(req, res);
    if (!r) return;
    // Clamp to 1..2000: a negative limit would make slice() drop rows from the end instead of capping.
    const asked = Math.trunc(Number(req.query.limit));
    const limit = Number.isFinite(asked) && asked >= 1 ? Math.min(2000, asked) : 2000;
    res.json({
      from: r.from,
      to: r.to,
      reservations: store.reservationsBetween(r.from, r.to).slice(0, limit).map((x) => ({
        id: x.id, date: x.date, seating: x.seating, party: x.party, experience: x.experience, status: x.status ?? 'active', source: x.source ?? null,
        attendance: x.attendance ?? null, createdAt: x.createdAt, reconfirmed: !!x.reconfirmedAt, cancelledBy: x.cancelledBy ?? null, thanked: admin.wasThanked(x.id), flags: flagsFor(x),
      })),
    });
  });

  // Aggregates, with the previous equal period alongside for comparisons.
  app.get('/api/agent/stats', auth, (req, res) => {
    const r = range(req, res);
    if (!r) return;
    const today = todayLocal();
    const prev = previousRange(r.from, r.to);
    res.json({ current: computeStats(r.from, r.to, today), previous: computeStats(prev.from, prev.to, today) });
  });

  app.get('/api/agent/guest', auth, (req, res) => {
    const email = cleanText(req.query.email, 320).toLowerCase();
    const g = email && guestProfile(email);
    if (!g) return fail(res, 404, 'No such guest.');
    res.json(g);
  });

  // Facts to ground a drafted reply, so the model never invents policies or dishes.
  app.get('/api/agent/site-facts', auth, (_req, res) => {
    res.json({
      name: VENUE.name,
      tagline: VENUE.tagline,
      address: `${addressLine()}, ${VENUE.country}`,
      hours: VENUE.hours,
      seatings: SEATINGS,
      counterSeats: 14,
      reservationsEmail: VENUE.email,
      experiences: EXPERIENCE_INFO,
      signatures: SIGNATURES,
      sommelier: SOMMELIER,
      courses: COURSES.map((c) => ({ n: c.n, name: c.name, region: c.region, tags: c.tags })),
      policies: 'Seats are held for guests who reconfirm 48 hours ahead; unconfirmed seats are released 24 hours before service. Vegetarian, vegan and allergen-aware menus are available on request. No prices or guarantees should be quoted by email.',
    });
  });

  app.get('/api/agent/inquiries', auth, (_req, res) => {
    const drafted = new Set(admin.listDrafts().map((d) => d.inquiryId));
    res.json({ inquiries: store.listInquiries(50).map((i) => ({ id: i.id, createdAt: i.createdAt, drafted: drafted.has(i.id), preview: i.message.slice(0, 120) })) });
  });
  app.get('/api/agent/inquiries/:id', auth, (req, res) => {
    const i = store.getInquiry(String(req.params.id));
    return i ? res.json(i) : fail(res, 404, 'No such enquiry.');
  });

  // ---- writes: the only things an agent may do ----

  app.post('/api/agent/notify', auth, (req, res) => {
    const subject = cleanText(req.body?.subject, 150);
    const text = String(req.body?.text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, 8000);
    if (!subject || !text) return fail(res, 422, 'subject and text are required.');
    if (!notify.hit('*').ok) return fail(res, 429, 'Notification budget for this hour is used up.');
    const key = typeof req.body?.key === 'string' ? cleanText(req.body.key, 80) : undefined;
    void send(staffReportMail(subject, text, key));
    // Subject is caller-supplied: log its size only, never its text (log injection, and it may carry guest names).
    console.log(`[agent] staff report queued (${subject.length} chars)`);
    res.status(202).json({ queued: true });
  });

  app.post('/api/agent/reports', auth, (req, res) => {
    const title = cleanText(req.body?.title, 160);
    const text = String(req.body?.text ?? '').trim();
    if (!title || !text) return fail(res, 422, 'title and text are required.');
    const rep = admin.addReport({ kind: cleanText(req.body?.kind, 30) || 'report', period: cleanText(req.body?.period, 60), title, text });
    res.status(201).json({ id: rep.id });
  });

  app.post('/api/agent/runs', auth, (req, res) => {
    const b = req.body ?? {};
    const agent = String(b.agent) as admin.AgentKey;
    const status = String(b.status);
    const n = (v: unknown, max: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= max ? Number(v) : NaN);
    const tokensIn = n(b.tokensIn ?? 0, 5_000_000), tokensOut = n(b.tokensOut ?? 0, 5_000_000), costUsd = n(b.costUsd ?? 0, 5), durationMs = n(b.durationMs ?? 0, 3_600_000);
    if (!admin.AGENTS.includes(agent) || !['ok', 'error', 'skipped'].includes(status) || [tokensIn, tokensOut, costUsd, durationMs].some(Number.isNaN)) return fail(res, 422, 'Invalid run record.');
    const run = admin.addRun({ agent, status: status as 'ok', summary: cleanText(b.summary, 300), tokensIn, tokensOut, costUsd, durationMs });
    console.log(`[agent] run ${agent} ${status} ${costUsd ? '$' + costUsd : ''}`.trim());
    res.status(201).json({ id: run.id });
  });

  // An agent proposes a reply to an enquiry. Nothing reaches the guest until a person approves it.
  app.post('/api/agent/drafts', auth, (req, res) => {
    const b = req.body ?? {};
    const inq = store.getInquiry(String(b.inquiryId ?? ''));
    const subject = cleanText(b.subject, 200);
    const body = String(b.body ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim();
    if (!inq) return fail(res, 404, 'No such enquiry.');
    if (!subject || body.length < 20) return fail(res, 422, 'subject and a body of at least 20 characters are required.');
    if (admin.listDrafts('pending').some((d) => d.inquiryId === inq.id)) return fail(res, 409, 'A draft is already waiting for this enquiry.');
    const d = admin.addDraft({ kind: 'inquiry-reply', inquiryId: inq.id, category: cleanText(b.category, 40) || 'general', subject, body });
    res.status(201).json({ id: d.id, status: d.status });
  });

  // The one guest-facing action an agent may take on its own: a single thank-you after a visit that
  // staff marked as attended.
  app.post('/api/agent/guest-care/thanks', auth, (req, res) => {
    if (!admin.mayRun('guestCare')) return res.json({ sent: false, reason: 'agent_off' });
    const r = store.getReservation(String(req.body?.reservationId ?? ''));
    if (!r) return fail(res, 404, 'No such reservation.');
    if (r.status === 'cancelled' || r.attendance !== 'arrived') return res.json({ sent: false, reason: 'not_attended' });
    if (admin.wasThanked(r.id)) return res.json({ sent: false, reason: 'already_thanked' });
    admin.markThanked(r.id);
    void send(thankYouMail(r, process.env.REVIEW_URL));
    res.json({ sent: true });
  });

  // Full data bundle for off-site backup. Its own, separate token.
  app.get('/api/agent/export', exportAuth, (_req, res) => {
    const dir = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
    const files: Record<string, string> = {};
    for (const f of ['reservations.jsonl', 'reservation-events.jsonl', 'waitlist.jsonl', 'newsletter.jsonl', 'inquiries.jsonl', 'admin.jsonl']) {
      const p = path.join(dir, f);
      files[f] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    }
    const digest = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex');
    res.json({ exportedAt: new Date().toISOString(), sha256: digest, files });
  });
}
