import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  EXPERIENCES,
  PARTY_SIZES,
  SEATINGS,
  SEATS_PER_SEATING,
  addDays,
  formatDate,
  isOpenDay,
  slotStartMs,
  todayLocal,
  type ReservationRecord,
  type WaitlistEntry,
} from '../src/shared/booking.ts';
import { VENUE } from '../src/shared/venue.ts';
import * as store from './store.ts';
import { createReservation } from './bookingService.ts';
import { cancelBooking } from './bookingActions.ts';
import { activeProvider, aiEnabled } from './agent/deepseek.ts';
import { providerCallsToday } from './agent/abuse.ts';
import { generateServiceBrief, type ServiceBriefResult } from './agent/opsAgent.ts';
import { emitN8nEvent, n8nEnabled, n8nWebhookBase, recentN8nEvents } from './n8n.ts';
import { esc } from './emailTemplate.ts';
import { WindowCounter, cfgInt } from './limits.ts';

// Staff dashboard: one shared password (STAFF_PASSWORD), a signed HttpOnly session cookie, and a
// CSRF token on every action. Server-rendered with no JavaScript so the site's strict CSP holds.
// Disabled outright (404) when STAFF_PASSWORD is unset or too short, so a forgotten env var can
// never expose an open admin page.

const MIN_PASSWORD = 12;
const SESSION_HOURS = 12;
const COOKIE = 'ao_staff';

const password = () => {
  const p = process.env.STAFF_PASSWORD ?? '';
  return p.length >= MIN_PASSWORD ? p : '';
};
export const staffEnabled = () => !!password();

// Keyed from the password itself: rotating STAFF_PASSWORD signs every session out at once.
const key = () => crypto.createHash('sha256').update(`staff-session|${process.env.UNSUBSCRIBE_SECRET ?? ''}|${password()}`).digest();
const mac = (data: string) => crypto.createHmac('sha256', key()).update(data).digest('hex');
const sha = (s: string) => crypto.createHash('sha256').update(s).digest();

/** Constant-time password check (hash both sides so length cannot leak). */
function passwordOk(given: unknown): boolean {
  const want = password();
  return !!want && typeof given === 'string' && given.length <= 200 && crypto.timingSafeEqual(sha(given), sha(want));
}

const newSession = (now = Date.now()) => {
  const exp = Math.floor(now / 1000) + SESSION_HOURS * 3600;
  const nonce = crypto.randomBytes(12).toString('hex');
  return `v1.${exp}.${nonce}.${mac(`session:${exp}.${nonce}`)}`;
};

function validSession(v: string | undefined, now = Date.now()): v is string {
  if (!v || !staffEnabled()) return false;
  const [ver, exp, nonce, tag] = v.split('.');
  if (ver !== 'v1' || !exp || !nonce || !tag || !/^\d+$/.test(exp) || Number(exp) * 1000 < now) return false;
  const a = Buffer.from(mac(`session:${exp}.${nonce}`));
  const b = Buffer.from(tag);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const csrfFor = (session: string) => mac(`csrf:${session}`).slice(0, 32);
const csrfOk = (session: string, given: unknown) => {
  if (typeof given !== 'string' || given.length !== 32) return false;
  const a = Buffer.from(csrfFor(session));
  const b = Buffer.from(given);
  return crypto.timingSafeEqual(a, b);
};

function cookieOf(req: Request): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return undefined;
}

const setCookie = (res: Response, value: string, maxAgeSec: number) =>
  res.append('Set-Cookie', `${COOKIE}=${value}; Path=/staff; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);

// ---------------- rendering ----------------

const css = `*{box-sizing:border-box}body{margin:0;background:#11100e;color:#d8d1c5;font:14px/1.5 Arial,sans-serif;font-variant-numeric:tabular-nums}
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
@media print{body{background:#fff;color:#000}.noprint,.acts,details.add{display:none!important}table,.tile{background:#fff;border-color:#999}h1,h2,h3,.who b,.tile .n,.note-g{color:#000}td,th,.sub{color:#222}.badge{border-color:#555;color:#000;background:#fff}}`;

const page = (title: string, body: string, status = 200) => ({ status, html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · ${esc(VENUE.name)} Staff</title><style>${css}</style></head><body>${body}</body></html>` });

const loginPage = (error = '', status = 200) =>
  page('Staff sign in', `<div class="login"><div class="brand">Atelier <b>Ochre</b><small>Staff</small></div><h1 style="margin:18px 0 6px">Sign in</h1>${error ? `<div class="msg err">${esc(error)}</div>` : ''}
<form method="post" action="/staff/login"><label for="pw" class="hint">Staff password</label><input id="pw" type="password" name="password" autocomplete="current-password" required autofocus><button class="pri" type="submit">Sign in</button></form></div>`, status);

const isDate = (d: unknown): d is string => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};

const stepOpen = (date: string, dir: 1 | -1): string => {
  let d = date;
  for (let i = 0; i < 8; i++) {
    d = addDays(d, dir);
    if (isOpenDay(d)) return d;
  }
  return addDays(date, dir);
};

const DIET = /allerg|gluten|nut|shellfish|dairy|lactose|vegan|vegetarian|halal|pork|pregnan|celiac|coeliac|intoleran|jain|kosher/i;
const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`;
const timeLabel = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: VENUE.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

const MESSAGES: Record<string, string> = {
  booked: 'Booking created. The guest has been emailed their confirmation.',
  cancelled: 'Booking cancelled. The guest was emailed and the waitlist has been offered the seats.',
  noted: 'Note saved.',
  marked: 'Updated.',
  config: 'Agent & automation settings saved.',
};

function actionForm(csrf: string, date: string, id: string, op: string, label: string, cls = '') {
  return `<form method="post" action="/staff/act"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="date" value="${esc(date)}"><input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="op" value="${esc(op)}"><button class="sm ${cls}" type="submit">${esc(label)}</button></form>`;
}

function bookingRow(r: ReservationRecord, csrf: string, now: number): string {
  const off = r.status === 'cancelled';
  const badges: string[] = [];
  if (off) badges.push(`<span class="badge bad">Cancelled${r.cancelledBy ? ` · ${esc(r.cancelledBy)}` : ''}</span>`);
  else {
    if (r.attendance === 'arrived') badges.push('<span class="badge ok">Arrived</span>');
    else if (r.attendance === 'noshow') badges.push('<span class="badge bad">No-show</span>');
    badges.push(r.reconfirmedAt ? '<span class="badge ok">Reconfirmed</span>' : '<span class="badge warn">Unconfirmed</span>');
    if (r.notes && DIET.test(r.notes)) badges.push('<span class="badge warn">Dietary</span>');
  }
  const started = slotStartMs(r.date, r.seating) <= now;
  const acts = off
    ? ''
    : `<div class="acts">${r.attendance === 'arrived' ? '' : actionForm(csrf, r.date, r.id, 'arrived', 'Arrived', 'pri')}${r.attendance === 'noshow' ? '' : actionForm(csrf, r.date, r.id, 'noshow', 'No-show', started ? 'danger' : '')}${r.attendance ? actionForm(csrf, r.date, r.id, 'clear', 'Undo') : ''}
<details style="margin:0"><summary class="sub">Cancel</summary><form method="post" action="/staff/act" style="margin-top:4px"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="date" value="${esc(r.date)}"><input type="hidden" name="id" value="${esc(r.id)}"><input type="hidden" name="op" value="cancel"><button class="sm danger" type="submit">Confirm cancel &amp; email guest</button></form></details></div>
<form method="post" action="/staff/act" class="acts" style="margin-top:5px"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="date" value="${esc(r.date)}"><input type="hidden" name="id" value="${esc(r.id)}"><input type="hidden" name="op" value="note"><input type="text" name="note" maxlength="300" placeholder="Staff note" value="${esc(r.staffNote ?? '')}" aria-label="Staff note for ${esc(r.name)}"><button class="sm" type="submit">Save</button></form>`;
  return `<tr class="${off ? 'off' : ''}"><td class="who"><b>${esc(r.name)}</b><div class="sub">${esc(r.id)}</div>${r.phone ? `<div><a href="${esc(telHref(r.phone))}">${esc(r.phone)}</a></div>` : ''}<div class="sub">${esc(r.email)}</div></td>
<td><b style="color:#f3efe6">${r.party}</b></td><td>${esc(r.experience)}</td>
<td>${r.notes ? `<div class="note-g">${esc(r.notes)}</div>` : '<span class="sub">–</span>'}${r.staffNote ? `<div class="note-s">${esc(r.staffNote)}</div>` : ''}</td>
<td>${badges.join('')}</td><td>${acts}</td></tr>`;
}

function waitRow(e: WaitlistEntry): string {
  const st = e.status === 'offered' ? `<span class="badge warn">Offered ${esc(e.offerSeating ?? '')} until ${esc(e.offerExpiresAt ? timeLabel(e.offerExpiresAt) : '')}</span>` : '<span class="badge">Waiting</span>';
  return `<tr><td class="who"><b>${esc(e.name)}</b><div class="sub">${esc(e.id)}</div></td><td>${e.party}</td><td>${esc(e.seating === 'any' ? 'Any seating' : e.seating)}</td><td>${esc(e.experience)}</td><td>${e.phone ? `<a href="${esc(telHref(e.phone))}">${esc(e.phone)}</a><br>` : ''}<span class="sub">${esc(e.email)}</span></td><td>${st}</td></tr>`;
}

function dashboard(date: string, csrf: string, notice?: { text: string; err?: boolean }, now = Date.now(), aiBrief?: ServiceBriefResult) {
  const today = todayLocal(new Date(now));
  const all = store.reservationsOn(date);
  const active = all.filter((r) => r.status !== 'cancelled');
  const off = all.filter((r) => r.status === 'cancelled');
  const wait = store.waitlistOn(date);
  const av = store.availability(date, now);
  const covers = active.reduce((n, r) => n + r.party, 0);
  const unconfirmed = active.filter((r) => !r.reconfirmedAt).length;
  const st = store.attendanceStats(addDays(today, -30), today);
  const decided = st.arrived + st.noshow;
  const noShowRate = decided ? `${Math.round((st.noshow / decided) * 100)}%` : '–';

  const tiles = `<div class="tiles">
<div class="tile"><div class="n">${covers}</div><div class="l">Covers booked</div></div>
${av.map((a) => `<div class="tile"><div class="n">${a.seatsLeft}</div><div class="l">Seats left · ${esc(a.seating)}</div></div>`).join('')}
<div class="tile"><div class="n">${unconfirmed}</div><div class="l">Unconfirmed</div></div>
<div class="tile"><div class="n">${wait.length}</div><div class="l">On waitlist</div></div></div>
<details class="noprint"><summary>Last 30 days</summary><div class="tiles" style="margin-top:8px">
<div class="tile"><div class="n">${st.covers}</div><div class="l">Covers booked</div></div>
<div class="tile"><div class="n">${st.arrived}</div><div class="l">Arrived (marked)</div></div>
<div class="tile"><div class="n">${noShowRate}</div><div class="l">No-show rate (marked)</div></div>
<div class="tile"><div class="n">${st.autoReleased}</div><div class="l">Seats auto-released</div></div></div></details>`;

  const seatings = SEATINGS.map((s) => {
    const rows = active.filter((r) => r.seating === s);
    const taken = rows.reduce((n, r) => n + r.party, 0);
    return `<section><h2>${esc(s)} ${esc(VENUE.timeZoneLabel)} <small>${taken} of ${SEATS_PER_SEATING} seats · ${rows.length} booking${rows.length === 1 ? '' : 's'}</small></h2>
${rows.length ? `<div class="tbl"><table><tr><th>Guest</th><th>Party</th><th>Experience</th><th>Notes</th><th>Status</th><th>Actions</th></tr>${rows.map((r) => bookingRow(r, csrf, now)).join('')}</table></div>` : '<p class="hint">No bookings for this seating.</p>'}</section>`;
  }).join('');

  const cancelled = off.length ? `<details><summary>Cancelled (${off.length})</summary><div class="tbl"><table><tr><th>Guest</th><th>Party</th><th>Experience</th><th>Notes</th><th>Status</th><th></th></tr>${off.map((r) => bookingRow(r, csrf, now)).join('')}</table></div></details>` : '';
  const waitlist = wait.length ? `<section><h2>Waitlist <small>first in line at the top</small></h2><div class="tbl"><table><tr><th>Guest</th><th>Party</th><th>Wants</th><th>Experience</th><th>Contact</th><th>Status</th></tr>${wait.map(waitRow).join('')}</table></div></section>` : '';

  const upcoming: string[] = [];
  for (let i = 0; upcoming.length < 10 && i < 60; i++) {
    const d = addDays(today, i);
    if (isOpenDay(d)) upcoming.push(d);
  }
  const outlook = `<details class="noprint"><summary>Next 10 service nights</summary><div class="tbl"><table><tr><th>Night</th>${SEATINGS.map((s) => `<th>Seats left · ${esc(s)}</th>`).join('')}</tr>${upcoming.map((d) => `<tr><td><a href="/staff?date=${d}">${esc(formatDate(d))}</a></td>${store.availability(d, now).map((a) => `<td>${a.seatsLeft}</td>`).join('')}</tr>`).join('')}</table></div></details>`;

  const addForm = `<details class="add noprint"><summary>Add a phone or walk-in booking</summary><form method="post" action="/staff/book" style="margin-top:10px"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="date" value="${esc(date)}">
<div class="grid"><label>Seating<select name="seating">${SEATINGS.map((s) => `<option>${esc(s)}</option>`).join('')}</select></label>
<label>Guests<select name="party">${PARTY_SIZES.map((n) => `<option value="${n}"${n === 2 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
<label>Experience<select name="experience">${EXPERIENCES.map((e) => `<option>${esc(e)}</option>`).join('')}</select></label>
<label>Name<input name="name" required maxlength="80"></label><label>Email<input name="email" type="email" required maxlength="254"></label>
<label>Phone<input name="phone" maxlength="30"></label><label>Notes (allergies, occasion)<input name="notes" maxlength="500"></label></div>
<p class="hint">The guest is emailed a normal confirmation with a link to change or cancel. Same seat limits as the website: you cannot oversell.</p><button class="pri" type="submit">Create booking</button></form></details>`;

  const briefPanel = `<section class="noprint" style="border:1px solid #5a4a33;background:#171513;padding:14px 16px">
<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
<div><h2 style="font-size:18px;margin:0">AI Operations &amp; Kitchen Prep Brief</h2><p class="hint" style="margin:2px 0 0">Summarises covers, dietary/allergen prep, and unconfirmed follow-ups for ${esc(formatDate(date))}.</p></div>
<form method="post" action="/staff/brief" style="margin:0"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="date" value="${esc(date)}"><button class="pri" type="submit">Generate AI Brief</button></form>
</div>
${aiBrief ? `<div style="margin-top:12px;padding-top:12px;border-top:1px solid #2a2520"><div class="sub" style="margin-bottom:6px">Generated by <b style="color:#e3a867">${esc(aiBrief.provider)}</b> · ${aiBrief.covers}/${aiBrief.capacity} covers (${aiBrief.occupancyPct}%) · ${aiBrief.dietaryFlags.length} dietary flag(s)</div><pre style="margin:0;white-space:pre-wrap;font:13px/1.6 Arial,sans-serif;color:#f3efe6">${esc(aiBrief.brief)}</pre></div>` : ''}
</section>`;

  const prev = stepOpen(date, -1);
  const next = stepOpen(date, 1);
  return page(`Service ${date}`, `<div class="wrap"><header class="bar"><div class="brand">Atelier <b>Ochre</b><small>Service dashboard</small></div>
<div class="nav noprint"><a class="btn" href="/staff?date=${prev}">&larr; ${esc(formatDate(prev))}</a><a class="btn" href="/staff?date=${today}">Today</a><a class="btn" href="/staff?date=${next}">${esc(formatDate(next))} &rarr;</a>
<form method="get" action="/staff" style="margin:0"><input type="date" name="date" value="${esc(date)}" aria-label="Go to date"><button class="sm" type="submit">Go</button></form>
<a class="btn" href="/staff/reports">Reports</a><a class="btn" href="/staff/agents">Agents &amp; n8n</a><a class="btn" href="/staff/export.csv?date=${esc(date)}">CSV</a><form method="post" action="/staff/logout" style="margin:0"><input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit">Sign out</button></form></div></header>
${notice ? `<div class="msg${notice.err ? ' err' : ''}">${esc(notice.text)}</div>` : ''}
<h1 style="margin:0 0 12px;font-size:28px">${esc(formatDate(date))}${isOpenDay(date) ? '' : ' <small class="hint">(closed night)</small>'}</h1>
${tiles}${briefPanel}${seatings}${cancelled}${waitlist}${addForm}${outlook}</div>`);
}

function reportsPage(csrf: string, days = 30) {
  const rep = store.reportSummary(days);
  const srcRows = Object.entries(rep.bySource).sort((a, b) => b[1].covers - a[1].covers);
  const expRows = Object.entries(rep.byExperience).sort((a, b) => b[1].covers - a[1].covers);
  const seatRows = Object.entries(rep.bySeating);
  return page(
    'Reservation Reports',
    `<div class="wrap"><header class="bar"><div class="brand">Atelier <b>Ochre</b><small>Reports &amp; Analytics</small></div>
<div class="nav noprint"><a class="btn" href="/staff">&larr; Service</a><a class="btn" href="/staff/agents">Agents &amp; n8n</a><a class="btn" href="/staff/reports/export.csv">Export 30d CSV</a>
<form method="post" action="/staff/logout" style="margin:0"><input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit">Sign out</button></form></div></header>
<h1 style="margin:0 0 12px;font-size:28px">Reservation &amp; Agent Performance (${days}-Day Window)</h1>
<p class="hint" style="margin:0 0 16px">Range: ${esc(rep.from)} to ${esc(rep.to)} · Generated ${esc(rep.generatedAt.slice(0, 19).replace('T', ' '))} UTC</p>
<div class="tiles">
  <div class="tile"><div class="n">${rep.totals.covers}</div><div class="l">Active covers</div></div>
  <div class="tile"><div class="n">${rep.totals.occupancyPct}%</div><div class="l">Occupancy (${days}d)</div></div>
  <div class="tile"><div class="n">${rep.totals.reconfirmRatePct}%</div><div class="l">Reconfirmed</div></div>
  <div class="tile"><div class="n">${rep.totals.noShowRatePct}%</div><div class="l">No-show rate</div></div>
  <div class="tile"><div class="n">${rep.totals.autoReleasedBookings}</div><div class="l">Auto-released</div></div>
  <div class="tile"><div class="n">${rep.waitlist.waiting + rep.waitlist.offered}</div><div class="l">Active waitlist</div></div>
  <div class="tile"><div class="n">${rep.inquiries.total}</div><div class="l">Private enquiries</div></div>
</div>
<section><h2>Bookings by Channel <small>AI Concierge vs Web Form vs Staff vs Waitlist</small></h2>
<div class="tbl"><table><tr><th>Channel</th><th>Bookings</th><th>Covers</th><th>Share</th></tr>
${srcRows.length ? srcRows.map(([k, v]) => `<tr><td><span class="badge ${k === 'ai' ? 'ok' : ''}">${esc(k.toUpperCase())}</span></td><td>${v.bookings}</td><td><b>${v.covers}</b></td><td>${rep.totals.covers ? Math.round((v.covers / rep.totals.covers) * 100) : 0}%</td></tr>`).join('') : '<tr><td colspan="4" class="hint">No bookings in window yet.</td></tr>'}
</table></div></section>
<section><h2>Seating &amp; Experience Breakdown</h2>
<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
  <div class="tbl"><table><tr><th>Seating</th><th>Bookings</th><th>Covers</th></tr>${seatRows.map(([k, v]) => `<tr><td>${esc(k)} MYT</td><td>${v.bookings}</td><td><b>${v.covers}</b></td></tr>`).join('')}</table></div>
  <div class="tbl"><table><tr><th>Experience</th><th>Bookings</th><th>Covers</th></tr>${expRows.length ? expRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.bookings}</td><td><b>${v.covers}</b></td></tr>`).join('') : '<tr><td colspan="3" class="hint">No bookings yet.</td></tr>'}</table></div>
</div></section>
<section><h2>Next 10 Open Service Nights</h2>
<div class="tbl"><table><tr><th>Date</th><th>Covers</th><th>Occupancy</th><th>17:30 Left</th><th>20:45 Left</th><th>Waitlist</th></tr>
${rep.upcomingNights.map((n) => `<tr><td><a href="/staff?date=${n.date}">${esc(formatDate(n.date))}</a></td><td>${n.covers} / ${n.capacity}</td><td><span class="badge ${n.occupancyPct >= 80 ? 'ok' : n.occupancyPct >= 40 ? 'warn' : ''}">${n.occupancyPct}%</span></td><td>${n.seatings[0]?.seatsLeft ?? 0}</td><td>${n.seatings[1]?.seatsLeft ?? 0}</td><td>${n.waitlistCount}</td></tr>`).join('')}
</table></div></section>
<section><h2>Recent Private Dining Enquiries <small>${rep.inquiries.total} total</small></h2>
<div class="tbl"><table><tr><th>Ref</th><th>Guest</th><th>Channel</th><th>Message</th><th>Received</th></tr>
${rep.inquiries.recent.length ? rep.inquiries.recent.map((q) => `<tr><td class="sub">${esc(q.id)}</td><td class="who"><b>${esc(q.name)}</b><div class="sub">${esc(q.email)}</div></td><td><span class="badge ${q.source === 'ai' ? 'ok' : ''}">${esc((q.source || 'form').toUpperCase())}</span></td><td>${esc(q.message)}</td><td class="sub">${esc(q.createdAt.slice(0, 16).replace('T', ' '))}</td></tr>`).join('') : '<tr><td colspan="5" class="hint">No private dining enquiries yet.</td></tr>'}
</table></div></section>
</div>`,
  );
}

function agentsPage(csrf: string, notice?: { text: string; err?: boolean }) {
  const cfg = store.getRuntimeConfig();
  const prov = activeProvider();
  const events = recentN8nEvents();
  return page(
    'Agents & n8n Control Center',
    `<div class="wrap"><header class="bar"><div class="brand">Atelier <b>Ochre</b><small>Agentic Control Center</small></div>
<div class="nav noprint"><a class="btn" href="/staff">&larr; Service</a><a class="btn" href="/staff/reports">Reports</a>
<form method="post" action="/staff/logout" style="margin:0"><input type="hidden" name="csrf" value="${esc(csrf)}"><button type="submit">Sign out</button></form></div></header>
${notice ? `<div class="msg${notice.err ? ' err' : ''}">${esc(notice.text)}</div>` : ''}
<h1 style="margin:0 0 12px;font-size:28px">AI Agents &amp; n8n Orchestration</h1>
<div class="tiles">
  <div class="tile"><div class="n" style="font-size:20px">${aiEnabled() ? 'ONLINE' : 'PAUSED'}</div><div class="l">AI Concierge</div></div>
  <div class="tile"><div class="n" style="font-size:18px">${esc(prov.provider === 'none' ? 'UNCONFIGURED' : `${prov.provider.toUpperCase()} · ${prov.model}`)}</div><div class="l">Active LLM Engine</div></div>
  <div class="tile"><div class="n">${providerCallsToday()}</div><div class="l">LLM Calls Today</div></div>
  <div class="tile"><div class="n" style="font-size:20px">${n8nEnabled() ? 'ACTIVE' : 'PAUSED'}</div><div class="l">n8n Event Bus</div></div>
</div>
<section><h2>Runtime Controls <small>Changes apply immediately without restarting the server</small></h2>
<form method="post" action="/staff/agents/config" style="border:1px solid #3a332b;background:#171513;padding:16px">
  <input type="hidden" name="csrf" value="${esc(csrf)}">
  <div class="grid">
    <label>AI Concierge Status<select name="conciergeEnabled"><option value="true"${cfg.conciergeEnabled ? ' selected' : ''}>Online (Guests can chat &amp; book)</option><option value="false"${!cfg.conciergeEnabled ? ' selected' : ''}>Paused (Degrade to booking form)</option></select></label>
    <label>LLM Provider Strategy<select name="llmProvider"><option value="auto"${cfg.llmProvider === 'auto' ? ' selected' : ''}>Auto (DeepSeek with Ollama failover)</option><option value="ollama"${cfg.llmProvider === 'ollama' ? ' selected' : ''}>Local Ollama ($0 Cost · PDPA Sovereign)</option><option value="deepseek"${cfg.llmProvider === 'deepseek' ? ' selected' : ''}>DeepSeek API</option></select></label>
    <label>n8n Backend Webhooks<select name="n8nEventsEnabled"><option value="true"${cfg.n8nEventsEnabled ? ' selected' : ''}>Enabled (${esc(n8nWebhookBase() || 'not configured')})</option><option value="false"${!cfg.n8nEventsEnabled ? ' selected' : ''}>Paused</option></select></label>
    <label>T-24h Auto-Release<select name="autoReleaseEnabled"><option value="true"${cfg.autoReleaseEnabled ? ' selected' : ''}>Enabled (Release unconfirmed seats)</option><option value="false"${!cfg.autoReleaseEnabled ? ' selected' : ''}>Disabled</option></select></label>
  </div>
  <p class="hint" style="margin:12px 0">Internal n8n Bridge Endpoints: <code>GET /api/internal/report</code> · <code>POST /api/internal/brief/generate</code> · <code>POST /api/internal/inquiries/triage</code> · <code>POST /api/internal/chat</code> (Header: <code>X-Agent-Secret</code>)</p>
  <button class="pri" type="submit">Save Agent Settings</button>
</form></section>
<section><h2>Recent n8n Webhook Dispatches <small>Last 20 events sent to n8n</small></h2>
<div class="tbl"><table><tr><th>Time (UTC)</th><th>Event</th><th>Status</th><th>Target</th></tr>
${events.length ? events.map((e) => `<tr><td class="sub">${esc(e.at.slice(0, 19).replace('T', ' '))}</td><td><b>${esc(e.event)}</b></td><td><span class="badge ${e.ok ? 'ok' : 'bad'}">${e.ok ? `OK ${e.status ?? 200}` : esc(e.error || `HTTP ${e.status ?? 'ERR'}`)}</span></td><td class="sub">${esc(e.target)}</td></tr>`).join('') : '<tr><td colspan="4" class="hint">No events dispatched to n8n yet since server start.</td></tr>'}
</table></div></section>
</div>`,
  );
}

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

// ---------------- routes ----------------

export function registerStaff(app: Express) {
  const perMin = cfgInt('STAFF_LOGINS_PER_MIN', 6);
  const ipLogin = [new WindowCounter(perMin, 60_000), new WindowCounter(perMin * 5, 3_600_000)];
  const globalFails = new WindowCounter(60, 3_600_000, 1); // distributed guessing trips this regardless of IP
  const reply = (res: Response, p: { status: number; html: string }) => res.status(p.status).type('html').send(p.html);

  // Everything under /staff: never cached, never indexed, and invisible when disabled.
  app.use('/staff', (_req: Request, res: Response, next: NextFunction) => {
    if (!staffEnabled()) return res.status(404).type('text').send('Not found');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  const authed = (req: Request, res: Response): string | null => {
    const s = cookieOf(req);
    if (validSession(s)) return s;
    if (req.method === 'GET') res.redirect(303, '/staff');
    else reply(res, loginPage('Your session has ended. Please sign in again.', 401));
    return null;
  };

  const needCsrf = (req: Request, res: Response): string | null => {
    const s = authed(req, res);
    if (!s) return null;
    if (!csrfOk(s, req.body?.csrf)) {
      reply(res, page('Not allowed', '<div class="wrap"><div class="msg err">That request could not be verified. Go back, refresh the page and try again.</div></div>', 403));
      return null;
    }
    return s;
  };

  app.get('/staff', (req, res) => {
    const s = cookieOf(req);
    if (!validSession(s)) return reply(res, loginPage());
    const date = isDate(req.query.date) ? req.query.date : isOpenDay(todayLocal()) ? todayLocal() : stepOpen(todayLocal(), 1);
    const m = typeof req.query.m === 'string' ? MESSAGES[req.query.m] : undefined;
    reply(res, dashboard(date, csrfFor(s), m ? { text: m } : undefined));
  });

  app.post('/staff/login', (req, res) => {
    const ip = req.ip || 'unknown';
    for (const c of ipLogin) if (c.count(ip) >= c.max) return reply(res, loginPage('Too many attempts. Please wait a few minutes.', 429));
    if (globalFails.count('*') >= globalFails.max) return reply(res, loginPage('Sign-in is temporarily locked. Please try again later.', 429));
    for (const c of ipLogin) c.hit(ip);
    if (!passwordOk(req.body?.password)) {
      globalFails.hit('*');
      console.warn('[staff] failed sign-in');
      return reply(res, loginPage('That password is not correct.', 401));
    }
    setCookie(res, newSession(), SESSION_HOURS * 3600);
    console.log('[staff] sign-in');
    res.redirect(303, '/staff');
  });

  app.post('/staff/logout', (req, res) => {
    if (!needCsrf(req, res)) return;
    setCookie(res, '', 0);
    res.redirect(303, '/staff');
  });

  app.post('/staff/act', async (req, res) => {
    const s = needCsrf(req, res);
    if (!s) return;
    const date = isDate(req.body?.date) ? req.body.date : todayLocal();
    const id = String(req.body?.id ?? '').slice(0, 40);
    const op = String(req.body?.op ?? '');
    const back = (m: string) => res.redirect(303, `/staff?date=${date}&m=${m}`);
    const r = store.getReservation(id);
    if (!r) return reply(res, dashboard(date, csrfFor(s), { text: 'That booking was not found.', err: true }));
    switch (op) {
      case 'arrived':
      case 'noshow':
      case 'clear':
        await store.setAttendance(id, op === 'clear' ? null : op);
        if (op !== 'clear') emitN8nEvent('attendance.updated', { id, date: r.date, seating: r.seating, party: r.party, state: op });
        console.log(`[staff] ${op} ${id}`);
        return back('marked');
      case 'note':
        await store.setStaffNote(id, String(req.body?.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim());
        return back('noted');
      case 'cancel': {
        const out = await cancelBooking(id, 'staff');
        console.log(`[staff] cancel ${id} ${out.ok ? 'ok' : out.reason}`);
        return out.ok ? back('cancelled') : reply(res, dashboard(date, csrfFor(s), { text: 'That booking was already cancelled.', err: true }));
      }
      default:
        return reply(res, dashboard(date, csrfFor(s), { text: 'Unknown action.', err: true }));
    }
  });

  app.post('/staff/book', async (req, res) => {
    const s = needCsrf(req, res);
    if (!s) return;
    const date = isDate(req.body?.date) ? req.body.date : todayLocal();
    const b = req.body ?? {};
    const out = await createReservation({ date, seating: b.seating, party: Number(b.party), experience: b.experience, name: b.name, email: b.email, phone: b.phone, notes: b.notes, consent: true }, 'staff');
    if (out.ok) {
      console.log(`[staff] booked ${out.record.id}`);
      return res.redirect(303, `/staff?date=${date}&m=booked`);
    }
    const detail = out.fields ? Object.values(out.fields).join(' ') : out.message;
    reply(res, dashboard(date, csrfFor(s), { text: detail, err: true }));
  });

  app.get('/staff/export.csv', (req, res) => {
    if (!authed(req, res)) return;
    const date = isDate(req.query.date) ? req.query.date : todayLocal();
    res.type('text/csv').setHeader('Content-Disposition', `attachment; filename="service-${date}.csv"`);
    res.send(toCsv(store.reservationsOn(date)));
  });

  app.post('/staff/brief', async (req, res) => {
    const s = needCsrf(req, res);
    if (!s) return;
    const date = isDate(req.body?.date) ? req.body.date : todayLocal();
    const brief = await generateServiceBrief(date);
    reply(res, dashboard(date, csrfFor(s), undefined, Date.now(), brief));
  });

  app.get('/staff/reports', (req, res) => {
    const s = authed(req, res);
    if (!s) return;
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
    reply(res, reportsPage(csrfFor(s), days));
  });

  app.get('/staff/reports/export.csv', (req, res) => {
    if (!authed(req, res)) return;
    const today = todayLocal();
    const rows: ReservationRecord[] = [];
    for (let i = -30; i <= 30; i++) rows.push(...store.reservationsOn(addDays(today, i)));
    res.type('text/csv').setHeader('Content-Disposition', `attachment; filename="atelier-ochre-report-${today}.csv"`);
    res.send(toCsv(rows));
  });

  app.get('/staff/agents', (req, res) => {
    const s = authed(req, res);
    if (!s) return;
    const m = typeof req.query.m === 'string' ? MESSAGES[req.query.m] : undefined;
    reply(res, agentsPage(csrfFor(s), m ? { text: m } : undefined));
  });

  app.post('/staff/agents/config', async (req, res) => {
    const s = needCsrf(req, res);
    if (!s) return;
    const b = req.body ?? {};
    const provider = b.llmProvider === 'ollama' || b.llmProvider === 'deepseek' ? b.llmProvider : 'auto';
    await store.setRuntimeConfig({
      conciergeEnabled: b.conciergeEnabled !== 'false',
      autoReleaseEnabled: b.autoReleaseEnabled !== 'false',
      n8nEventsEnabled: b.n8nEventsEnabled !== 'false',
      llmProvider: provider,
    });
    res.redirect(303, '/staff/agents?m=config');
  });
}
