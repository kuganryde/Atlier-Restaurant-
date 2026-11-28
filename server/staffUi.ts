import type { ReservationRecord } from '../src/shared/booking.ts';
import { VENUE } from '../src/shared/venue.ts';
import { esc } from './emailTemplate.ts';
import type { Role } from './staffAuth.ts';

// Shared look and building blocks for every dashboard page. Server-rendered, no JavaScript, so the
// site's strict Content-Security-Policy stays as it is.

export { esc };

export const css = `*{box-sizing:border-box}body{margin:0;background:#11100e;color:#d8d1c5;font:14px/1.5 Arial,sans-serif;font-variant-numeric:tabular-nums}
a{color:#e3c9a0}h1,h2,h3{font-family:Georgia,serif;font-weight:400;color:#f3efe6;margin:0}
.wrap{max-width:1180px;margin:0 auto;padding:20px}
header.bar{display:flex;flex-wrap:wrap;gap:14px;justify-content:space-between;align-items:center;border-bottom:1px solid #3a332b;padding-bottom:14px;margin-bottom:18px}
.brand{font:22px Georgia,serif;letter-spacing:.14em;text-transform:uppercase;color:#f3efe6}.brand b{color:#d9954a;font-weight:400}.brand small{display:block;font:11px Arial;letter-spacing:.24em;color:#a39b8e}
.nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.btn,button{display:inline-block;min-height:34px;padding:6px 14px;border:1px solid #6b5638;border-radius:999px;background:transparent;color:#e3c9a0;font:600 11px Arial;letter-spacing:.12em;text-transform:uppercase;text-decoration:none;cursor:pointer}
button.pri,.btn.pri{background:linear-gradient(135deg,#e8963f,#c9692a);border:0;color:#1a1109}
button.danger{border-color:#8a4a3a;color:#f0a58a}button.sm{min-height:28px;padding:3px 10px;font-size:10px}
input,select,textarea{background:#0f0e0c;color:#f3efe6;border:1px solid #3a332b;padding:7px 9px;font:14px Arial;max-width:100%}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 18px}
.tile{border:1px solid #3a332b;background:#171513;padding:12px 14px}.tile .n{font:300 28px Georgia,serif;color:#e3a867;line-height:1.1}.tile .l{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#a39b8e}
section{margin:0 0 22px}section>h2{font-size:20px;margin:0 0 8px;display:flex;justify-content:space-between;align-items:baseline;gap:10px}
section>h2 small{font:12px Arial;color:#a39b8e;letter-spacing:.06em}
table{width:100%;border-collapse:collapse;background:#171513;border:1px solid #3a332b}
th{font:600 10px Arial;letter-spacing:.16em;text-transform:uppercase;color:#a39b8e;text-align:left;padding:8px 10px;border-bottom:1px solid #3a332b}
td{padding:9px 10px;border-top:1px solid #2a2520;vertical-align:top}tr.off td{opacity:.5}
.who b{color:#f3efe6;font-weight:600}.sub{color:#a39b8e;font-size:12px}
.badge{display:inline-block;margin:0 4px 3px 0;padding:1px 8px;border-radius:999px;font:600 10px Arial;letter-spacing:.1em;text-transform:uppercase;border:1px solid #5a4a33;color:#e3c9a0}
.badge.ok{background:#1f2a1c;border-color:#4d6b43;color:#b7d9a8}.badge.warn{background:#2a2116;border-color:#b87f3e;color:#e3a867}.badge.bad{background:#2a1713;border-color:#8a4a3a;color:#f0a58a}
.note-g{color:#f3efe6}.note-s{color:#e3a867;font-style:italic}
.acts{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.acts form{margin:0}.acts input[type=text]{width:150px;padding:4px 7px;font-size:12px}
details{margin:0 0 10px}summary{cursor:pointer;color:#e3c9a0}
.msg{border:1px solid #4d6b43;background:#1f2a1c;color:#b7d9a8;padding:9px 14px;margin:0 0 14px}.msg.err{border-color:#8a4a3a;background:#2a1713;color:#f0a58a}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}.grid label{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#a39b8e}.grid label input,.grid label select{display:block;width:100%;margin-top:3px;text-transform:none;letter-spacing:0}
.login{max-width:380px;margin:12vh auto}.login input{width:100%;margin:8px 0 14px;min-height:42px}
.hint{color:#a39b8e;font-size:12px}
@media (max-width:760px){.tbl{overflow-x:auto}}
@media print{body{background:#fff;color:#000}.noprint,.acts,details.add{display:none!important}table,.tile{background:#fff;border-color:#999}h1,h2,h3,.who b,.tile .n,.note-g{color:#000}td,th,.sub{color:#222}.badge{border-color:#555;color:#000;background:#fff}}
/* tabs, bars and report charts */
.tabs{display:flex;gap:4px;flex-wrap:wrap;margin:-4px 0 18px;border-bottom:1px solid #2a2520}
.tabs a{padding:9px 16px;text-decoration:none;color:#a39b8e;font:600 11px Arial;letter-spacing:.14em;text-transform:uppercase;border-bottom:2px solid transparent;margin-bottom:-1px}
.tabs a:hover{color:#f3efe6}.tabs a[aria-current=page]{color:#e3a867;border-bottom-color:#d9954a}
.chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
.chips a{padding:5px 12px;border:1px solid #3a332b;border-radius:999px;text-decoration:none;color:#a39b8e;font:600 11px Arial;letter-spacing:.1em;text-transform:uppercase}
.chips a[aria-current=true]{border-color:#d9954a;color:#e3a867;background:#2a1d14}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.card{border:1px solid #3a332b;background:#171513;padding:14px 16px}.card h3{font-size:17px;margin:0 0 4px}.card p.hint{margin:0 0 10px}
.delta{font:600 11px Arial;letter-spacing:.06em;color:#a39b8e}.delta.up{color:#b7d9a8}.delta.down{color:#f0a58a}
.bars{list-style:none;margin:0;padding:0;display:grid;gap:7px}
.bars li{display:grid;grid-template-columns:minmax(70px,170px) 1fr auto;gap:10px;align-items:center}
.bars .t{font-size:12px;color:#d8d1c5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bars .track{height:10px;border-radius:5px;background:#26211c;overflow:hidden}
.bars .fill{display:block;height:100%;background:#d9954a;border-radius:0 5px 5px 0}
.bars .v{font-size:12px;color:#f3efe6;min-width:56px;text-align:right}
.daily{width:100%;height:150px;display:block}.daily .cap{fill:#26211c}.daily .sold{fill:#d9954a}.daily g:hover .sold{fill:#e8a95f}.daily g:hover .cap{fill:#3a3027}
.daily text{fill:#a39b8e;font:10px Arial}.daily line{stroke:#2a2520;stroke-width:1}
.scroll-x{overflow-x:auto}.card.wide{grid-column:1/-1}
.agent{display:grid;gap:8px}.agent .top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.meter{height:6px;border-radius:3px;background:#26211c;overflow:hidden}.meter span{display:block;height:100%;background:#d9954a}.meter.hot span{background:#c9692a}
.kv{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:13px}.kv dt{color:#a39b8e}.kv dd{margin:0;color:#f3efe6}
pre.rep{white-space:pre-wrap;font:13px/1.6 Arial;color:#d8d1c5;background:#171513;border:1px solid #3a332b;padding:14px;margin:0}
.warn-banner{border:1px solid #b87f3e;background:#2a2116;color:#e3a867;padding:10px 14px;margin:0 0 14px}
`;

export const page = (title: string, body: string, status = 200) => ({ status, html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · ${esc(VENUE.name)} Staff</title><style>${css}</style></head><body>${body}</body></html>` });

export const loginPage = (error = '', status = 200) =>
  page('Staff sign in', `<div class="login"><div class="brand">Atelier <b>Ochre</b><small>Staff</small></div><h1 style="margin:18px 0 6px">Sign in</h1>${error ? `<div class="msg err">${esc(error)}</div>` : ''}
<form method="post" action="/staff/login"><label for="pw" class="hint">Password</label><input id="pw" type="password" name="password" autocomplete="current-password" required autofocus><button class="pri" type="submit">Sign in</button></form></div>`, status);

export const isDate = (d: unknown): d is string => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};


export const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`;
export const timeLabel = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: VENUE.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
export const pct = (n: number | null, d = 0) => (n === null ? '–' : `${(n * 100).toFixed(d)}%`);
export const myr = (n: number) => `RM ${Math.round(n).toLocaleString('en-US')}`;
export const usd = (n: number) => `$${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;

export type Tab = 'service' | 'reports' | 'guests' | 'agents' | 'controls';
const TABS: { tab: Tab; label: string; href: string; admin: boolean }[] = [
  { tab: 'service', label: 'Service', href: '/staff', admin: false },
  { tab: 'guests', label: 'Guests', href: '/staff/guests', admin: false },
  { tab: 'reports', label: 'Reports', href: '/staff/reports', admin: true },
  { tab: 'agents', label: 'Agents', href: '/staff/agents', admin: true },
  { tab: 'controls', label: 'Controls', href: '/staff/controls', admin: true },
];
export const tabsNav = (active: Tab, role: Role) =>
  `<nav class="tabs noprint" aria-label="Dashboard sections">${TABS.filter((t) => !t.admin || role === 'admin').map((t) => `<a href="${t.href}"${t.tab === active ? ' aria-current="page"' : ''}>${t.label}</a>`).join('')}</nav>`;

export const signOutForm = (csrf: string) => `<form method="post" action="/staff/logout" style="margin:0"><input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit">Sign out</button></form>`;

/** The frame for every tab except Service (which has its own date controls in the header). */
export function frame(o: { title: string; tab: Tab; role: Role; csrf: string; body: string; notice?: { text: string; err?: boolean }; heading?: string }) {
  return page(
    o.title,
    `<div class="wrap"><header class="bar"><div class="brand">Atelier <b>Ochre</b><small>${o.role === 'admin' ? 'Admin dashboard' : 'Service dashboard'}</small></div><div class="nav noprint">${signOutForm(o.csrf)}</div></header>
${tabsNav(o.tab, o.role)}
${o.notice ? `<div class="msg${o.notice.err ? ' err' : ''}" role="status">${esc(o.notice.text)}</div>` : ''}
${o.heading ? `<h1 style="margin:0 0 14px;font-size:28px">${esc(o.heading)}</h1>` : ''}
${o.body}</div>`,
  );
}

export const tile = (n: string | number, label: string, sub = '') => `<div class="tile"><div class="n">${esc(String(n))}</div><div class="l">${esc(label)}</div>${sub ? `<div class="delta">${sub}</div>` : ''}</div>`;

/** "▲ 12% vs previous period": direction is in the words and the arrow, never colour alone. */
export function delta(cur: number | null, prev: number | null, opts: { invert?: boolean; unit?: 'pct' | 'pts' } = {}): string {
  if (cur === null || prev === null || (prev === 0 && cur === 0)) return '';
  if (opts.unit === 'pts') {
    const d = (cur - prev) * 100;
    if (Math.abs(d) < 0.5) return '<span class="delta">no change vs previous</span>';
    const good = opts.invert ? d < 0 : d > 0;
    return `<span class="delta ${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(0)} pts vs previous</span>`;
  }
  if (prev === 0) return '<span class="delta">new vs previous</span>';
  const d = ((cur - prev) / prev) * 100;
  if (Math.abs(d) < 0.5) return '<span class="delta">no change vs previous</span>';
  const good = opts.invert ? d < 0 : d > 0;
  return `<span class="delta ${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(0)}% vs previous</span>`;
}

/** Horizontal bars for a ranked or categorical measure. One colour: identity is carried by the label, not by hue. */
export function bars(items: { label: string; value: number; display: string }[], max?: number): string {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return `<ul class="bars">${items.map((i) => `<li><span class="t" title="${esc(i.label)}">${esc(i.label)}</span><span class="track" aria-hidden="true"><span class="fill" style="width:${Math.max(0, Math.min(100, (i.value / top) * 100)).toFixed(1)}%"></span></span><span class="v">${esc(i.display)}</span></li>`).join('')}</ul>`;
}

/** One night per bar: seats sold (ochre) inside the seats on sale (the track). Hover for the exact numbers. */
export function dailyChart(days: { date: string; covers: number; seats: number }[]): string {
  if (!days.length) return '<p class="hint">No open nights in this range.</p>';
  const W = Math.max(320, days.length * 14);
  const H = 150;
  const base = H - 20;
  const top = Math.max(1, ...days.map((d) => d.seats));
  const bw = 8;
  const bar = (d: { date: string; covers: number; seats: number }, i: number) => {
    const x = 6 + i * 14;
    const hSeats = Math.max(2, (d.seats / top) * (base - 8));
    const hSold = d.covers ? Math.max(2, (Math.min(d.covers, d.seats || d.covers) / top) * (base - 8)) : 0;
    const label = i % Math.ceil(days.length / 12) === 0 ? `<text x="${i === 0 ? x : x + bw / 2}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : 'middle'}">${esc(d.date.slice(5))}</text>` : '';
    return `<g><title>${esc(d.date)}: ${d.covers} of ${d.seats} seats</title><rect class="cap" x="${x}" y="${base - hSeats}" width="${bw}" height="${hSeats}" rx="2"/><rect class="sold" x="${x}" y="${base - hSold}" width="${bw}" height="${hSold}" rx="2"/><rect x="${x - 3}" y="0" width="${bw + 6}" height="${base}" fill="transparent"/>${label}</g>`;
  };
  return `<div class="scroll-x"><svg class="daily" role="img" aria-label="Seats sold per open night" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMid meet" style="min-width:${Math.min(W, 900)}px"><line x1="0" y1="${base}" x2="${W}" y2="${base}"/>${days.map(bar).join('')}</svg></div>`;
}

export const resKey = (r: ReservationRecord) => `${r.date} ${r.seating}`;

// ---------------- CSV ----------------

/** Quote every cell and neutralise spreadsheet formulas (a guest typing =HYPERLINK(...) as a "name"). */
const cell = (v: unknown) => {
  let s = String(v ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export function toCsv(rows: ReservationRecord[]): string {
  const head = ['date', 'seating', 'id', 'name', 'email', 'phone', 'party', 'experience', 'status', 'reconfirmed', 'attendance', 'guest_notes', 'staff_note'];
  const lines = rows.map((r) => [r.date, r.seating, r.id, r.name, r.email, r.phone, r.party, r.experience, r.status ?? 'active', r.reconfirmedAt ? 'yes' : 'no', r.attendance ?? '', r.notes, r.staffNote].map(cell).join(','));
  return [head.map(cell).join(','), ...lines].join('\r\n') + '\r\n';
}

