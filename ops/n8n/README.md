# Atelier Ochre: running the restaurant with agents

This folder turns the website into a restaurant that runs itself. **n8n on your VPS** is the agents' workplace. **The website stays the system of record**: it alone decides seats, so a booking can never be oversold, whatever an agent does.

```
 Guest ──► Website (Render)  ◄── reads, reports, drafts ──  n8n on your VPS
            · books, confirms, reminds        │              · daily brief, weekly report
            · seat protection, waitlist       │ signed       · guest care (thank-yous)
            · concierge chat (AI)             │ events       · enquiry agent (drafts replies)
            · admin dashboard                 └──────────►   · watchdog and nightly backup
                                                             · error alerts
```

**If the VPS is ever down, nothing breaks for guests.** Booking, confirmations, reminders, reconfirmation, auto-release and the waitlist are built into the website. n8n adds the intelligence around it.

## What each agent does, and what it costs

| Agent | What it does | AI? | Typical cost |
|---|---|---|---|
| Reservation concierge | Answers guests, checks seats and books in chat (runs inside the website, with all its guardrails) | Yes | about $0.001 to $0.003 per conversation |
| Guest care | Thank-you email after a visit staff marked as attended; dietary notes and VIPs remembered | No | nothing |
| Reporting | A written service brief each morning (skipped on quiet days) and a weekly report | Yes, small | about $0.0005 per brief or report |
| Enquiries | Drafts replies to private-dining enquiries. **A person approves every reply in the dashboard** | Yes, small | about $0.0005 per enquiry |
| Watchdog | Site-down alerts, mail and event backlog checks, nightly data backup | No | nothing |

Costs are estimates at DeepSeek's published rates when this was written (`DEEPSEEK_PRICE_IN/OUT` let you set your provider's current prices). A restaurant with a few hundred chats a month should expect **a few dollars a month in AI, plus the VPS** (a 1 vCPU, 1 to 2 GB server is plenty). Every AI agent has a monthly cap you set in the dashboard (Agents tab); when it is reached the agent pauses and the plain, non-AI version of its work carries on.

**What agents can never do:** create, change or cancel a booking; change how many seats are on sale; send a guest anything a person has not approved (the one exception is a single thank-you after a visit your staff marked as attended). They have no route to do those things at all.

## Set it up (about 45 minutes)

You need a VPS (Ubuntu 22.04 or 24.04) and a domain name you control (for example `n8n.yourdomain.com`).

### 1. Prepare the server

```bash
# as root, once
apt update && apt -y upgrade
apt -y install ufw fail2ban unattended-upgrades curl
ufw allow OpenSSH && ufw allow 80,443/tcp && ufw allow 443/udp && ufw --force enable
curl -fsSL https://get.docker.com | sh
```
Use SSH keys and turn password login off. Only ports 22, 80 and 443 should be open.

### 2. Point a name at it
Create a DNS **A record** for `n8n.yourdomain.com` pointing at the VPS address. (If you use Cloudflare, set it to **DNS only** at first.)

### 3. Copy this folder and fill in the settings
```bash
# on the VPS, copy the ops/n8n folder here (git clone, or scp -r ops/n8n you@server:~/ochre-n8n)
cd ~/ochre-n8n
cp .env.example .env && chmod 600 .env
mkdir -p files/backups && sudo chown -R 1000:1000 files
nano .env      # fill in every line; generate secrets with: openssl rand -hex 32
```
Use three different 32+ character secrets for `OCHRE_AGENT_TOKEN`, `OCHRE_EXPORT_TOKEN` and `OCHRE_WEBHOOK_SECRET`. Keep a copy of your `.env` in your password manager.

### 4. Start it
```bash
docker compose up -d
docker compose logs -f n8n      # wait for "Editor is now accessible", then Ctrl+C
```
Open `https://n8n.yourdomain.com`, create the **owner account** (use a long unique password), and turn on two-factor sign-in in Settings.

### 5. Import the agents
```bash
docker compose exec n8n n8n import:workflow --separate --input=/import/workflows
docker compose exec n8n n8n update:workflow --all --active=true
docker compose restart n8n
```
You will see a warning that "Ochre · Error alert" cannot be activated. That is expected: an error workflow has no trigger of its own and runs whenever another workflow fails.

In the n8n editor open **Ochre · Events and enquiry agent**, click the **Webhook** node and change **Path** from `ochre-events` to a long random string (for example the output of `openssl rand -hex 16`), then save. The full address is then `https://n8n.yourdomain.com/webhook/<your path>`.

### 6. Connect the website
In the Render dashboard, open the service, **Environment**, and add:

| Variable | Value |
|---|---|
| `N8N_WEBHOOK_URL` | `https://n8n.yourdomain.com/webhook/<your path>` |
| `N8N_WEBHOOK_SECRET` | same value as `OCHRE_WEBHOOK_SECRET` in the VPS `.env` |
| `AGENT_API_TOKEN` | same value as `OCHRE_AGENT_TOKEN` |
| `AGENT_EXPORT_TOKEN` | same value as `OCHRE_EXPORT_TOKEN` |
| `AVG_SPEND_PER_GUEST_MYR` | optional, e.g. `450`: turns on revenue estimates in Reports |
| `REVIEW_URL` | optional: your Google review link, added to the thank-you email |
| `ADMIN_PASSWORD` | optional, 12+ characters: separates the manager from floor staff (`STAFF_PASSWORD` then signs in as staff only) |

Save and let Render redeploy.

### 7. Check it works
1. Open `https://<your site>/staff`, sign in as admin, go to the **Agents** tab. Under *n8n connection* press **Send a test event**: it should say *Reached n8n*.
2. In n8n, open any scheduled Ochre workflow and press **Execute workflow** (each has a manual "Run now" trigger). For example run **Ochre · Nightly backup**: a file appears in `~/ochre-n8n/files/backups/`.
3. Submit a test private-dining enquiry on the website. Within a minute a draft appears under *Replies waiting for your approval* in the Agents tab.
4. Make a test booking with a note like "nut allergy". The team inbox gets an attention alert.

### 8. Backups (important)
The website's disk can be wiped on Render's free plan, so the **Nightly backup** workflow pulls a full copy of your data to the VPS every night. Add the host script to cron so old copies are pruned and (optionally) sent off the server:
```bash
chmod +x backup.sh
( crontab -l 2>/dev/null; echo '30 3 * * * cd ~/ochre-n8n && ./backup.sh >> backup.log 2>&1' ) | crontab -
```
Set `RCLONE_REMOTE` (for example a Backblaze B2 or Google Drive remote) to keep copies off the VPS too. A backup that lives only on the machine it protects is not a backup.

**Restoring** (stop the website first, or restore into a new persistent disk before first start):
```bash
npx tsx scripts/restore.ts ochre-2026-11-28.json --data-dir /var/data
```
It refuses to overwrite existing bookings unless you add `--force`, which copies them aside first.

## Everyday operation

* **Dashboard** (`/staff`): Service (tonight), Guests, Reports, Agents (switches, spend caps, drafts to approve, activity log) and Controls (close a night or hold seats back).
* **Switch an agent off or change its monthly AI cap** in the Agents tab. The workflows check this before every run.
* **Change a schedule**: open the workflow in n8n, edit the Schedule node. Times are Malaysia time.
* **Change what an AI agent writes**: open the Code node named *Build request* in that workflow; the instructions are plain text at the top.
* **Re-generate the workflows** after editing `generate-workflows.mjs`: `node ops/n8n/generate-workflows.mjs`, then import again (same ids, so it updates in place).

### Updating
Updates can change behaviour, so do them deliberately: note the current version (`docker compose exec n8n n8n --version`), run `docker compose pull && docker compose up -d`, then repeat checks 1 and 2 above. Once you are happy, put that version in `N8N_VERSION` in `.env` so a surprise update never happens. These workflows use only basic, long-lived node types (Webhook, Schedule, HTTP Request, Code, Set, IF, Wait, Convert to File, Read/Write Files).

### Rotating a secret
Change it in the VPS `.env` and on Render together, then `docker compose up -d` and redeploy Render. The website and n8n reject mismatched secrets, so a half-rotated state fails safe (events are refused, nothing is exposed).

## How it is secured

* **Signed events.** Every event from the website carries an HMAC-SHA256 signature over a timestamp and the body. n8n recomputes it (in plain JavaScript, no n8n credentials needed) and rejects anything wrong or older than 5 minutes. A forged event does nothing and raises an alert.
* **Events carry no personal data.** Only ids and facts (a booking id, a date, a party size). Names, notes and emails are fetched over the authenticated API when an agent needs them.
* **Least privilege.** The agent token can read, report, save drafts and send staff emails. It cannot touch bookings. Backups use a separate, stronger token that can only export.
* **Humans approve guest-facing words.** AI-drafted replies sit in the dashboard until you edit and approve them. Untrusted enquiry text is given to the model as quoted data, and the model has no tools, so even a malicious enquiry can only produce a draft you will read.
* **Spend is capped** per agent, per month, and the website also enforces a daily ceiling on AI requests.
* **Alerts do not depend on the website.** Watchdog and error alerts go straight through Resend.
* **Only the proxy is exposed.** n8n and Postgres are not reachable from the internet; use the optional Caddy rule to lock the editor to your own address.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Test event says *Failed* | wrong `N8N_WEBHOOK_URL` (path must match the Webhook node), n8n not running (`docker compose ps`), or DNS/HTTPS not ready yet |
| Events arrive but n8n shows "Rejected an event with a bad or stale signature" | `N8N_WEBHOOK_SECRET` (Render) differs from `OCHRE_WEBHOOK_SECRET` (VPS), or the server clock is wrong |
| Workflows fail with 401 | `AGENT_API_TOKEN` (Render) differs from `OCHRE_AGENT_TOKEN` (VPS) |
| Workflows fail with 404 on `/api/agent/...` | `AGENT_API_TOKEN` is not set on Render (the API stays invisible until it is) |
| Backup fails with 404 | `AGENT_EXPORT_TOKEN` is not set on Render |
| Brief or report is plain without AI text | the agent is switched off or at its monthly cap (Agents tab), or the AI key is wrong |
| Nothing arrives at the team inbox | check Resend (domain verified, API key) and the website's `MAIL_TO_RESERVATIONS` |
| Agents tab warns "Not persistent" | attach a persistent disk to the Render service and set `DATA_DIR` |
