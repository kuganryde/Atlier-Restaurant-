<p align="center">
  <img src="docs/readme-hero.svg" alt="Atelier Ochre — Fully Agentic Modern Indian Fine Dining Platform" width="100%" />
</p>

<p align="center">
  <a href="https://rtlier-restaurant.vercel.app/"><img src="https://img.shields.io/badge/LIVE_SITE-rtlier--restaurant.vercel.app-e8963f?style=for-the-badge&labelColor=161412" alt="Live Site" /></a>
  <img src="https://img.shields.io/badge/AI_ENGINE-DeepSeek_%2B_Ollama-c9692a?style=for-the-badge&labelColor=161412" alt="DeepSeek + Ollama" />
  <img src="https://img.shields.io/badge/ORCHESTRATION-4_n8n_Workflows-d9954a?style=for-the-badge&labelColor=161412" alt="n8n Workflows" />
  <img src="https://img.shields.io/badge/TESTS-101%2F101_Passing-4d6b43?style=for-the-badge&labelColor=161412" alt="101 Tests Passing" />
  <img src="https://img.shields.io/badge/COMPLIANCE-Malaysian_PDPA_2010-6b5638?style=for-the-badge&labelColor=161412" alt="PDPA 2010" />
</p>

<p align="center">
  <em>An intimate 14-seat modern Indian fine-dining counter in Kuala Lumpur — engineered as a fully agentic, cost-effective hospitality platform with conversational booking, autonomous seat recovery, real-time n8n orchestration, and a live Admin Command Center.</em>
</p>

---

## Live Production Endpoints

| Surface | URL | Description |
| :--- | :--- | :--- |
| **Guest Website & AI Concierge** | `https://rtlier-restaurant.vercel.app/` | Editorial landing page, 3D 11-course menu book, hearth reservation bar, and themed AI Maitre d' |
| **Admin Service Dashboard** | `https://rtlier-restaurant.vercel.app/staff` | Nightly covers, dietary flags, attendance, walk-in booking, CSV export, and 1-click **AI Kitchen Prep Brief** |
| **Reservation & Channel Reports** | `https://rtlier-restaurant.vercel.app/staff/reports` | 30-day occupancy %, AI vs Form vs Staff channel attribution, no-show & auto-release metrics, 30d CSV |
| **Agent & n8n Control Center** | `https://rtlier-restaurant.vercel.app/staff/agents` | Zero-downtime toggles for AI Concierge, LLM strategy (DeepSeek / Ollama), n8n event bus, and live dispatch logs |
| **Health & Telemetry** | `https://rtlier-restaurant.vercel.app/api/health` | Live status of AI provider, active model, and n8n webhook bus |

---

## System Architecture

<p align="center">
  <img src="docs/readme-architecture.svg" alt="Atelier Ochre End-to-End Agentic System Architecture" width="100%" />
</p>

### How the Agentic Booking Loop Works

Every booking — whether from the **AI Concierge**, the **web form**, **staff walk-in**, or **waitlist claim** — flows through the exact same atomic capacity engine (`server/store.ts`) and rate-limited Resend email queue (`server/mail.ts`).

```mermaid
sequenceDiagram
    autonumber
    actor Guest
    participant UI as Themed Concierge UI
    participant Agent as 11-Tool AI Agent
    participant Store as Atomic Seat Index
    participant Mail as Resend + .ics
    participant N8N as n8n VPS Backend

    Guest->>UI: "Check availability for Friday for 2"
    UI->>Agent: POST /api/chat
    Agent->>Store: check_availability(date)
    Store-->>Agent: 17:30 (14 left) · 20:45 (14 left)
    Agent-->>UI: Availability Card (interactive seating chips)

    Guest->>UI: Selects 20:45 + shares name, email, consent
    UI->>Agent: POST /api/chat
    Agent->>Store: prepare_reservation(...)
    Store-->>Agent: Validated + HMAC-SHA256 Single-Use Token
    Agent-->>UI: Reservation Summary Card + [Confirm booking]

    Guest->>UI: Clicks "Confirm booking" / replies "Yes"
    UI->>Agent: POST /api/chat (+ signed pending token)
    Agent->>Store: confirm_reservation() [atomic write]
    Store-->>Agent: Reference AO-XXXXXXXX
    par Post-Booking Orchestration
        Agent->>Mail: Confirmation email + .ics + signed /booking link
        Agent->>N8N: HMAC-signed reservation.created webhook
    end
    Agent-->>UI: Confirmed Table Card (Ref + Manage Booking link)
```

---

## Multi-Agent Capabilities

### 1. Guest Concierge Agent (`server/agent/agent.ts`) — 11 Guarded Tools

| Category | Tool | Capability |
| :--- | :--- | :--- |
| **Discovery** | `get_site_info` | Grounded answers on the 11-course menu, signatures, sommelier, hours, location, dietary options, and private dining |
| **Discovery** | `check_availability` | Live seat counts for `17:30` and `20:45` (returns interactive Availability Card in chat) |
| **Discovery** | `suggest_alternatives` | Finds nearest open evenings & seatings when a requested night is closed (Mon/Tue) or full |
| **Booking** | `prepare_reservation` | Validates every field + consent, issues expiring single-use HMAC token, renders Summary Card |
| **Booking** | `confirm_reservation` | Executes atomic booking **only** on a subsequent turn after explicit guest affirmative |
| **Waitlist** | `join_waitlist` | Enrolls guests on full nights (supports `"any"` seating) with automatic 30-min seat holds |
| **Self-Service** | `lookup_reservation` | Checks status, seating, reconfirmation, and dietary notes (verified by `AO-XXXXXXXX` + email) |
| **Self-Service** | `reconfirm_reservation` | Reconfirms an upcoming reservation directly inside chat so it is never auto-released |
| **Self-Service** | `modify_reservation` | Reschedules date, seating, or party size atomically and cascades freed seats to waitlist |
| **Self-Service** | `cancel_reservation` | Cancels after explicit confirmation, emails guest, and immediately offers seats to waitlist |
| **Events** | `submit_private_dining_inquiry` | Logs private buyout leads, notifies events team, and triggers n8n Private Dining Triage AI |

### 2. Autonomous Seat-Recovery Lifecycle (`server/bookingActions.ts`)

Runs continuously every 30 seconds (idempotent across restarts via append-only event logs):

```mermaid
flowchart LR
    A["Booking Confirmed<br/>(AO-XXXXXXXX)"] --> B["T-48h<br/>Reconfirm Email"]
    B --> C{"Guest Reconfirmed?"}
    C -- Yes --> D["T-4h<br/>Day-of Reminder"]
    C -- No --> E["T-30h<br/>Final Nudge"]
    E --> F{"Confirmed by T-24h?"}
    F -- Yes --> D
    F -- No --> G["T-24h Auto-Release<br/>Seats Freed"]
    G --> H["Waitlist Cascade<br/>30-Min Seat Hold + Email"]
    H --> I{"Claimed in 30m?"}
    I -- Yes --> A
    I -- No --> H
```

### 3. Back-of-House Operations & Triage AI Agents (`server/agent/opsAgent.ts`)
- **Kitchen & Service Prep Agent**: Analyzes tonight's covers, seating splits, vegetarian/cellar pairing counts, dietary/allergen flags, and unconfirmed tables to produce an actionable pre-service brief on `/staff` and via daily n8n schedule.
- **Private Dining Triage Agent**: Automatically scores incoming private dining & 14-seat buyout leads (`high` vs `normal`) and drafts a refined hospitality response.

---

## n8n Backend Orchestration (`n8n/`)

Four importable workflows (each equipped with a dedicated **Error Trigger** node) run on the VPS n8n instance (`:5678`) and communicate with Atelier Ochre via HMAC-signed webhooks and the `X-Agent-Secret`-protected `/api/internal/*` bridge:

| # | Workflow File | Trigger | Role |
| :---: | :--- | :--- | :--- |
| **01** | [`01-reservation-orchestrator.json`](n8n/01-reservation-orchestrator.json) | `POST /webhook/atelier-ochre-events` | Receives real-time `reservation.*`, `waitlist.*`, and `attendance.updated` events and pulls live occupancy snapshots |
| **02** | [`02-daily-ai-ops-report.json`](n8n/02-daily-ai-ops-report.json) | Cron `09:30 MYT` (Wed–Sun) | Calls `/api/internal/brief/generate` + `/api/internal/report` to assemble the daily kitchen & executive digest |
| **03** | [`03-private-dining-triage-agent.json`](n8n/03-private-dining-triage-agent.json) | `POST /webhook/atelier-ochre-inquiry` | Invokes `/api/internal/inquiries/triage` to classify buyout leads and draft bespoke replies |
| **04** | [`04-omnichannel-concierge-webhook.json`](n8n/04-omnichannel-concierge-webhook.json) | `POST /webhook/atelier-ochre-concierge` | Routes WhatsApp / Telegram / Instagram DMs into `/api/internal/chat` using the same 11-tool AI Concierge |

---

## Cost-Effective Dual-LLM Engine (`server/agent/deepseek.ts`)

| Mode | Primary Model | Latency | Cost | PDPA Data Residency |
| :--- | :--- | :---: | :---: | :--- |
| **`auto` (Active)** | DeepSeek (`deepseek-chat`) → automatic failover to Local Ollama | ~1.4s | ~$0.0002 / chat | Notice disclosed; local failover |
| **`ollama`** | Local Ollama (`qwen2.5:3b` / `qwen2.5:14b`) | Local VPS | **$0.00** | 100% sovereign on-premise Malaysia VPS |
| **`deepseek`** | DeepSeek API (`deepseek-chat`) | ~1.4s | ~$0.0002 / chat | Cloud API with daily hard call ceiling |

Switch modes live with zero downtime in **`/staff/agents`**.

---

## Defense-in-Depth Rate Limiting & Security

| Layer | Configuration | Protection |
| :--- | :--- | :--- |
| **Load Shedding** | `MAX_IN_FLIGHT=400` | Instant `503` + `Retry-After` before memory exhaustion |
| **API & Booking Ceilings** | `240/min` API · `8/min`, `30/hr` per IP · `600/min` site-wide · `3/day` per email | IPv6 `/64` prefix normalization; atomic write serialization |
| **AI Abuse & Spend Caps** | `12/min`, `120/hr`, `80/day` per IP · `25` concurrent · `20,000` calls/day · 60s circuit breaker | Prompt-injection pre-filter (5 strikes = 60m IP block), duplicate flood guard, output secret scrubbing |
| **Booking Integrity** | HMAC-SHA256 single-use 15m confirmation tokens + turn-order check | Model cannot forge tokens or self-confirm in the same turn |
| **Admin Portal (`/staff`)** | Constant-time password (`STAFF_PASSWORD` 12+ chars), `HttpOnly; SameSite=Strict; Secure` 12h cookie, CSRF token | Zero client JS, `no-store`, `noindex`, HTML escaping, CSV formula neutralization |
| **HTTP & Bot Hardening** | Strict CSP, HSTS, `X-Frame-Options: DENY`, honeypots, optional Cloudflare Turnstile | Self-hosted `@fontsource` fonts (zero Google Fonts requests) |
| **n8n Bridge Auth** | Outbound `X-Atelier-Signature` (HMAC-SHA256) · Inbound `X-Agent-Secret` (constant-time) | Zero unauthenticated access to internal agent APIs |

---

## Craft, Typography & Design System

- **Palette**: Warm obsidian (`#11100e` / `#161412`), burnished ochre gold (`#e8963f` / `#c9692a`), and parchment ivory (`#f3efe6`).
- **Self-Hosted Typefaces**: `Newsreader` (optical display), `Hanken Grotesk` (tabular numerals for seat counts & reports), `Pinyon Script`, and `Noto Serif Devanagari`.
- **Original Indian Craft Motifs** (`src/components/motifs.tsx`): Hand-authored inline SVGs — lotus (*padma*) mandala, *jali* lattice, paisley, *torana* border, *kolam* divider, and 30 line-drawn spice icons.
- **3D 11-Course Menu Book** (`src/components/MenuBook.tsx`): Keyboard, swipe, and reduced-motion accessible, plus a plain list view toggle.
- **UI & Accessibility Audits**: Verified `high=0 medium=0 low=0` on `scripts/vibe_audit.py` and WCAG 2.2 AA via axe-core.

---

## Quick Start & Deployment

```bash
# 1. Install dependencies
npm install

# 2. Configure environment (copy .env.example -> .env)
cp .env.example .env

# 3. Verify types, 101 unit/integration tests, and UI pattern audit
npm run lint
npm test
python3 -I scripts/vibe_audit.py ./src

# 4. Build & run production server
npm run build
NODE_ENV=production npm start
```

### Production Topology (Vercel + VPS)
- **Frontend (`Vercel`)**: Auto-deploys `dist/` and rewrites `/api/*`, `/staff*`, `/booking*`, `/waitlist*`, and legal routes via [`vercel.json`](vercel.json) to the VPS HTTPS reverse proxy.
- **Backend (`VPS`)**: Runs via PM2 (`atelier-ochre` on `:3020`) behind Nginx SSL (`/atelier-api/`), backed by local Ollama (`:11434`), Docker n8n (`:5678`), and Resend email delivery.

---

<p align="center">
  <sub>Built for <strong>Atelier Ochre</strong> · Kuala Lumpur, Malaysia · Sovereign Agentic Hospitality Architecture</sub>
</p>
