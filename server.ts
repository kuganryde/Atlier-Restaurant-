import dotenv from 'dotenv';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { registerStatic } from './server/static.ts';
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
    registerStatic(app, path.resolve(process.cwd(), 'dist'));
  }

  app.listen(port, '0.0.0.0', () => console.log(`Atelier Ochre running at http://localhost:${port}`));
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
