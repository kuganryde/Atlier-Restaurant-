/** Where this server is reachable: signed links in emails (booking, waitlist, unsubscribe) and the staff dashboard. */
export const appUrl = () =>
  (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');

/**
 * The public website, when it is hosted separately (Vercel) from this server (VPS): images, "back to the
 * website" and "book again" links point here. Unset = the website is served by this same server.
 */
export const siteUrl = () => (process.env.SITE_URL || appUrl()).replace(/\/$/, '');

/** Browser origins allowed to call /api from another site (exact matches, comma separated). */
export const allowedOrigins = (): string[] =>
  [process.env.SITE_URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')]
    .map((o) => (o ?? '').trim().replace(/\/$/, ''))
    .filter((o) => /^https?:\/\/[^/]+$/.test(o));
