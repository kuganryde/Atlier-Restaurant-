import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { startScheduler } from './server/bookingActions.ts';

dotenv.config();

const port = parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

async function start() {
  const app = createApp({ isProd });
  startScheduler(); // reminders, auto-release of unreconfirmed seats, waitlist offers

  if (!isProd) {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(dist)) throw new Error('dist/ not found. Run `npm run build` first.');
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist, { maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.listen(port, '0.0.0.0', () => console.log(`Atelier Ochre running at http://localhost:${port}`));
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
