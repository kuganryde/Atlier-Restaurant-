import express, { type Express } from 'express';
import fs from 'fs';
import path from 'path';
import { cfgInt, rateLimit } from './limits.ts';

/**
 * Production static hosting: hashed assets, the built site, and an SPA fallback to index.html.
 * Kept out of server.ts so tests can exercise it: Express 5 (path-to-regexp v8) rejects the old
 * bare '*' route at registration, which crashed production at boot while every API test passed.
 */
export function registerStatic(app: Express, dist: string, opts: { pagesPerMinute?: number } = {}) {
  if (!fs.existsSync(dist)) throw new Error('dist/ not found. Run `npm run build` first.');
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(dist, { maxAge: '1h' }));
  // The fallback reads index.html from disk on every hit, so it is rate-limited per IP like the API.
  // Generous by default: a real visitor navigates a handful of pages a minute, and hashed assets are
  // served by the static middleware above, not this route. SPA_PAGES_PER_MINUTE tunes it.
  const perMinute = opts.pagesPerMinute ?? cfgInt('SPA_PAGES_PER_MINUTE', 300);
  // Named wildcard (Express 5 syntax). It matches every path, including '/'; /api 404s are
  // registered earlier in createApp, so unknown API routes still return JSON, not the page.
  app.get('/{*splat}', rateLimit([perMinute, 60_000]), (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
