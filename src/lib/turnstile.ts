// Cloudflare Turnstile in the browser. The widget is "interaction-only": visitors see nothing unless
// Cloudflare needs a click to be sure they are human. When the server has no keys configured
// (/api/config returns null) every call resolves to undefined and the forms work exactly as before.
import { API_BASE } from './api.ts';

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let siteKey: Promise<string | null> | undefined;
let script: Promise<void> | undefined;

const config = () =>
  (siteKey ??= fetch(`${API_BASE}/api/config`)
    .then((r) => (r.ok ? r.json() : { turnstileSiteKey: null }))
    .then((c: { turnstileSiteKey: string | null }) => c.turnstileSiteKey)
    .catch(() => null));

const load = () =>
  (script ??= new Promise<void>((resolve, reject) => {
    if (window.turnstile) return resolve();
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { script = undefined; reject(new Error('load')); };
    document.head.appendChild(s);
  }));

/** Resolves to a one-time token (single use, valid for minutes), or undefined when no check is configured. */
export async function humanToken(): Promise<string | undefined> {
  const key = await config();
  if (!key) return undefined;
  try {
    await load();
  } catch {
    throw new Error('Could not load the human check. Please check your connection and try again.');
  }
  return new Promise<string>((resolve, reject) => {
    // Shown (bottom right) only if Cloudflare needs the visitor to click something.
    const box = document.createElement('div');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Human check');
    box.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:80';
    document.body.appendChild(box);
    let id: string | undefined;
    const done = () => { try { if (id) window.turnstile?.remove(id); } catch { /* already gone */ } box.remove(); };
    const timer = window.setTimeout(() => { done(); reject(new Error('The human check timed out. Please try again.')); }, 30_000);
    try {
      id = window.turnstile!.render(box, {
        sitekey: key,
        appearance: 'interaction-only',
        callback: (t: string) => { window.clearTimeout(timer); done(); resolve(t); },
        // The code (for example 110200 = this hostname is not listed on the widget) is shown and logged so
        // the site owner can tell a mis-set widget from a visitor problem. https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/
        'error-callback': (code?: string | number) => {
          window.clearTimeout(timer);
          done();
          console.warn('[turnstile] widget error', code);
          reject(new Error(`The human check failed${code ? ` (code ${code})` : ''}. Please try again.`));
        },
        'timeout-callback': () => { window.clearTimeout(timer); done(); reject(new Error('The human check expired. Please try again.')); },
      });
    } catch {
      window.clearTimeout(timer);
      done();
      reject(new Error('The human check could not start. Please try again.'));
    }
  });
}
