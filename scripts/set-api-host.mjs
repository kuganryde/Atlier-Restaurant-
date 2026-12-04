// Points the Vercel site at your API: node scripts/set-api-host.mjs api.yourdomain.com[/path-prefix]
// Rewrites every proxied route in vercel.json to https://<host><prefix><route>. Routes that are blocked
// (the agent API, rewritten to /404) are left alone, so this script can never re-expose them.
import fs from 'node:fs';

const arg = process.argv[2] ?? '';
const m = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+)(\/[a-z0-9_-][a-z0-9._-]*)*$/i.exec(arg);
if (!m) {
  console.error('usage: node scripts/set-api-host.mjs api.yourdomain.com[/path-prefix]');
  process.exit(1);
}
const base = `https://${arg.replace(/\/$/, '')}`;
const file = new URL('../vercel.json', import.meta.url);
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const r of cfg.rewrites) if (/^https:\/\//.test(r.destination)) r.destination = base + r.source;
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log(`vercel.json now proxies to ${base}`);
