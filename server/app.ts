import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import {
  MAX_ADVANCE_DAYS,
  addDays,
  isOpenDay,
  todayLocal,
  validateEmail,
  validateReservation,
} from '../src/shared/booking.ts';
import * as store from './store.ts';
import { VENUE } from '../src/shared/venue.ts';
import { emit } from './events.ts';
import { bookingLinks } from './bookingLinks.ts';
import { allowedOrigins, appUrl } from './env.ts';
import { createReservation } from './bookingService.ts';
import { joinWaitlist } from './bookingActions.ts';
import { registerPages } from './pages.ts';
import { registerStaff } from './staff.ts';
import { registerLegal } from './legal.ts';
import { registerAgentApi } from './agentApi.ts';
import { AiUnavailable, runAgent, type ChatTurn } from './agent/agent.ts';
import { aiEnabled } from './agent/deepseek.ts';
import { cleanText } from './agent/guardrails.ts';
import { chatAdmit, chatPrecheck } from './agent/abuse.ts';
import { issueChatPass, requireChatPass, requireHuman, turnstileSiteKey } from './humanCheck.ts';
import { globalLimit, loadShed, rateLimit, cfgInt } from './limits.ts';
import { inquiryMail, newsletterConfirmMail, newsletterMail, reservationMails, send } from './mail.ts';
import { confirmPage, confirmSubscribePage, confirmSubscribeUrl, donePage, invalidConfirmPage, invalidPage, subscribedPage, unsubscribeUrl, verifyConfirmToken, verifyToken } from './unsubscribe.ts';

function securityHeaders(isProd: boolean) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      // No inline scripts are used; styles need 'unsafe-inline' for Tailwind-in-JS style attributes.
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' https://challenges.cloudflare.com",
          "style-src 'self' 'unsafe-inline'",
          // data: because Vite inlines very small font files (a few kB) into the stylesheet.
          "font-src 'self' data:",
          "img-src 'self' data:",
          "connect-src 'self' https://challenges.cloudflare.com",
          'frame-src https://challenges.cloudflare.com',
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; '),
      );
    }
    next();
  };
}

/** Chat history from the browser is untrusted: roles whitelisted, text cleaned and capped. */
function sanitiseTurns(raw: unknown): ChatTurn[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const turns = raw.slice(-12).map((m): ChatTurn => {
    const o = (m ?? {}) as Record<string, unknown>;
    return { role: o.role === 'user' ? 'user' : 'assistant', content: cleanText(o.content, 1000) };
  });
  if (turns.some((t) => !t.content) || turns[turns.length - 1].role !== 'user') return null;
  return turns;
}

export function createApp({ isProd = false }: { isProd?: boolean } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Hops between the internet and this app: 1 on Render alone, 2 once Cloudflare proxies in front of Render.
  // Wrong values break every per-address limit (all visitors would share one address).
  app.set('trust proxy', cfgInt('TRUST_PROXY_HOPS', 1));
  // Shed load first: past this many in-flight requests we answer 503 immediately instead of queueing.
  app.use(loadShed(cfgInt('MAX_IN_FLIGHT', 400)));
  app.use(securityHeaders(isProd));
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '8kb' }));

  // Every /api call: generous per-IP ceiling against floods; stricter route limits below.
  // The website may be hosted elsewhere (Vercel) and call this API from the browser. Only the exact origins in
  // SITE_URL / ALLOWED_ORIGINS are answered; no cookies are ever involved, so credentials stay off.
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins().includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Chat-Pass');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return void res.status(204).end();
    next();
  });
  app.use('/api', rateLimit([240, 60_000]));

  const reservationLimits: RequestHandler[] = [
    // One shared budget for the whole site protects the email provider and disk during a stampede.
    globalLimit(cfgInt('BOOKINGS_PER_MIN', 600), 60_000, 'Reservations are very busy right now. Please try again in a minute.'),
    rateLimit([8, 60_000], [30, 3_600_000]),
    // Last, so floods are cut off by the limits before we spend a call on Cloudflare.
    requireHuman,
  ];
  const chatLimits: RequestHandler[] = [
    // Wrong origin or a blocked address is turned away before it can spend any shared budget.
    chatPrecheck,
    // Not verified as human yet: 401 (cheap) before any rate-limit or AI budget is touched.
    requireChatPass,
    globalLimit(cfgInt('AI_CHATS_PER_HOUR', 3000), 3_600_000, 'The concierge is very busy right now. Please use the booking form or try again shortly.'),
    rateLimit([12, 60_000], [120, 3_600_000]),
    // Per-address daily cap, repeated-message flood guard and the in-flight ceiling.
    chatAdmit,
  ];

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // RFC 9116: where security researchers should report a problem. Served by the app (static serving skips dot-folders).
  app.get('/.well-known/security.txt', (_req, res) => {
    const contact = process.env.SECURITY_CONTACT || process.env.MAIL_TO_RESERVATIONS || VENUE.email;
    const expires = new Date(Date.now() + 365 * 24 * 3600_000).toISOString();
    res.type('text/plain; charset=utf-8').send(`Contact: ${contact.includes(':') ? contact : `mailto:${contact}`}\nExpires: ${expires}\nPreferred-Languages: en\nCanonical: ${appUrl()}/.well-known/security.txt\n`);
  });

  // Public client settings (read at runtime, so keys can change without a rebuild).
  app.get('/api/config', (_req, res) => res.json({ turnstileSiteKey: turnstileSiteKey() }));

  // One human check opens the chat for a while, so the conversation is not interrupted on every message.
  app.post('/api/chat/pass', rateLimit([6, 60_000], [30, 3_600_000]), requireHuman, (req, res) => res.json(issueChatPass(req.ip || '')));

  // Seats left per seating for a date.
  app.get('/api/availability', rateLimit([60, 60_000]), (req, res) => {
    const date = String(req.query.date ?? '');
    const today = todayLocal();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || date > addDays(today, MAX_ADVANCE_DAYS) || !isOpenDay(date)) {
      return res.status(400).json({ error: 'Choose an open date within the booking window.' });
    }
    res.json({ date, seatings: store.availability(date) });
  });

  app.post('/api/reservations', reservationLimits, async (req: Request, res: Response) => {
    // Honeypot: real guests never fill this hidden field. Pretend success to bots.
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) {
      return res.status(201).json({ id: 'AO-00000000' });
    }
    const out = await createReservation(req.body, 'form');
    if (out.ok) return res.status(201).json({ id: out.record.id, links: bookingLinks(out.record) });
    if (out.status === 503) res.setHeader('Retry-After', '5');
    res.status(out.status).json({ error: out.message, ...(out.fields ? { fields: out.fields } : {}) });
  });

  app.post('/api/waitlist', reservationLimits, async (req: Request, res: Response) => {
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) return res.status(201).json({ id: 'WL-00000000', position: 1 });
    const out = await joinWaitlist(req.body);
    if (out.ok) return res.status(201).json({ id: out.id, position: out.position });
    res.status(out.status).json({ error: out.message, ...(out.fields ? { fields: out.fields } : {}) });
  });

  // Self-service pages linked from emails: manage a booking, claim a waitlist seat.
  registerPages(app, rateLimit([40, 60_000]));
  // Staff dashboard: password-gated, disabled entirely unless STAFF_PASSWORD is set.
  // Dashboard pages and actions are behind a session, but still cap per-IP request volume so a stolen
  // or scripted session cannot hammer the JSONL store. Generous enough for a busy service night.
  app.use('/staff', rateLimit([120, 60_000], [2000, 3_600_000]));
  registerStaff(app);
  // The API n8n uses. Disabled (404) unless AGENT_API_TOKEN is set.
  registerAgentApi(app);
  registerLegal(app, rateLimit([60, 60_000]));

  app.post('/api/newsletter', rateLimit([6, 60_000], [20, 3_600_000]), requireHuman, async (req, res) => {
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) return res.status(201).json({ ok: true });
    const email = validateEmail(req.body?.email);
    if (!email) return res.status(422).json({ error: 'Enter a valid email address.' });
    try {
      // Double opt-in: nothing is subscribed until the owner of the address clicks the emailed link.
      const { send: needed } = await store.requestSubscribe(email);
      if (needed) void send(newsletterConfirmMail(email, confirmSubscribeUrl(email)));
      // Same response whether new or existing: avoids leaking who is subscribed.
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('newsletter failed', err);
      res.status(500).json({ error: 'Could not subscribe right now. Please try again later.' });
    }
  });

  // Confirm a subscription: GET only shows a button (mail scanners prefetch links), POST subscribes.
  app.get('/newsletter/confirm', rateLimit([30, 60_000]), (req, res) => {
    const e = String(req.query.e ?? '').toLowerCase();
    const t = String(req.query.t ?? '');
    const ok = verifyConfirmToken(e, t);
    res.type('html').status(ok ? 200 : 400).send(ok ? confirmSubscribePage(e, t) : invalidConfirmPage());
  });
  app.post('/newsletter/confirm', rateLimit([30, 60_000]), async (req, res) => {
    const e = String(req.body?.e ?? '').toLowerCase();
    const t = String(req.body?.t ?? '');
    if (!verifyConfirmToken(e, t)) return res.type('html').status(400).send(invalidConfirmPage());
    try {
      const { created } = await store.subscribe(e);
      if (created) {
        void send(newsletterMail(e, unsubscribeUrl(e))); // welcome only on the first confirmation
        emit('newsletter.confirmed', {});
      }
      res.type('html').send(subscribedPage());
    } catch (err) {
      console.error('confirm failed', err);
      res.status(500).type('html').send(invalidConfirmPage());
    }
  });

  // Unsubscribe: GET shows a confirm page, POST performs it (also serves RFC 8058 one-click from mail clients).
  app.get('/unsubscribe', rateLimit([30, 60_000]), (req, res) => {
    const e = String(req.query.e ?? '').toLowerCase();
    const t = String(req.query.t ?? '');
    res.type('html').status(verifyToken(e, t) ? 200 : 400).send(verifyToken(e, t) ? confirmPage(e, t) : invalidPage());
  });
  app.post('/unsubscribe', rateLimit([30, 60_000]), async (req, res) => {
    const e = String(req.body?.e ?? req.query.e ?? '').toLowerCase();
    const t = String(req.body?.t ?? req.query.t ?? '');
    if (!verifyToken(e, t)) return res.type('html').status(400).send(invalidPage());
    try {
      await store.unsubscribe(e);
      res.type('html').send(donePage());
    } catch (err) {
      console.error('unsubscribe failed', err);
      res.status(500).type('html').send(invalidPage());
    }
  });

  app.post('/api/inquiries', rateLimit([4, 60_000], [20, 3_600_000]), requireHuman, async (req, res) => {
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) return res.status(201).json({ ok: true });
    const name = String(req.body?.name ?? '').trim().slice(0, 80);
    const email = validateEmail(req.body?.email);
    const message = String(req.body?.message ?? '').trim().slice(0, 1000);
    if (name.length < 2 || !email || message.length < 10) {
      return res.status(422).json({ error: 'Please add your name, a valid email and a short message.' });
    }
    try {
      const inq = await store.addInquiry({ name, email, message });
      emit('inquiry.received', { id: inq.id });
      void send(inquiryMail({ name, email, message }));
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('inquiry failed', err);
      res.status(500).json({ error: 'Could not send your enquiry. Please email events@atelierochre.com.' });
    }
  });

  app.post('/api/chat', chatLimits, async (req: Request, res: Response) => {
    const turns = sanitiseTurns(req.body?.messages);
    if (!turns) return res.status(400).json({ error: 'Send a message to the concierge.' });
    if (!aiEnabled()) {
      return res.status(503).json({ error: 'The concierge is offline. Please use the booking form or email reservations@atelierochre.com.' });
    }
    const pending = typeof req.body?.pending === 'string' ? req.body.pending.slice(0, 2000) : null;
    try {
      res.json(await runAgent(turns, pending, req.ip || 'unknown'));
    } catch (err) {
      if (!(err instanceof AiUnavailable)) console.error('chat failed', err instanceof Error ? err.message : err);
      // Graceful degradation: the site and the booking form keep working when the AI does not.
      res.status(503).json({ error: 'The concierge is resting for a moment. Please use the booking form, or try again shortly.' });
    }
  });

  // Unknown API routes must not fall through to the SPA.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  return app;
}
