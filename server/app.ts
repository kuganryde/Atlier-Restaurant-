import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  MAX_ADVANCE_DAYS,
  addDays,
  isOpenDay,
  todayLocal,
  validateEmail,
  validateReservation,
} from '../src/shared/booking.ts';
import { VENUE, addressLine } from '../src/shared/venue.ts';
import * as store from './store.ts';
import { inquiryMail, newsletterMail, reservationMails, send } from './mail.ts';
import { confirmPage, donePage, invalidPage, unsubscribeUrl, verifyToken } from './unsubscribe.ts';

/** Tiny fixed-window limiter per IP. Use a shared store (Redis) if you scale past one instance. */
function rateLimit(max: number, windowMs = 60_000) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs });
    else if (++h.n > max) {
      res.setHeader('Retry-After', String(Math.ceil((h.reset - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    }
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    next();
  };
}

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
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com",
          "img-src 'self' data:",
          "connect-src 'self'",
          "frame-ancestors 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; '),
      );
    }
    next();
  };
}

const CONCIERGE_PROMPT = `You are the concierge of Atelier Ochre, a modern Indian fine-dining restaurant: contemporary technique applied to India's regional cuisines, with artisan produce, stone-ground spices, a clay-oven hearth and living fermentation.
Known facts (do not invent anything beyond these; if unsure, say so and point the guest to reservations@atelierochre.com):
- Address: ${addressLine()}, ${VENUE.country}.${VENUE.phone ? ` Phone ${VENUE.phone}.` : ''} Times are Malaysia time (${VENUE.timeZoneLabel}).
- Service: Wednesday to Sunday, dinner 17:30 to 23:30 (seatings 17:30 and 20:45). Closed Monday and Tuesday.
- 14 counter seats around the hearth. Bookings open up to 60 days ahead.
- Experiences: the 11-Course Signature Tasting, the 11-Course Vegetarian Tasting and the Cellar Reserve Pairing. Vegetarian, vegan and allergen-aware menus are available on request; never promise allergen safety.
- The menu is a journey through regional Indian kitchens (Konkan, Mumbai, Awadh, Chettinad, Lucknow, Karnataka, Kerala, Punjab, Delhi, Rajasthan, Kolkata) and changes with the season.
- Private dining and group buyouts: events@atelierochre.com.
- Head Sommelier: Jean-Laurent Morel. Current sommelier's selection: 2018 vintage 'La Saignée' (crushed flint, smoked plum, dried rowanberry).
Do not quote prices, confirm bookings or promise allergen safety; direct guests to the booking form or the team for those.
Be warm, concise (under 120 words) and plain-spoken.`;

interface ChatMsg {
  role: 'user' | 'model';
  content: string;
}

function sanitiseMessages(raw: unknown): ChatMsg[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const msgs = raw.slice(-12).map((m) => {
    const o = (m ?? {}) as Record<string, unknown>;
    return {
      role: o.role === 'user' ? ('user' as const) : ('model' as const),
      content: typeof o.content === 'string' ? o.content.slice(0, 1000) : '',
    };
  });
  if (msgs.some((m) => !m.content.trim()) || msgs[msgs.length - 1].role !== 'user') return null;
  return msgs;
}

export function createApp({ isProd = false }: { isProd?: boolean } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders(isProd));
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '2kb' }));

  const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  // Seats left per seating for a date.
  app.get('/api/availability', rateLimit(60), (req, res) => {
    const date = String(req.query.date ?? '');
    const today = todayLocal();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || date > addDays(today, MAX_ADVANCE_DAYS) || !isOpenDay(date)) {
      return res.status(400).json({ error: 'Choose an open date within the booking window.' });
    }
    res.json({ date, seatings: store.availability(date) });
  });

  app.post('/api/reservations', rateLimit(8), async (req, res) => {
    // Honeypot: real guests never fill this hidden field. Pretend success to bots.
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) {
      return res.status(201).json({ id: 'AO-00000000' });
    }
    const v = validateReservation(req.body);
    if (!v.ok) return res.status(422).json({ error: 'Please check the highlighted fields.', fields: v.errors });
    try {
      const result = await store.book(v.value);
      if (!result.ok) {
        return res.status(409).json({
          error:
            result.seatsLeft > 0
              ? `Only ${result.seatsLeft} seat${result.seatsLeft === 1 ? '' : 's'} left at that seating.`
              : 'That seating is fully booked. Please choose another.',
        });
      }
      // Best-effort email; the booking is already stored, so never await or fail on it.
      for (const m of reservationMails(result.record)) void send(m);
      console.log(`[reservation] ${result.record.id} ${result.record.date} ${result.record.seating} x${result.record.party}`);
      res.status(201).json({ id: result.record.id });
    } catch (err) {
      console.error('reservation failed', err);
      res.status(500).json({ error: 'We could not save your reservation. Please email reservations@atelierochre.com.' });
    }
  });

  app.post('/api/newsletter', rateLimit(6), async (req, res) => {
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) return res.status(201).json({ ok: true });
    const email = validateEmail(req.body?.email);
    if (!email) return res.status(422).json({ error: 'Enter a valid email address.' });
    try {
      const { created } = await store.subscribe(email);
      if (created) void send(newsletterMail(email, unsubscribeUrl(email))); // only first signup, so the form can't be used to spam an address
      // Same response whether new or existing: avoids leaking who is subscribed.
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('newsletter failed', err);
      res.status(500).json({ error: 'Could not subscribe right now. Please try again later.' });
    }
  });

  // Unsubscribe: GET shows a confirm page, POST performs it (also serves RFC 8058 one-click from mail clients).
  app.get('/unsubscribe', rateLimit(30), (req, res) => {
    const e = String(req.query.e ?? '').toLowerCase();
    const t = String(req.query.t ?? '');
    res.type('html').status(verifyToken(e, t) ? 200 : 400).send(verifyToken(e, t) ? confirmPage(e, t) : invalidPage());
  });
  app.post('/unsubscribe', rateLimit(30), async (req, res) => {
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

  app.post('/api/inquiries', rateLimit(4), async (req, res) => {
    if (req.body && typeof req.body.website === 'string' && req.body.website.trim()) return res.status(201).json({ ok: true });
    const name = String(req.body?.name ?? '').trim().slice(0, 80);
    const email = validateEmail(req.body?.email);
    const message = String(req.body?.message ?? '').trim().slice(0, 1000);
    if (name.length < 2 || !email || message.length < 10) {
      return res.status(422).json({ error: 'Please add your name, a valid email and a short message.' });
    }
    try {
      await store.addInquiry({ name, email, message });
      void send(inquiryMail({ name, email, message }));
      res.status(201).json({ ok: true });
    } catch (err) {
      console.error('inquiry failed', err);
      res.status(500).json({ error: 'Could not send your enquiry. Please email events@atelierochre.com.' });
    }
  });

  app.post('/api/chat', rateLimit(15), async (req, res) => {
    const messages = sanitiseMessages(req.body?.messages);
    if (!messages) return res.status(400).json({ error: 'Send a message to the concierge.' });
    if (!ai) {
      return res.status(503).json({ error: 'The concierge is offline. Please email reservations@atelierochre.com.' });
    }
    try {
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        contents: messages.map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
        config: { systemInstruction: CONCIERGE_PROMPT, maxOutputTokens: 400 },
      });
      res.json({ text: response.text || '' });
    } catch (err) {
      console.error('chat failed', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'The concierge could not answer just now. Please try again.' });
    }
  });

  // Unknown API routes must not fall through to the SPA.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  return app;
}
