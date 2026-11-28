// Points the Vercel site at your API host: node scripts/set-api-host.mjs api.yourdomain.com
// Rewrites vercel.json (legal pages and security.txt are served from the VPS through the site's own address).
import fs from 'node:fs';

const host = process.argv[2];
if (!host || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(host)) {
  console.error('usage: node scripts/set-api-host.mjs api.yourdomain.com');
  process.exit(1);
}
const file = new URL('../vercel.json', import.meta.url);
const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const r of cfg.rewrites) r.destination = r.destination.replace(/^https:\/\/[^/]+/, `https://${host}`);
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log(`vercel.json now rewrites to https://${host}`);
