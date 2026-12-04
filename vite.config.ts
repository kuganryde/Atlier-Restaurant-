import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';

/**
 * When the website is hosted apart from its API (Vercel + VPS), the page must be allowed to call that one API
 * origin. The policy is added to the built page as a <meta> so it always matches VITE_API_BASE.
 * (frame-ancestors cannot be set from a <meta>; vercel.json sends X-Frame-Options instead.)
 */
function contentSecurityPolicy(apiBase: string): Plugin {
  return {
    name: 'ochre-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const csp = [
        "default-src 'self'",
        "script-src 'self' https://challenges.cloudflare.com",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "img-src 'self' data:",
        `connect-src 'self' ${apiBase} https://challenges.cloudflare.com`.replace('  ', ' '),
        'frame-src https://challenges.cloudflare.com',
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ');
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);
    },
  };
}

export default defineConfig(({ mode }) => {
  const apiBase = (loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE || '').trim().replace(/\/$/, '');
  if (apiBase && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(apiBase)) throw new Error('VITE_API_BASE must look like https://api.example.com');
  return {
    plugins: [react(), tailwindcss(), ...(apiBase ? [contentSecurityPolicy(apiBase)] : [])],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || '.', '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
