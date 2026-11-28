import type { Express, Request, Response } from 'express';
import { MAX_ADVANCE_DAYS, SEATINGS, SEATS_PER_SEATING, addDays, formatDate, isOpenDay, todayLocal, validateEmail, type Seating } from '../src/shared/booking.ts';
import { VENUE } from '../src/shared/venue.ts';
import * as store from './store.ts';
import * as admin from './admin.ts';
import { computeStats, previousRange, spendPerGuest } from './reports.ts';
import { guestProfile, listGuests } from './guests.ts';
import { setCapacity } from './bookingActions.ts';
import { agentApiEnabled, exportEnabled } from './agentApi.ts';
import { eventBacklog, eventsEnabled, sendTest, status as eventStatus } from './events.ts';
import { inquiryReplyMail, send } from './mail.ts';
import { emit } from './events.ts';
import { csrfFor, hasSeparateAdmin, sessionRole } from './staffAuth.ts';
import { bars, dailyChart, delta, esc, frame, isDate, myr, page, pct, tile, timeLabel, toCsv, usd, type Tab } from './staffUi.ts';

// The admin side of the dashboard: reports, guests, agents and controls. Pages are read-only until a POST,
// every POST carries the CSRF token, and everything except Guests needs the admin role.

export interface StaffCtx {
  authed: (req: Request, res: Response) => string | null;
  needCsrf: (req: Request, res: Response) => string | null;
  reply: (res: Response, p: { status: number; html: string }) => void;
}

const MESSAGES: Record<string, string> = {
  vip: 'Guest note saved.',
  agent: 'Agent settings saved.',
  tested: 'Test event sent. See the result under n8n connection.',
  sent: 'Reply approved and sent to the guest.',
  rejected: 'Draft rejected. Nothing was sent.',
  cap: 'Capacity updated.',
  capcleared: 'Back to the full counter.',
};

const AGENT_INFO: Record<admin.AgentKey, { blurb: string; llm: boolean }> = {
  concierge: { blurb: 'Answers guests, checks seats and books in chat. Runs inside the booking engine, so every guardrail and seat limit applies.', llm: true },
  guestCare: { blurb: 'Thank-you emails after visits you mark as attended, and a memory of dietary notes and VIPs. Reminders and waitlist offers are part of the engine itself.', llm: false },
  reporting: { blurb: 'Writes the daily service brief and the weekly report in plain language, from your real numbers.', llm: true },
  inquiries: { blurb: 'Reads private-dining enquiries and drafts replies for you to approve. It never sends to a guest on its own.', llm: true },
  watchdog: { blurb: 'Checks the site is healthy, alerts you when it is not, and takes a nightly backup of all your data.', llm: false },
};

let lastTest: { at: string; ok: boolean; status: number; ms: number; error?: string } | null = null;

export function registerStaffAdmin(app: Express, ctx: StaffCtx) {
  const forbidden = (res: Response) => ctx.reply(res, page('Not allowed', '<div class="wrap"><div class="msg err">This section is for the owner or manager. <a href="/staff">Back to the service view</a></div></div>', 403));

  /** A signed-in GET. `admin` restricts it to the admin role. */
  const getCtx = (req: Request, res: Response, adminOnly: boolean) => {
    const s = ctx.authed(req, res);
    if (!s) return null;
    const role = sessionRole(s)!;
    if (adminOnly && role !== 'admin') { forbidden(res); return null; }
    return { s, role, csrf: csrfFor(s) };
  };
  const postCtx = (req: Request, res: Response, adminOnly: boolean) => {
    const s = ctx.needCsrf(req, res);
    if (!s) return null;
    const role = sessionRole(s)!;
    if (adminOnly && role !== 'admin') { forbidden(res); return null; }
    return { s, role, csrf: csrfFor(s) };
  };
  const notice = (req: Request) => {
    const m = typeof req.query.m === 'string' ? MESSAGES[req.query.m] : undefined;
    const e = typeof req.query.e === 'string' ? req.query.e.slice(0, 200) : undefined; // only ever echoed escaped
    return e ? { text: e, err: true } : m ? { text: m } : undefined;
  };
  const hidden = (csrf: string, extra: Record<string, string> = {}) => `<input type="hidden" name="csrf" value="${esc(csrf)}">${Object.entries(extra).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}`;
  const render = (res: Response, tab: Tab, c: { role: 'staff' | 'admin'; csrf: string }, title: string, body: string, n?: { text: string; err?: boolean }, heading?: string) =>
    ctx.reply(res, frame({ title, tab, role: c.role, csrf: c.csrf, body, notice: n, heading }));

  // ======================= REPORTS =======================

  const PRESETS: Record<string, { label: string; days: number; forward?: boolean }> = {
    last7: { label: 'Last 7 days', days: 7 },
    last30: { label: 'Last 30 days', days: 30 },
    last90: { label: 'Last 90 days', days: 90 },
    next14: { label: 'Next 14 nights', days: 14, forward: true },
    next30: { label: 'Next 30 nights', days: 30, forward: true },
  };
  const rangeOf = (q: Request['query']) => {
    const today = todayLocal();
    if (isDate(q.from) && isDate(q.to) && q.from <= q.to && (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 < 92) return { key: 'custom', from: q.from, to: q.to, forward: false };
    const key = typeof q.range === 'string' && PRESETS[q.range] ? q.range : 'last30';
    const p = PRESETS[key];
    return p.forward ? { key, from: today, to: addDays(today, p.days - 1), forward: true } : { key, from: addDays(today, -(p.days - 1)), to: today, forward: false };
  };

  app.get('/staff/reports', (req, res) => {
    const c = getCtx(req, res, true);
    if (!c) return;
    const r = rangeOf(req.query);
    const today = todayLocal();
    const cur = computeStats(r.from, r.to, today);
    const prev = r.forward ? null : computeStats(previousRange(r.from, r.to).from, previousRange(r.from, r.to).to, today);
    const chips = `<div class="chips noprint" role="group" aria-label="Report period">${Object.entries(PRESETS).map(([k, p]) => `<a href="/staff/reports?range=${k}"${r.key === k ? ' aria-current="true"' : ''}>${esc(p.label)}</a>`).join('')}
<form method="get" action="/staff/reports" style="display:flex;gap:6px;align-items:center;margin:0"><input type="date" name="from" value="${esc(r.from)}" aria-label="From"><input type="date" name="to" value="${esc(r.to)}" aria-label="To"><button class="sm" type="submit">Apply</button></form>
<a href="/staff/reports.csv?from=${r.from}&to=${r.to}" class="btn" style="margin-left:auto">Download CSV</a></div>`;
    const rev = cur.revenue;
    const tiles = `<div class="tiles">
${tile(cur.covers.booked, 'Covers booked', prev ? delta(cur.covers.booked, prev.covers.booked) : '')}
${tile(pct(cur.fillRate), 'Seats filled', prev ? delta(cur.fillRate, prev.fillRate, { unit: 'pts' }) : '')}
${tile(cur.covers.arrived, 'Covers arrived (marked)')}
${tile(pct(cur.noShowRate), 'No-show rate (marked)', prev ? delta(cur.noShowRate, prev.noShowRate, { unit: 'pts', invert: true }) : '')}
${tile(cur.waitlist.refilledCovers, 'Covers refilled from waitlist')}
${tile(cur.autoReleased.covers, 'Seats auto-released back on sale')}
${tile(cur.bookings.cancelled, 'Cancellations', prev ? delta(cur.bookings.cancelled, prev.bookings.cancelled, { invert: true }) : '')}
${tile(cur.leadTimeDays === null ? '–' : `${cur.leadTimeDays.toFixed(1)} d`, 'Average booking lead time')}</div>
${rev ? `<div class="tiles">${tile(myr(rev.bookedMyr), 'Estimated revenue booked')}${tile(myr(rev.lostToNoShowMyr), 'Estimated lost to no-shows')}${tile(myr(rev.refilledMyr), 'Estimated recovered by waitlist')}</div><p class="hint">Revenue lines are estimates: guests × ${esc(myr(rev.perGuestMyr))} (AVG_SPEND_PER_GUEST_MYR).</p>` : '<p class="hint">Set AVG_SPEND_PER_GUEST_MYR in the environment to see estimated revenue, no-show losses and what the waitlist recovered.</p>'}
${cur.covers.unmarked ? `<div class="warn-banner">${cur.covers.unmarked} covers on past nights have no arrived / no-show mark. Mark them in the Service view so the no-show rate is accurate.</div>` : ''}`;

    const charts = `<div class="cols">
<div class="card wide"><h3>Seats sold per open night</h3><p class="hint">Filled bar: guests booked. Track behind it: seats on sale that night.</p>${dailyChart(cur.daily)}</div>
<div class="card"><h3>Seats filled by weekday</h3><p class="hint">Covers booked as a share of seats on sale.</p>${bars(cur.byWeekday.map((d) => ({ label: d.day, value: d.seats ? d.covers / d.seats : 0, display: `${pct(d.seats ? d.covers / d.seats : 0)} · ${d.covers}/${d.seats}` })), 1)}</div>
<div class="card"><h3>Seats filled by seating</h3>${bars(cur.bySeating.map((d) => ({ label: `${d.seating} ${VENUE.timeZoneLabel}`, value: d.seats ? d.covers / d.seats : 0, display: `${pct(d.seats ? d.covers / d.seats : 0)} · ${d.covers}/${d.seats}` })), 1)}</div>
<div class="card"><h3>How bookings arrive</h3><p class="hint">Website form, concierge chat, staff, or waitlist offers.</p>${bars(Object.entries(cur.bookings.bySource).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: { form: 'Website form', ai: 'Concierge chat', staff: 'Entered by staff', waitlist: 'Waitlist offer', unknown: 'Earlier bookings' }[k] ?? k, value: v, display: String(v) })))}</div></div>
<div class="cols" style="margin-top:16px">
<div class="card"><h3>Outcomes and cancellations</h3><table><tr><th>Measure</th><th>Value</th></tr>
<tr><td>Bookings (active / cancelled)</td><td>${cur.bookings.active} / ${cur.bookings.cancelled}</td></tr>
<tr><td>Cancelled by guest / staff / auto-release</td><td>${cur.cancellations.guest} / ${cur.cancellations.staff} / ${cur.cancellations.system}</td></tr>
<tr><td>Covers arrived / no-show / unmarked (past)</td><td>${cur.covers.arrived} / ${cur.covers.noShow} / ${cur.covers.unmarked}</td></tr>
<tr><td>Waitlist joined / accepted</td><td>${cur.waitlist.joined} / ${cur.waitlist.accepted}</td></tr></table></div>
<div class="card"><h3>Experience mix</h3>${cur.byExperience.length ? bars(cur.byExperience.map((e) => ({ label: e.experience, value: e.covers, display: `${e.covers} covers` }))) : '<p class="hint">No bookings in this range.</p>'}</div></div>`;

    const reps = admin.listReports(8);
    const archive = `<section style="margin-top:22px"><h2>Reports written by the reporting agent</h2>${reps.length ? `<ul style="margin:0;padding-left:18px">${reps.map((x) => `<li><a href="/staff/reports/${esc(x.id)}">${esc(x.title)}</a> <span class="hint">· ${esc(x.kind)} · ${esc(x.at.slice(0, 10))}</span></li>`).join('')}</ul>` : '<p class="hint">None yet. Once the weekly report workflow runs in n8n, each report appears here.</p>'}</section>`;

    render(res, 'reports', c, 'Reports', chips + tiles + charts + archive, notice(req), `${r.forward ? 'Looking ahead' : 'Performance'}: ${formatDate(r.from)} to ${formatDate(r.to)}`);
  });

  app.get('/staff/reports.csv', (req, res) => {
    const c = getCtx(req, res, true);
    if (!c) return;
    const r = rangeOf(req.query);
    res.type('text/csv').setHeader('Content-Disposition', `attachment; filename="reservations-${r.from}-to-${r.to}.csv"`);
    res.send(toCsv(store.reservationsBetween(r.from, r.to)));
  });

  app.get('/staff/reports/:id', (req, res) => {
    const c = getCtx(req, res, true);
    if (!c) return;
    const rep = admin.getReport(String(req.params.id));
    if (!rep) return ctx.reply(res, page('Not found', '<div class="wrap"><div class="msg err">That report was not found. <a href="/staff/reports">Back to reports</a></div></div>', 404));
    render(res, 'reports', c, rep.title, `<p class="hint">${esc(rep.kind)} · ${esc(rep.period)} · written ${esc(rep.at.slice(0, 16).replace('T', ' '))} UTC · <a href="/staff/reports">All reports</a></p><pre class="rep">${esc(rep.text)}</pre>`, undefined, rep.title);
  });

  // ======================= GUESTS =======================

  app.get('/staff/guests', (req, res) => {
    const c = getCtx(req, res, false);
    if (!c) return;
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const vipOnly = req.query.vip === '1';
    const guests = listGuests({ q, vipOnly, limit: 100 });
    const rows = guests.map((g) => `<tr><td class="who"><b>${esc(g.name)}</b>${g.vip ? ' <span class="badge warn">VIP</span>' : ''}<div class="sub">${esc(g.email)}</div></td>
<td>${g.visits}</td><td>${g.bookings}</td><td>${g.noShows ? `<span class="badge bad">${g.noShows}</span>` : '0'}</td><td>${esc(g.lastVisit ?? '–')}</td>
<td>${g.upcoming.length ? g.upcoming.map((u) => `<div class="sub">${esc(formatDate(u.date))} ${esc(u.seating)} ×${u.party}</div>`).join('') : '<span class="sub">–</span>'}</td>
<td>${g.dietary.length ? g.dietary.map((d) => `<span class="badge warn">${esc(d.slice(0, 60))}</span>`).join('') : '<span class="sub">–</span>'}</td>
<td><form method="post" action="/staff/guests/vip" class="acts">${hidden(c.csrf, { email: g.email })}<label class="sub"><input type="checkbox" name="vip" value="1"${g.vip ? ' checked' : ''}> VIP</label><input type="text" name="note" maxlength="200" placeholder="Note (seat, preferences)" value="${esc(g.vipNote ?? '')}" aria-label="Note for ${esc(g.name)}"><button class="sm" type="submit">Save</button></form></td></tr>`).join('');
    const body = `<form method="get" action="/staff/guests" class="chips noprint"><input type="search" name="q" value="${esc(q)}" placeholder="Search name or email" aria-label="Search guests" style="min-width:260px"><label class="hint"><input type="checkbox" name="vip" value="1"${vipOnly ? ' checked' : ''}> VIPs only</label><button class="sm" type="submit">Search</button></form>
${guests.length ? `<div class="tbl"><table><tr><th>Guest</th><th>Visits</th><th>Bookings</th><th>No-shows</th><th>Last visit</th><th>Upcoming</th><th>Dietary notes given</th><th>VIP and notes</th></tr>${rows}</table></div>` : '<p class="hint">No guests match.</p>'}
<p class="hint">Visits count the evenings staff marked as arrived. Dietary notes are what guests wrote when booking, so the kitchen sees them again next time.</p>`;
    render(res, 'guests', c, 'Guests', body, notice(req), 'Guests');
  });

  app.post('/staff/guests/vip', (req, res) => {
    const c = postCtx(req, res, false);
    if (!c) return;
    const email = validateEmail(req.body?.email);
    if (!email || !guestProfile(email)) return res.redirect(303, '/staff/guests?e=' + encodeURIComponent('That guest was not found.'));
    admin.setVip(email, req.body?.vip === '1', String(req.body?.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim());
    res.redirect(303, '/staff/guests?m=vip');
  });

  // ======================= AGENTS =======================

  app.get('/staff/agents', (req, res) => {
    const c = getCtx(req, res, true);
    if (!c) return;
    const settings = admin.agentSettings();
    const now = Date.now();
    const thirty = admin.runsSince(now - 30 * 86_400_000);
    const persistent = !!process.env.DATA_DIR;

    const connection = `<div class="card"><h3>n8n connection</h3><dl class="kv">
<dt>Events to n8n</dt><dd>${eventsEnabled() ? '<span class="badge ok">Configured</span>' : '<span class="badge warn">Not configured</span> set N8N_WEBHOOK_URL and N8N_WEBHOOK_SECRET'}</dd>
<dt>Delivered / failed</dt><dd>${eventStatus.delivered} / ${eventStatus.failed} <span class="sub">(waiting: ${eventBacklog()})</span></dd>
<dt>Last delivered</dt><dd>${esc(eventStatus.lastOkAt ? eventStatus.lastOkAt.slice(0, 19).replace('T', ' ') + ' UTC' : 'never')}</dd>
<dt>Last problem</dt><dd>${esc(eventStatus.lastError ?? 'none')}</dd>
<dt>Agent API (n8n reads from the app)</dt><dd>${agentApiEnabled() ? '<span class="badge ok">On</span>' : '<span class="badge warn">Off</span> set AGENT_API_TOKEN (32+ characters)'}</dd>
<dt>Backup export</dt><dd>${exportEnabled() ? '<span class="badge ok">On</span>' : '<span class="badge warn">Off</span> set AGENT_EXPORT_TOKEN (32+ characters)'}</dd>
<dt>Storage</dt><dd>${persistent ? '<span class="badge ok">Persistent disk</span>' : '<span class="badge bad">Not persistent</span>'}</dd>
${lastTest ? `<dt>Last test</dt><dd>${lastTest.ok ? '<span class="badge ok">Reached n8n</span>' : '<span class="badge bad">Failed</span>'} ${lastTest.ms} ms ${esc(lastTest.error ?? '')} <span class="sub">${esc(lastTest.at.slice(11, 19))} UTC</span></dd>` : ''}
</dl><form method="post" action="/staff/agents/test" style="margin-top:10px">${hidden(c.csrf)}<button class="sm" type="submit">Send a test event</button></form></div>`;

    const cards = admin.AGENTS.map((a) => {
      const st = settings[a];
      const info = AGENT_INFO[a];
      const mine = thirty.filter((r) => r.agent === a);
      const last = admin.listRuns(1, a)[0];
      const spend = admin.monthSpendUsd(a);
      const usedPct = st.monthlyCapUsd > 0 ? Math.min(100, (spend / st.monthlyCapUsd) * 100) : 0;
      const over = info.llm && spend >= st.monthlyCapUsd;
      return `<div class="card agent"><div class="top"><div><h3>${esc(admin.AGENT_LABEL[a])}</h3><span class="badge ${st.enabled && !over ? 'ok' : 'bad'}">${!st.enabled ? 'Switched off' : over ? 'Paused: monthly cap reached' : 'Running'}</span></div>
<form method="post" action="/staff/agents/set">${hidden(c.csrf, { agent: a, enabled: st.enabled ? '0' : '1' })}<button class="sm ${st.enabled ? 'danger' : 'pri'}" type="submit">${st.enabled ? 'Switch off' : 'Switch on'}</button></form></div>
<p class="hint" style="margin:0">${esc(info.blurb)}</p>
<dl class="kv"><dt>Runs in 30 days</dt><dd>${mine.length}${mine.filter((r) => r.status === 'error').length ? ` <span class="badge bad">${mine.filter((r) => r.status === 'error').length} errors</span>` : ''}</dd>
<dt>Last run</dt><dd>${last ? `${esc(last.at.slice(0, 16).replace('T', ' '))} · ${esc(last.status)} · ${esc(last.summary)}` : '<span class="sub">none yet</span>'}</dd>
${info.llm ? `<dt>Spend this month (est.)</dt><dd>${esc(usd(spend))} of ${esc(usd(st.monthlyCapUsd))}</dd>` : '<dt>AI spend</dt><dd>None: this agent follows fixed rules</dd>'}</dl>
${info.llm ? `<div class="meter${usedPct > 85 ? ' hot' : ''}" role="img" aria-label="${Math.round(usedPct)} percent of the monthly cap used"><span style="width:${usedPct}%"></span></div>
<form method="post" action="/staff/agents/set" class="acts">${hidden(c.csrf, { agent: a })}<label class="sub">Monthly cap (USD) <input type="number" name="monthlyCapUsd" min="0" max="1000" step="0.5" value="${st.monthlyCapUsd}" style="width:90px"></label><button class="sm" type="submit">Save cap</button></form>` : ''}</div>`;
    }).join('');

    const drafts = admin.listDrafts('pending');
    const draftsHtml = `<section style="margin-top:22px"><h2>Replies waiting for your approval <small>${drafts.length} pending</small></h2>${drafts.length ? drafts.map((d) => {
      const inq = store.getInquiry(d.inquiryId);
      return `<div class="card" style="margin-bottom:12px"><h3>${esc(d.subject)}</h3><p class="hint">To ${esc(inq ? `${inq.name} <${inq.email}>` : 'unknown')} · ${esc(d.category)}</p>
<details><summary>Their message</summary><pre class="rep">${esc(inq?.message ?? '')}</pre></details>
<form method="post" action="/staff/drafts/decide">${hidden(c.csrf, { id: d.id })}<label class="hint">Subject<br><input name="subject" maxlength="200" value="${esc(d.subject)}" style="width:100%"></label><label class="hint">Reply (edit before sending if you wish)<br><textarea name="body" rows="9" maxlength="4000" style="width:100%">${esc(d.body)}</textarea></label>
<div class="acts" style="margin-top:8px"><button class="pri" name="decision" value="send" type="submit">Approve and send</button><button class="danger" name="decision" value="reject" type="submit">Reject</button></div></form></div>`;
    }).join('') : '<p class="hint">Nothing waiting. Drafts from the enquiries agent appear here.</p>'}</section>`;

    const runs = admin.listRuns(20);
    const runsHtml = `<section><h2>Recent agent activity</h2>${runs.length ? `<div class="tbl"><table><tr><th>When (UTC)</th><th>Agent</th><th>Result</th><th>What it did</th><th>Tokens in / out</th><th>Est. cost</th></tr>${runs.map((r) => `<tr><td>${esc(r.at.slice(0, 19).replace('T', ' '))}</td><td>${esc(admin.AGENT_LABEL[r.agent])}</td><td><span class="badge ${r.status === 'ok' ? 'ok' : r.status === 'error' ? 'bad' : ''}">${esc(r.status)}</span></td><td>${esc(r.summary)}</td><td>${r.tokensIn} / ${r.tokensOut}</td><td>${esc(usd(r.costUsd))}</td></tr>`).join('')}</table></div>` : '<p class="hint">No activity yet.</p>'}</section>`;

    const warn = persistent ? '' : '<div class="warn-banner"><strong>Bookings are not stored on a persistent disk.</strong> Every deploy or restart of this service erases bookings, notes and agent history. Attach a persistent disk and set DATA_DIR before real guests book.</div>';
    render(res, 'agents', c, 'Agents', `${warn}<div class="cols">${connection}</div><h2 style="margin:22px 0 10px;font-size:20px">The team</h2><div class="cols">${cards}</div>${draftsHtml}${runsHtml}`, notice(req), 'Agents');
  });

  app.post('/staff/agents/set', (req, res) => {
    const c = postCtx(req, res, true);
    if (!c) return;
    const a = String(req.body?.agent ?? '') as admin.AgentKey;
    if (!admin.AGENTS.includes(a)) return res.redirect(303, '/staff/agents?e=' + encodeURIComponent('Unknown agent.'));
    const patch: { enabled?: boolean; monthlyCapUsd?: number } = {};
    if (req.body?.enabled === '1' || req.body?.enabled === '0') patch.enabled = req.body.enabled === '1';
    if (req.body?.monthlyCapUsd !== undefined) {
      const n = Number(req.body.monthlyCapUsd);
      if (!Number.isFinite(n) || n < 0 || n > 1000) return res.redirect(303, '/staff/agents?e=' + encodeURIComponent('The cap must be between 0 and 1000 USD.'));
      patch.monthlyCapUsd = n;
    }
    admin.setAgent(a, patch);
    console.log(`[admin] agent ${a} ${JSON.stringify(patch)}`);
    res.redirect(303, '/staff/agents?m=agent');
  });

  app.post('/staff/agents/test', async (req, res) => {
    const c = postCtx(req, res, true);
    if (!c) return;
    const r = await sendTest();
    lastTest = { at: new Date().toISOString(), ok: r.ok, status: r.status, ms: r.ms, error: r.error };
    res.redirect(303, '/staff/agents?m=tested');
  });

  app.post('/staff/drafts/decide', async (req, res) => {
    const c = postCtx(req, res, true);
    if (!c) return;
    const d = admin.getDraft(String(req.body?.id ?? ''));
    if (!d || d.status !== 'pending') return res.redirect(303, '/staff/agents?e=' + encodeURIComponent('That draft is no longer waiting.'));
    if (req.body?.decision === 'reject') {
      admin.setDraftStatus(d.id, 'rejected');
      return res.redirect(303, '/staff/agents?m=rejected');
    }
    const inq = store.getInquiry(d.inquiryId);
    const subject = String(req.body?.subject ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
    const body = String(req.body?.body ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, 4000);
    if (!inq || !subject || body.length < 20) return res.redirect(303, '/staff/agents?e=' + encodeURIComponent('The reply needs a subject and at least 20 characters.'));
    admin.setDraftStatus(d.id, 'sent');
    void send(inquiryReplyMail(inq, subject, body, `draft-${d.id}`));
    emit('draft.sent', { id: d.id, inquiryId: inq.id });
    console.log(`[admin] draft ${d.id} approved`);
    res.redirect(303, '/staff/agents?m=sent');
  });

  // ======================= CONTROLS =======================

  app.get('/staff/controls', (req, res) => {
    const c = getCtx(req, res, true);
    if (!c) return;
    const today = todayLocal();
    const caps = admin.listCaps(today);
    const nights: string[] = [];
    for (let i = 0; nights.length < 45 && i <= MAX_ADVANCE_DAYS; i++) {
      const d = addDays(today, i);
      if (isOpenDay(d)) nights.push(d);
    }
    const booked = (date: string, s: Seating) => store.reservationsOn(date).filter((r) => r.status !== 'cancelled' && r.seating === s).reduce((n, r) => n + r.party, 0);
    const list = caps.length ? `<div class="tbl"><table><tr><th>Night</th><th>Seating</th><th>Seats on sale</th><th>Already booked</th><th>Note</th><th></th></tr>${caps.map((k) => `<tr><td>${esc(formatDate(k.date))}</td><td>${esc(k.seating)} ${esc(VENUE.timeZoneLabel)}</td><td>${k.cap === 0 ? '<span class="badge bad">Closed</span>' : `${k.cap} of ${SEATS_PER_SEATING}`}</td><td>${booked(k.date, k.seating)}${booked(k.date, k.seating) > k.cap ? ' <span class="badge warn">over the cap</span>' : ''}</td><td>${esc(k.note ?? '')}</td><td><form method="post" action="/staff/controls/cap" class="acts">${hidden(c.csrf, { date: k.date, seating: k.seating, cap: '' })}<button class="sm" type="submit">Restore full counter</button></form></td></tr>`).join('')}</table></div>` : '<p class="hint">No closures or held-back seats. Every open night sells the full counter.</p>';
    const form = `<form method="post" action="/staff/controls/cap" class="card">${hidden(c.csrf)}<h3>Close a night or hold seats back</h3><p class="hint">Guests see fewer (or no) seats at once. Guests who have already booked are not touched. If this opens seats up again, the waitlist is offered them straight away.</p>
<div class="grid"><label>Night<select name="date">${nights.map((d) => `<option value="${d}">${esc(formatDate(d))}</option>`).join('')}</select></label>
<label>Seating<select name="seating"><option value="both">Both seatings</option>${SEATINGS.map((s) => `<option value="${s}">${s} ${esc(VENUE.timeZoneLabel)}</option>`).join('')}</select></label>
<label>Seats on sale (0 closes it)<input type="number" name="cap" min="0" max="${SEATS_PER_SEATING}" step="1" value="0" required></label>
<label>Note (private)<input name="note" maxlength="120" placeholder="e.g. Private buyout"></label></div><button class="pri" type="submit" style="margin-top:10px">Apply</button></form>`;
    const env = (name: string, fallback: string) => process.env[name] ?? fallback;
    const policies = `<div class="card"><h3>Current rules <span class="hint">(set in the server environment)</span></h3><dl class="kv">
<dt>Seats per seating</dt><dd>${SEATS_PER_SEATING}</dd>
<dt>Booking window</dt><dd>${MAX_ADVANCE_DAYS} days ahead</dd>
<dt>Reconfirmation</dt><dd>Asked 48 h before, released 24 h before${env('AUTO_RELEASE_UNCONFIRMED', 'true') === 'false' ? ' (auto-release is OFF)' : ''}</dd>
<dt>Waitlist offer holds seats for</dt><dd>${esc(env('WAITLIST_OFFER_MIN', '30'))} minutes</dd>
<dt>Bookings per guest email per day</dt><dd>${esc(env('BOOKING_MAX_PER_EMAIL_DAY', '3'))}</dd>
<dt>Daily service brief</dt><dd>${esc(env('STAFF_BRIEF_HOUR', '10'))}:00 ${esc(VENUE.timeZoneLabel)} by email${eventsEnabled() ? ' (n8n also adds its own written brief)' : ''}</dd>
<dt>Sign-in</dt><dd>${hasSeparateAdmin() ? 'Separate staff and admin passwords' : 'One shared password (set ADMIN_PASSWORD to separate floor staff from the manager)'}</dd>
<dt>Revenue estimates</dt><dd>${spendPerGuest() ? esc(myr(spendPerGuest()!)) + ' per guest' : 'Off (set AVG_SPEND_PER_GUEST_MYR)'}</dd></dl></div>`;
    render(res, 'controls', c, 'Controls', `<div class="cols">${form}${policies}</div><section style="margin-top:22px"><h2>Closures and held-back seats</h2>${list}</section>`, notice(req), 'Controls');
  });

  app.post('/staff/controls/cap', async (req, res) => {
    const c = postCtx(req, res, true);
    if (!c) return;
    const err = (m: string) => res.redirect(303, '/staff/controls?e=' + encodeURIComponent(m));
    const date = req.body?.date;
    const today = todayLocal();
    if (!isDate(date) || date < today || date > addDays(today, MAX_ADVANCE_DAYS + 30)) return err('Choose a night within the booking window.');
    const seatingRaw = String(req.body?.seating ?? '');
    const seatings = seatingRaw === 'both' ? [...SEATINGS] : SEATINGS.filter((s) => s === seatingRaw);
    if (!seatings.length) return err('Choose a seating.');
    const capRaw = String(req.body?.cap ?? '').trim();
    const cap = capRaw === '' ? null : Number(capRaw);
    if (cap !== null && (!Number.isInteger(cap) || cap < 0 || cap > SEATS_PER_SEATING)) return err(`Seats on sale must be a whole number from 0 to ${SEATS_PER_SEATING}.`);
    const note = String(req.body?.note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    let offers = 0;
    for (const s of seatings) offers += (await setCapacity(date, s, cap, note || undefined)).offers;
    res.redirect(303, `/staff/controls?m=${cap === null ? 'capcleared' : 'cap'}`);
  });
}
