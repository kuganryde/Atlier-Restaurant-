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
- `POST /api/newsletter`, `POST /api/inquiries` (private dining), `POST /api/chat` (Gemini concierge; needs `GEMINI_API_KEY`, otherwise reports offline).
- Data is stored as JSONL in `DATA_DIR` (default `./data`, git-ignored). Single instance only; swap `server/store.ts` for a database to scale out.
- **Persistence on Render:** the container filesystem is wiped on every deploy and restart, so production needs a persistent disk. Render > service > Settings: set the instance type to a paid plan, add a Disk (mount path `/var/data`), then set the environment variable `DATA_DIR=/var/data` and redeploy. Set `DATA_DIR` only after the disk exists. A disk-backed service runs a single instance and deploys with a short restart.
- Validation rules live in `src/shared/booking.ts` and are shared by browser and server.

## Before launch
- Venue details (address, hours, time zone, phone) live in `src/shared/venue.ts` and feed the footer, emails and concierge. The Kuala Lumpur street address there is a placeholder: replace it with the real premises and add the phone number. Also update the static JSON-LD block in `index.html` to match.
- Email (Resend): set `RESEND_API_KEY` and `MAIL_FROM`, and verify the sending domain in Resend. Guests get a confirmation, staff get a copy, new subscribers get a welcome, enquiries go to `MAIL_TO_EVENTS`. Without a key nothing is sent and bookings still succeed.
- Newsletter emails carry a signed one-click unsubscribe link (`List-Unsubscribe` headers + a confirm page at `/unsubscribe`). Set `UNSUBSCRIBE_SECRET` and `APP_URL` in production.
- Replace `public/images/*` (cropped from the design comps) with real photography; replace the placeholder guest quotes in `src/sections/Cellar.tsx`.
- Add real Privacy / Terms / Accessibility pages and confirm the Instagram and press addresses.
- Static hosts (Netlify/Vercel SPA-only) will not run the API; deploy the Node server or the included `Dockerfile`.
