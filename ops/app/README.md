# Atelier Ochre app on a VPS that already runs n8n

Use this when n8n is already running in Docker behind your own reverse proxy (Traefik, Nginx Proxy Manager, Caddy…). The public website is on Vercel; this folder adds only the **app** (booking API, staff dashboard, links in guest emails). If you have no n8n or proxy yet, use `ops/n8n` instead, which brings both.

The app and n8n talk to each other over a Docker network they share, so the agent API and the backup export are never reachable from the internet.

## 1. DNS
Add an **A record** `api.rydetechglobal.com` pointing at the VPS (Cloudflare: **DNS only** at first).

## 2. Find what to join
```bash
docker ps --format '{{.Names}}\t{{.Image}}' | grep -i -E 'n8n|caddy|traefik|nginx'
docker inspect <n8n container> --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}'
```
Use the n8n container's name as `N8N_CONTAINER` and a network that **both n8n and your reverse proxy are on** as `SHARED_NETWORK`. If they share none, create one (`docker network create ochre-shared`) and attach both (`docker network connect ochre-shared <container>`; add it to their compose files so it survives recreation).

## 3. Start the app
```bash
git clone https://github.com/kuganryde/Atlier-Restaurant-.git ~/ochre && cd ~/ochre/ops/app
cp .env.example .env && chmod 600 .env
cp app.env.example app.env && chmod 600 app.env
nano .env app.env          # secrets: openssl rand -hex 32 (three different ones)
docker compose up -d --build
docker compose exec app node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.text()).then(console.log)"
```

## 4. Put your reverse proxy in front of it
Route `api.rydetechglobal.com` to `ochre-app:3000` and **answer 404 for `/api/agent/*`** (only n8n needs it, privately). Examples:

**Caddy**
```
api.rydetechglobal.com {
	encode zstd gzip
	@internal path /api/agent/*
	respond @internal 404
	request_body {
		max_size 64KB
	}
	reverse_proxy ochre-app:3000
}
```
**Nginx / Nginx Proxy Manager** (Advanced tab): `location /api/agent/ { return 404; }` plus a normal proxy to `ochre-app:3000`, with `X-Forwarded-For $remote_addr` (not `$proxy_add_x_forwarded_for`) so visitors cannot choose their own address.

**Traefik** (labels on the app service): a router for ``Host(`api.rydetechglobal.com`)`` with a second, higher-priority router for ``Host(...) && PathPrefix(`/api/agent`)`` that has no service (or a `respond 404` middleware).

Check from outside: `curl -i https://api.rydetechglobal.com/api/health` is `200`, and `curl -i https://api.rydetechglobal.com/api/agent/health` is `404`.

## 5. Add the agents to your n8n
Give your n8n service these settings (in its compose file, then `docker compose up -d` there) and attach it to the shared network:

```yaml
    environment:
      OCHRE_APP_URL: http://ochre-app:3000
      OCHRE_AGENT_TOKEN: <same as app .env>
      OCHRE_EXPORT_TOKEN: <same as app .env>
      OCHRE_WEBHOOK_SECRET: <same as app .env>
      DEEPSEEK_API_KEY: <key>
      RESEND_API_KEY: <key>
      OCHRE_ALERT_FROM: "Atelier Ochre Alerts <reservations@yourdomain.com>"
      OCHRE_ALERT_EMAIL: owner@yourdomain.com
      N8N_BLOCK_ENV_ACCESS_IN_NODE: "false"   # the workflows read these settings; fine for a single-owner n8n
      GENERIC_TIMEZONE: Asia/Kuala_Lumpur
    networks: [<existing networks>, shared]
```
Then import the seven workflows (new ones; your existing workflows are untouched):
```bash
docker cp ~/ochre/ops/n8n/workflows <n8n container>:/tmp/ochre-workflows
docker exec <n8n container> n8n import:workflow --separate --input=/tmp/ochre-workflows
docker exec <n8n container> n8n update:workflow --all --active=true   # also activates your older workflows; activate only the Ochre ones in the editor if you prefer
docker restart <n8n container>
```
Open **Ochre · Events and enquiry agent** and, if you changed `OCHRE_WEBHOOK_PATH`, make the Webhook node's **Path** match. Backups are written under n8n's `/files` folder: mount a host folder there (see `ops/n8n/docker-compose.yml`) and set `N8N_RESTRICT_FILE_ACCESS_TO=/files`.

## 6. Check it works
Follow steps 7 and 8 of `ops/n8n/README.md` (test event in the dashboard's Agents tab, run **Ochre · Nightly backup**, make a test booking). The dashboard is at `https://api.rydetechglobal.com/staff`.

## Updating
```bash
cd ~/ochre && git pull && cd ops/app && docker compose up -d --build
```
