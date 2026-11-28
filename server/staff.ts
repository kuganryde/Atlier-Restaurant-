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
import { WindowCounter, cfgInt } from './limits.ts';
import { capFor } from './admin.ts';
import { SESSION_HOURS, cookieOf, csrfFor, csrfOk, loginRole, newSession, sessionRole, setCookie, staffEnabled, type Role } from './staffAuth.ts';
import { esc, isDate, loginPage, page, signOutForm, tabsNav, telHref, timeLabel, toCsv } from './staffUi.ts';
import { registerStaffAdmin } from './staffAdmin.ts';
import { emit } from './events.ts';
import { DIET } from './flags.ts';

// Staff dashboard: one shared password (STAFF_PASSWORD), a signed HttpOnly session cookie, and a
// CSRF token on every action. Server-rendered with no JavaScript so the site's strict CSP holds.
// Disabled outright (404) when STAFF_PASSWORD is unset or too short, so a forgotten env var can
// never expose an open admin page.

export { staffEnabled };

const stepOpen = (date: string, dir: 1 | -1): string => {
  let d = date;
  for (let i = 0; i < 8; i++) {
    d = addDays(d, dir);
    if (isOpenDay(d)) return d;
  }
  return addDays(date, dir);
};


const MESSAGES: Record<string, string> = {
  booked: 'Booking created. The guest has been emailed their confirmation.',
  cancelled: 'Booking cancelled. The guest was emailed and the waitlist has been offered the seats.',
  noted: 'Note saved.',
  marked: 'Updated.',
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

function dashboard(date: string, session: string, notice?: { text: string; err?: boolean }, now = Date.now()) {
  const csrf = csrfFor(session);
  const role: Role = sessionRole(session) ?? 'staff';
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
    return `<section><h2>${esc(s)} ${esc(VENUE.timeZoneLabel)} <small>${taken} of ${capFor(date, s)} seats${capFor(date, s) < SEATS_PER_SEATING ? ' (capped by admin)' : ''} · ${rows.length} booking${rows.length === 1 ? '' : 's'}</small></h2>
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

  const prev = stepOpen(date, -1);
  const next = stepOpen(date, 1);
  return page(`Service ${date}`, `<div class="wrap"><header class="bar"><div class="brand">Atelier <b>Ochre</b><small>${role === 'admin' ? 'Admin dashboard' : 'Service dashboard'}</small></div>
<div class="nav noprint"><a class="btn" href="/staff?date=${prev}">&larr; ${esc(formatDate(prev))}</a><a class="btn" href="/staff?date=${today}">Today</a><a class="btn" href="/staff?date=${next}">${esc(formatDate(next))} &rarr;</a>
<form method="get" action="/staff" style="margin:0"><input type="date" name="date" value="${esc(date)}" aria-label="Go to date"><button class="sm" type="submit">Go</button></form>
<a class="btn" href="/staff/export.csv?date=${esc(date)}">CSV</a>${signOutForm(csrf)}</div></header>
${tabsNav('service', role)}
${notice ? `<div class="msg${notice.err ? ' err' : ''}">${esc(notice.text)}</div>` : ''}
<h1 style="margin:0 0 12px;font-size:28px">${esc(formatDate(date))}${isOpenDay(date) ? '' : ' <small class="hint">(closed night)</small>'}</h1>
${tiles}${seatings}${cancelled}${waitlist}${addForm}${outlook}</div>`);
}

export { toCsv } from './staffUi.ts';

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
    if (s && sessionRole(s)) return s;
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
    if (!s || !sessionRole(s)) return reply(res, loginPage());
    const date = isDate(req.query.date) ? req.query.date : isOpenDay(todayLocal()) ? todayLocal() : stepOpen(todayLocal(), 1);
    const m = typeof req.query.m === 'string' ? MESSAGES[req.query.m] : undefined;
    reply(res, dashboard(date, s, m ? { text: m } : undefined));
  });

  app.post('/staff/login', (req, res) => {
    const ip = req.ip || 'unknown';
    for (const c of ipLogin) if (c.count(ip) >= c.max) return reply(res, loginPage('Too many attempts. Please wait a few minutes.', 429));
    if (globalFails.count('*') >= globalFails.max) return reply(res, loginPage('Sign-in is temporarily locked. Please try again later.', 429));
    for (const c of ipLogin) c.hit(ip);
    const role = loginRole(req.body?.password);
    if (!role) {
      globalFails.hit('*');
      console.warn('[staff] failed sign-in');
      return reply(res, loginPage('That password is not correct.', 401));
    }
    setCookie(res, newSession(role), SESSION_HOURS * 3600);
    console.log(`[staff] sign-in (${role})`);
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
    if (!r) return reply(res, dashboard(date, s, { text: 'That booking was not found.', err: true }));
    switch (op) {
      case 'arrived':
      case 'noshow':
      case 'clear':
        await store.setAttendance(id, op === 'clear' ? null : op);
        emit('attendance.marked', { id, state: op === 'clear' ? null : op, date: r.date });
        console.log(`[staff] ${op} ${id}`);
        return back('marked');
      case 'note':
        await store.setStaffNote(id, String(req.body?.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim());
        return back('noted');
      case 'cancel': {
        const out = await cancelBooking(id, 'staff');
        console.log(`[staff] cancel ${id} ${out.ok ? 'ok' : out.reason}`);
        return out.ok ? back('cancelled') : reply(res, dashboard(date, s, { text: 'That booking was already cancelled.', err: true }));
      }
      default:
        return reply(res, dashboard(date, s, { text: 'Unknown action.', err: true }));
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
    reply(res, dashboard(date, s, { text: detail, err: true }));
  });

  app.get('/staff/export.csv', (req, res) => {
    if (!authed(req, res)) return;
    const date = isDate(req.query.date) ? req.query.date : todayLocal();
    res.type('text/csv').setHeader('Content-Disposition', `attachment; filename="service-${date}.csv"`);
    res.send(toCsv(store.reservationsOn(date)));
  });

  registerStaffAdmin(app, { authed, needCsrf, reply });
}
