import { VENUE, addressLine } from '../src/shared/venue.ts';
import { siteUrl } from './env.ts';

// Table-based, inline-styled HTML: the only layout that survives Outlook, Gmail and Apple Mail.
// Palette and type follow the website: ink background, ochre accent, Newsreader serif (Georgia fallback).

/** Guest-supplied text goes into HTML: escape it, always. */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const C = {
  page: '#0c0b09',
  ink: '#11100e',
  card: '#171513',
  line: '#2a2520',
  gold: '#d9954a',
  goldHi: '#e3a867',
  goldLine: '#5a4a33',
  ivory: '#f3efe6',
  body: '#d8d1c5',
  muted: '#a39b8e',
};
const SERIF = "'Newsreader',Georgia,'Times New Roman',serif";
const SANS = "'Hanken Grotesk','Helvetica Neue',Arial,sans-serif";

export const p = (html: string, extra = '') =>
  `<p style="margin:0 0 16px;font-family:${SANS};font-size:15px;line-height:1.7;font-weight:300;color:${C.body};${extra}">${html}</p>`;

export const ornament = () => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0"><tr>
<td style="border-top:1px solid ${C.goldLine};font-size:0;line-height:0" width="46%">&nbsp;</td>
<td align="center" style="padding:0 14px;font-family:${SERIF};font-size:12px;line-height:12px;color:${C.gold}">&#9670;</td>
<td style="border-top:1px solid ${C.goldLine};font-size:0;line-height:0" width="46%">&nbsp;</td></tr></table>`;

/** Label/value rows in a bordered card. */
export const detailCard = (rows: [string, string][], highlightFirst = false) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.card}" style="background:${C.card};border:1px solid ${C.goldLine};margin:0 0 24px">${rows
    .map(
      ([k, v], i) => `<tr>
<td style="padding:14px 20px;${i ? `border-top:1px solid ${C.line};` : ''}font-family:${SANS};font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:${C.muted};white-space:nowrap" valign="top">${esc(k)}</td>
<td align="right" style="padding:14px 20px;${i ? `border-top:1px solid ${C.line};` : ''}font-family:${SERIF};font-size:${highlightFirst && i === 0 ? '20px' : '17px'};color:${highlightFirst && i === 0 ? C.goldHi : C.ivory};letter-spacing:${highlightFirst && i === 0 ? '.06em' : '0'};${highlightFirst && i === 0 ? 'white-space:nowrap;' : ''}" valign="top">${esc(v)}</td></tr>`,
    )
    .join('')}</table>`;

/** "Bulletproof" button: a bordered table cell works where padding on <a> does not (Outlook). */
export const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px"><tr>
<td align="center" bgcolor="${C.gold}" style="background:${C.gold};background-image:linear-gradient(135deg,#e8963f,#c9692a);border-radius:999px">
<a href="${esc(href)}" style="display:inline-block;padding:15px 34px;font-family:${SANS};font-size:12px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#1a1109;text-decoration:none">${esc(label)}</a></td></tr></table>`;

export interface Layout {
  title: string; // document title
  preheader: string; // inbox preview text
  eyebrow: string;
  heading: string;
  body: string; // already-escaped HTML
  banner?: boolean; // hero photo under the wordmark
  footerNote?: string; // already-escaped HTML, e.g. unsubscribe link
}

export function layout(o: Layout): string {
  const base = siteUrl();
  const phone = VENUE.phone ? `<br>${esc(VENUE.phone)}` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${esc(o.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@300;400;600&family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400&display=swap" rel="stylesheet">
<style>
body{margin:0;padding:0;background:${C.page}}
a{color:${C.goldHi}}
@media (max-width:620px){.px{padding-left:24px!important;padding-right:24px!important}.h1{font-size:30px!important}.wordmark{font-size:22px!important}}
</style></head>
<body bgcolor="${C.page}" style="margin:0;padding:0;background:${C.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.page}">${esc(o.preheader)}${'&nbsp;&zwnj;'.repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.ink}" style="width:100%;max-width:600px;background:${C.ink};border:1px solid ${C.line}">
<tr><td height="3" bgcolor="${C.gold}" style="height:3px;line-height:3px;font-size:3px;background:${C.gold};background-image:linear-gradient(90deg,#b87f3e,#e3a867,#b87f3e)">&nbsp;</td></tr>
<tr><td align="center" class="px" style="padding:38px 40px 26px">
<div class="wordmark" style="font-family:${SERIF};font-size:26px;font-weight:300;letter-spacing:.22em;text-transform:uppercase;color:${C.ivory}">Atelier <span style="color:${C.gold}">Ochre</span></div>
<div style="margin-top:8px;font-family:${SANS};font-size:10px;letter-spacing:.34em;text-transform:uppercase;color:${C.muted}">${esc(VENUE.tagline)} &nbsp;&middot;&nbsp; ${esc(VENUE.city)}</div>
</td></tr>
${o.banner ? `<tr><td style="font-size:0;line-height:0"><img src="${base}/images/email-banner.jpg" width="600" alt="Charred langoustine in curry-leaf emulsion, wreathed in smoke" style="display:block;width:100%;height:auto;border:0;background:${C.card}"></td></tr>` : ''}
<tr><td class="px" style="padding:40px 48px 8px">
<div style="font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:.3em;text-transform:uppercase;color:${C.goldHi};margin-bottom:14px">${esc(o.eyebrow)}</div>
<h1 class="h1" style="margin:0 0 6px;font-family:${SERIF};font-size:36px;line-height:1.15;font-weight:300;letter-spacing:-.01em;color:#f6f1e7">${esc(o.heading)}</h1>
${ornament()}
${o.body}
</td></tr>
<tr><td class="px" style="padding:12px 48px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid ${C.goldLine};padding-top:26px;font-family:${SANS};font-size:12px;line-height:1.8;color:${C.muted}" align="center">
<span style="font-family:${SERIF};font-size:15px;letter-spacing:.2em;text-transform:uppercase;color:${C.body}">Atelier Ochre</span><br>
${esc(addressLine())}, ${esc(VENUE.country)}${phone}<br>
${esc(VENUE.hours.days)} &nbsp;&middot;&nbsp; Dinner ${esc(VENUE.hours.dinner)} ${esc(VENUE.timeZoneLabel)}<br>
<a href="mailto:${esc(VENUE.email)}" style="color:${C.goldHi};text-decoration:none">${esc(VENUE.email)}</a>
${o.footerNote ? `<br><br><span style="font-size:11px;color:#8f877b">${o.footerNote}</span>` : ''}
</td></tr></table></td></tr>
</table></td></tr></table></body></html>`;
}
