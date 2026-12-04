# Atelier Ochre

Landing page and booking backend for Atelier Ochre (React 19, Vite, Tailwind v4, GSAP, Express).

```bash
npm install
npm run dev      # Vite + API on http://localhost:3000
npm run lint     # tsc --noEmit
npm test         # validation + API tests (node:test via tsx)
npm run build && npm start   # production server (serves dist/ + API, strict CSP)
```

## What is functional
- `GET /api/availability?date=` seats left per seating (14 counter seats; seatings 17:30 and 20:45; Wed to Sun; up to 60 days ahead).
- `POST /api/reservations` validates, checks capacity atomically and stores the booking; returns a reference (`AO-XXXXXXXX`).
- `POST /api/newsletter`, `POST /api/inquiries` (private dining), `POST /api/chat` (DeepSeek concierge; needs `DEEPSEEK_API_KEY`, otherwise reports offline and the booking form keeps working).
- Data is stored as JSONL in `DATA_DIR` (default `./data`, git-ignored). Single instance only; swap `server/store.ts` for a database to scale out.
- **Persistence on Render (only if you host the API there instead of a VPS):** the container filesystem is wiped on every deploy and restart, so production needs a persistent disk. Render > service > Settings: set the instance type to a paid plan, add a Disk (mount path `/var/data`), then set the environment variable `DATA_DIR=/var/data` and redeploy. Set `DATA_DIR` only after the disk exists. A disk-backed service runs a single instance and deploys with a short restart.
- Validation rules live in `src/shared/booking.ts` and are shared by browser and server.

## Before launch
- Venue details (address, hours, time zone, phone) live in `src/shared/venue.ts` and feed the footer, emails and concierge. The Kuala Lumpur street address there is a placeholder: replace it with the real premises and add the phone number. Also update the static JSON-LD block in `index.html` to match.
- Email (Resend): set `RESEND_API_KEY` and `MAIL_FROM`, and verify the sending domain in Resend. Guests get a confirmation, staff get a copy, new subscribers get a welcome, enquiries go to `MAIL_TO_EVENTS`. Without a key nothing is sent and bookings still succeed.
- Newsletter emails carry a signed one-click unsubscribe link (`List-Unsubscribe` headers + a confirm page at `/unsubscribe`). Set `UNSUBSCRIBE_SECRET` and `APP_URL` in production.
- Replace `public/images/*` (cropped from the design comps) with real photography; replace the placeholder guest quotes in `src/sections/Cellar.tsx`.
- Add real Privacy / Terms / Accessibility pages and confirm the Instagram and press addresses.
- Static hosts (Netlify/Vercel SPA-only) will not run the API; deploy the Node server or the included `Dockerfile`.

## High demand and the AI concierge

**Surviving a stampede.** Seat checks are O(1) against an in-memory index rebuilt from the durable file at startup, writes are serialised so two guests can never take the same seat, and the backlog is bounded. Defences, outermost first (all env-tunable):

| Layer | Default | Effect |
| --- | --- | --- |
| In-flight cap (`MAX_IN_FLIGHT`) | 400 | past it: instant `503` + `Retry-After` instead of queueing until memory collapses |
| Per-IP API ceiling | 240/min | `429` |
| Reservations: per IP | 8/min, 30/hour | `429` |
| Reservations: whole site (`BOOKINGS_PER_MIN`) | 600/min | protects disk and the email provider during a launch rush |
| Write backlog (`BOOKING_MAX_PENDING`) | 500 | `503` when the queue is full |
| Per guest email (`BOOKING_MAX_PER_EMAIL_DAY`) | 3 per 24h, 1 per seating | stops one person hoarding seats |
| Outbound email | 2/sec (`MAIL_RATE_PER_SEC`), 5000 queued | retried with backoff on `429`/`5xx`, idempotency keys prevent duplicate emails |

`scripts/loadtest.ts <url> <requests> <concurrency>` simulates thousands of distinct guests. Run on a small container: 3000 attempts at 500 concurrency finished in under 2s with 14 seats sold, none oversold, the server staying responsive.

**The DeepSeek concierge** (`server/agent/`) is a tool-calling agent grounded in the website content (`src/shared/siteContent.ts`, `venue.ts`): it answers menu and hours questions via tools, checks live availability, suggests alternatives when a night is closed or full, and can complete a booking and send the confirmation email through the same path as the form. Guardrails:
- A booking needs explicit consent, then a two-step flow: `prepare_reservation` returns a signed, expiring, single-use token and a summary; `confirm_reservation` works only on a **later** guest turn, only if that message is a clear yes, and only with a valid token. The model cannot supply or forge the token.
- Every tool argument is re-validated server-side (dates, seatings, party size, email, closed days, capacity) exactly like the form.
- Caps: 12 messages x 1000 chars per request, 5 model steps, 3 tool calls per step, 12 chats/min and 120/hour per IP, a site-wide hourly budget (`AI_CHATS_PER_HOUR`), 3 AI bookings per IP per day, 120 per hour overall.
- Obvious prompt-injection attempts are refused without calling the model; replies are stripped of HTML, foreign links and secret-shaped strings; logs never contain message text or guest details.
- If DeepSeek is slow or failing, a circuit breaker stops calling it for a minute and the chat degrades to "use the booking form".
- Set `DEEPSEEK_API_KEY` (optionally `DEEPSEEK_MODEL`, default `deepseek-chat`). **Privacy:** guest names and emails shared in chat are processed by DeepSeek, a third-party provider; the chat says so, and the privacy policy must too.
- **Self-hosted model (optional).** Set `OLLAMA_BASE_URL` (and `OLLAMA_MODEL`, default `qwen2.5:3b`) to run the concierge on your own Ollama. `AI_PROVIDER=auto` (default) uses DeepSeek and falls back to Ollama if DeepSeek fails; `AI_PROVIDER=ollama` keeps chats on your server. It never falls back from Ollama to DeepSeek, so choosing local keeps chats local. With a small local model the concierge offers only the tools that fit the guest's message.
- **Existing bookings in chat.** Guests can look up, reconfirm, change or cancel a booking by giving its reference and email (both must match), and leave a private dining enquiry. Wrong reference/email pairs are capped per IP (`AI_LOOKUP_MISSES_PER_IP_HOUR`, default 5) and count as abuse strikes, so the chat cannot be used to guess references. Changes follow the manage-page rules: nothing once service has begun.

## Keeping every seat full (self-service, reminders, waitlist)

- **Manage my booking.** The confirmation email links to a signed page (`/booking?id=..&t=..`) where the guest can reconfirm, change date/seating/party (with live seats-left per night) or cancel. A GET only shows the page; every action is a POST carrying the signed token. A calendar file (`.ics`, 20:45 MYT is converted to UTC correctly) and an "Add to Google Calendar" link are included. Changes stop once a seating has started.
- **Reminders** (`server/bookingActions.ts` `tick`, run every 30s, idempotent across restarts because each send is recorded as an event): 48h before, ask the guest to reconfirm by T-24h; a final nudge at T-30h; at T-24h an unconfirmed seat is released (disable with `AUTO_RELEASE_UNCONFIRMED=false`); a day-of reminder 4h before. A booking made inside the 48h window needs no reconfirmation.
- **Waitlist.** When a night is full the booking dialog (and the concierge, via `join_waitlist`) offers the waitlist ("either seating" allowed). When seats open (cancel, change, auto-release, declined or expired offer) they go to the first waiting guests whose party fits, and **are held** for `WAITLIST_OFFER_MIN` minutes (default 30): nobody else can book them meanwhile. The guest claims them from the emailed link, which becomes a normal booking; if they decline or ignore it, the next guest is offered the seats.
- Booking changes are appended to `reservation-events.jsonl` and the waitlist to `waitlist.jsonl` in `DATA_DIR`. Signed links use `UNSUBSCRIBE_SECRET`; set it in production or links die on restart.

## Staff dashboard (`/staff`)

Set `STAFF_PASSWORD` (12+ characters) in the environment to switch it on. Without it, `/staff` returns 404, so a forgotten variable can never expose an open admin page. Rotating the password signs everyone out.

- **Service view per night:** covers, seats left per seating, who is unconfirmed, dietary flags (from guest notes), staff notes, waitlist with live offers, and a 10-night outlook.
- **Actions:** mark arrived or no-show (with undo), private staff notes, cancel on a guest's behalf (guest is emailed and the waitlist is offered the seats), and add phone or walk-in bookings through the same capacity rules as the website.
- **Last 30 days:** covers, marked arrivals and no-shows, and seats auto-released, the numbers that show what the system is saving.
- **CSV export** per night (formula-injection safe) and a print-friendly layout.
- **Daily service brief:** emailed to `MAIL_TO_RESERVATIONS` each service day from `STAFF_BRIEF_HOUR` (default 10:00 venue time), once per day.
- **Security:** signed HttpOnly SameSite=Strict session cookie (12h, `Secure` in production), CSRF token on every action, constant-time password check, per-address and global sign-in limits, `no-store` and `noindex` headers, all guest text escaped. Attendance and notes are events in the same append-only log, so they survive restarts like everything else.

## Indian craft elements and the menu book

- **Motifs** (`src/components/motifs.tsx`): original SVGs, not borrowed artwork: lotus (padma) mandala, jali lattice, paisley, a torana-style border band, a kolam-style divider, and about 30 line-drawn spice icons. All are decorative, take colour from `currentColor`, and add no network requests.
- **Traditions section** (`src/sections/Traditions.tsx`): *Atithi devo bhava*, the six tastes (shad rasa), an interactive masala dabba (seven spices) and six cooking disciplines (tadka, dum, tandoor, sil-batta, bhuna, ghee). Content lives in `src/shared/siteContent.ts`.
- **Menu book** (`src/components/MenuBook.tsx`): the eleven courses as a 3D page-turning book (two pages on wide screens, one on phones). Arrow keys, buttons, course chips and swipe all turn pages; reduced-motion users get the pages without the turn; a "Read as a list" toggle gives the plain version. Dishes, spices and tastes are a draft that needs chef sign-off, and the Devanagari should be read once by a native speaker before launch.

## Concierge abuse and cost controls

Every chat request passes these layers in order (tunable in `.env.example`):

1. **Origin check:** a browser request from another website is refused with 403.
2. **Temporary block:** an address that makes repeated prompt-injection attempts is blocked for an hour, and is turned away before it can spend any shared budget.
3. **Rate limits:** 12 chats a minute and 120 an hour per address, and a site-wide hourly ceiling.
4. **Per-address daily cap, repeat-message guard and in-flight ceiling:** 80 chats a day per address, 4 identical messages per 10 minutes, and at most 25 chats at once (extras get a 503 with `Retry-After`, never a queue).
5. **Hard daily provider cap:** `AI_CALLS_PER_DAY` limits real DeepSeek requests (one chat can use several). When it runs out the chat falls back to the booking form instead of running up a bill.

IPv6 clients are counted per /64 so rotating addresses within a prefix does not help. Input is also bounded: 12 turns, 1,000 characters per message, 600 output tokens, a 20 s provider timeout, and a circuit breaker when the provider is failing. Booking and waitlist actions have their own per-address and site-wide limits.

## Protection from bots and malicious traffic

- **Human check (Cloudflare Turnstile, free):** on the booking, waitlist, newsletter and enquiry forms, and once per chat session (the server then issues a 30-minute chat pass bound to the visitor's address). Invisible to most visitors. Create a widget in the Cloudflare dashboard (add your domain, mode Managed), then set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Render. Until both are set the check is off and everything works as before. If Cloudflare is unreachable the request is refused; set `TURNSTILE_FAIL_OPEN=true` to prefer availability.
- **Double opt-in newsletter:** typing an address sends it a confirmation email and subscribes nobody. Only the owner clicking the signed link (a button on a page, so mail scanners cannot trigger it) subscribes them, and the welcome email follows. A pending address is not emailed again for 24 hours. Existing subscribers are unaffected.
- **Supply chain:** CI now runs `bun audit` against `bun.lock` and fails on high or critical advisories in production dependencies (the old `npm audit` step could not run here and never checked anything). A daily audit workflow catches new advisories on an unchanged lockfile. Dependabot raises weekly update PRs (minor and patch grouped), and CodeQL scans the code on every push, pull request and weekly (skipped automatically on private repositories, where it needs GitHub Code Security).
- **security.txt:** `/.well-known/security.txt` tells researchers where to report problems (`SECURITY_CONTACT`, defaulting to the reservations inbox).
- **Cloudflare in front of Render (recommended):** put the domain on Cloudflare (proxied) for DDoS absorption, bot scoring and WAF rules. Then turn on Bot Fight Mode and a rate-limit rule for `/api/*`, and in Render restrict nothing else. The app already trusts one proxy hop for the client address (`trust proxy`); behind Cloudflare plus Render that is two hops, so set `TRUST_PROXY_HOPS=2` once Cloudflare is proxying.

## Design uplift notes

- **Self-hosted typefaces** (`@fontsource` packages, bundled by Vite): Hanken Grotesk, Newsreader (optical-size axis for display text, weight axis for italics), Pinyon Script and Noto Serif Devanagari. No request goes to Google Fonts, so no visitor address is sent to Google, and the CSP no longer allows any font host (`font-src 'self' data:`). Text wraps balanced in headings and pretty in paragraphs; figures that must align (seat counts, opening hours, the staff dashboard) use tabular numerals.
- **Traditions layout:** the six tastes are an asymmetric 12-column composition (one feature plate, varied spans) and the six disciplines are ruled editorial rows, not repeated card grids.
- **UI pattern audit:** `python3 -I scripts/vibe_audit.py ./src` flags default purple gradients, glow shadows, emoji icons, buzzwords, glassmorphism and cookie-cutter grids. CI fails on high-severity findings. A separate axe-core scan (WCAG 2.2 AA) found no violations on desktop or mobile when this was written.

## The agentic restaurant

The website runs the restaurant's core on its own: booking with seat protection, confirmations, reminders, reconfirmation, auto-release and the waitlist. Around it, **n8n on your VPS** runs the agents: a written daily service brief and weekly report, thank-you emails after visits, an enquiry agent that drafts replies for a person to approve, a watchdog and a nightly backup. The website concierge answers and books guests in chat.

- **Admin dashboard** (`/staff`): Service, Guests (VIPs and dietary memory), Reports (covers, fill rate, no-shows, what the waitlist recovered, estimated revenue, charts, CSV), Agents (switches, monthly AI spend caps, replies to approve, activity log, n8n connection test) and Controls (close a night or hold seats back, and the waitlist is offered freed seats at once). Set `ADMIN_PASSWORD` to separate the manager from floor staff.
- **Agents cannot change bookings.** The API they use (`/api/agent/*`, off unless `AGENT_API_TOKEN` is set) can read, report, save drafts and send staff emails. It has no route to book, cancel, move or re-price anything, and guest-facing replies need human approval.
- **Cost control.** Deterministic agents cost nothing. AI agents make one small call per task, are skipped when there is nothing to say, and each has a monthly cap. The concierge's token usage is costed per chat and shown in the dashboard.
- **Events** to n8n are signed (HMAC-SHA256), retried, bounded, never block a booking, and carry ids only, no guest details.
- **Backups and restore:** n8n pulls a full data export every night; `npx tsx scripts/restore.ts <file> --data-dir <dir>` rebuilds a data folder (refusing to overwrite live data unless `--force`).
- **Hosting:** the public website is static and runs on Vercel; the booking API, dashboard and n8n run together on a VPS. [`vercel.json`](vercel.json) proxies `/api`, `/staff`, `/booking`, `/waitlist` and the legal pages to the VPS, so the site calls its own origin and `VITE_API_BASE` can stay empty (set it only to call the API cross-origin). The proxy never forwards `/api/agent/*`; block it on the VPS reverse proxy too. `SITE_URL` tells the API which website may call it.
- **Setup guides:** [`ops/app/README.md`](ops/app/README.md) (app beside an existing n8n and reverse proxy), [`ops/n8n/README.md`](ops/n8n/README.md) (Docker stack with HTTPS, Vercel steps, runbook, security notes, troubleshooting). The workflows were run end to end against a real n8n and the real app while building this; `tests/n8n-kit.test.ts` keeps them honest (including running the shipped signature check against events signed by the app).
