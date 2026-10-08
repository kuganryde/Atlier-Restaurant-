import type { Express, RequestHandler } from 'express';
import { VENUE, addressLine } from '../src/shared/venue.ts';
import { esc } from './emailTemplate.ts';
import { appUrl } from './env.ts';

// Privacy, Terms and Accessibility pages. These are DRAFTS written from what the system actually
// does. Until a lawyer has reviewed them and LEGAL_REVIEWED=true is set, every page carries a
// visible draft banner, so nobody mistakes them for approved legal text.

const reviewed = () => process.env.LEGAL_REVIEWED === 'true';
const UPDATED = '8 October 2026';

const css = `body{margin:0;background:#11100e;color:#d8d1c5;font:16px/1.75 Arial,sans-serif}
main{max-width:760px;margin:0 auto;padding:28px 20px 70px}a{color:#e3c9a0}
.brand{font:22px Georgia,serif;letter-spacing:.14em;text-transform:uppercase;color:#f3efe6;text-decoration:none}.brand b{color:#d9954a;font-weight:400}
h1{font:400 38px/1.1 Georgia,serif;color:#f3efe6;margin:26px 0 6px}h2{font:400 22px Georgia,serif;color:#f3efe6;margin:34px 0 6px}
.meta{color:#a39b8e;font-size:14px;margin:0 0 20px}li{margin:4px 0}ul{padding-left:20px}
.draft{border:1px solid #b87f3e;background:#2a2116;color:#e3a867;padding:12px 16px;margin:18px 0;font-size:14px}
.ph{background:#2a2116;color:#e3a867;padding:0 4px}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #3a332b;padding:8px 10px;text-align:left;vertical-align:top}th{color:#a39b8e;font-weight:600}
nav.legal{margin-top:40px;border-top:1px solid #3a332b;padding-top:14px;font-size:14px;display:flex;gap:18px;flex-wrap:wrap}`;

const ph = (s: string) => `<span class="ph">[${esc(s)}]</span>`;
const shell = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · ${esc(VENUE.name)}</title><meta name="robots" content="index,follow"><style>${css}</style></head><body><main>
<a class="brand" href="${esc(appUrl())}/">Atelier <b>Ochre</b></a>
<h1>${esc(title)}</h1><p class="meta">Last updated ${UPDATED}</p>
${reviewed() ? '' : '<div class="draft"><strong>Draft for legal review.</strong> This page has not yet been approved by a lawyer. Items in <span class="ph">[brackets]</span> must be completed before launch.</div>'}
${body}
<nav class="legal" aria-label="Legal"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a><a href="/accessibility">Accessibility</a><a href="/">Back to the website</a></nav></main></body></html>`;

const privacy = () => `
<p>${esc(VENUE.legalName)} (${esc(VENUE.companyNo)}) ("Atelier Ochre", "we") operates this website and the reservation system. This policy explains what personal data we collect, why, who handles it, and your rights under Malaysia's Personal Data Protection Act 2010 (PDPA). Our address is ${esc(addressLine())}, ${esc(VENUE.country)}.</p>

<h2>What we collect and why</h2>
<table><tr><th>When</th><th>What</th><th>Why</th></tr>
<tr><td>You book a table (form, AI concierge, or by phone with staff)</td><td>Name, email, phone (optional), date, seating, party size, experience, and any notes you give us, such as allergies or occasions</td><td>To hold your seats, confirm and remind you, and serve you safely</td></tr>
<tr><td>You join the waitlist</td><td>The same details as a booking</td><td>To offer you seats if they free up</td></tr>
<tr><td>You subscribe to the newsletter</td><td>Email address</td><td>To send news and menus. You can unsubscribe in one click from any email</td></tr>
<tr><td>You send a private dining enquiry</td><td>Name, email, message</td><td>To reply to you</td></tr>
<tr><td>You use the AI concierge</td><td>The messages you type</td><td>To answer questions and prepare a booking</td></tr>
<tr><td>You visit the site</td><td>Your IP address, held briefly in memory to limit abuse and keep the site available</td><td>Security and reliability</td></tr></table>

<h2>Dietary and health information</h2>
<p>Notes about allergies or dietary needs can reveal health information, which the PDPA treats as sensitive. We use it only to look after you at the table, and we ask for your consent when you book. Please only include what we need.</p>

<h2>The AI concierge and DeepSeek</h2>
<p>Messages you type into the concierge are sent to <strong>DeepSeek</strong>, a third-party AI service, to generate replies. This may involve transferring your messages outside Malaysia. Please do not share payment details, passwords or other sensitive information in the chat. You can always use the booking form instead, which does not send your details to DeepSeek. A booking is only made after you clearly confirm it, and we re-check availability and your details on our own system.</p>

<h2>Who else handles your data</h2>
<ul><li><strong>Resend</strong>: sends our emails (confirmations, reminders, newsletter).</li>
<li><strong>Render</strong>: hosts the website and stores reservation records on our server.</li>
<li><strong>DeepSeek</strong>: processes concierge chat messages, as above.</li>
<li><strong>Google Fonts</strong>: the site loads typefaces from Google, so your browser contacts Google when a page loads.</li></ul>
<p>These providers act on our instructions and may process data outside Malaysia. We do not sell your personal data.</p>

<h2>Cookies and tracking</h2>
<p>This site does not use advertising or analytics cookies. Staff sign in with a strictly necessary session cookie; guests do not receive one.</p>

<h2>How long we keep it</h2>
<ul><li>Reservation and waitlist records: ${ph('retention period, e.g. 24 months')} after your visit, then deleted or anonymised.</li>
<li>Newsletter address: until you unsubscribe.</li>
<li>Enquiries: ${ph('retention period, e.g. 12 months')}.</li></ul>

<h2>Keeping it safe</h2>
<p>Booking links are signed and expire, staff access is password protected, traffic is encrypted in transit, and access to records is limited to staff who need it. No system is perfectly secure; if a breach affects you we will tell you and the authorities as the law requires.</p>

<h2>Your rights</h2>
<p>You may ask to access, correct, or delete your personal data, limit how we use it, or withdraw consent at any time (withdrawing may mean we cannot hold a booking). Email <a href="mailto:${esc(VENUE.dpoEmail)}">${esc(VENUE.dpoEmail)}</a> and we will respond within the time the PDPA requires. If you are not satisfied, you may complain to the Personal Data Protection Commissioner.</p>

<h2>Children</h2>
<p>Our services are not directed at children under 18, and we do not knowingly collect their data.</p>

<h2>Changes</h2>
<p>We will post changes here and update the date above. Contact: ${ph('Data Protection Officer name')}, <a href="mailto:${esc(VENUE.dpoEmail)}">${esc(VENUE.dpoEmail)}</a>.</p>`;

const terms = () => `
<p>These terms apply to reservations and use of this website operated by ${esc(VENUE.legalName)} (${esc(VENUE.companyNo)}).</p>

<h2>Reservations</h2>
<ul><li>We seat ${14} guests per seating at our counter. A reservation is confirmed only when you receive our confirmation email. A chat with the AI concierge is not a booking until it is confirmed by that email.</li>
<li>Bookings can be made up to 60 days ahead, for open nights only. One booking per email per seating.</li>
<li>Large or private bookings may be subject to separate terms.</li></ul>

<h2>Reconfirmation and release of seats</h2>
<p>For bookings made more than 48 hours ahead, we email you to reconfirm. <strong>If you do not reconfirm by 24 hours before service, your seats are automatically released</strong> to guests on the waitlist, and we tell you by email. You can reconfirm, change or cancel at any time from the link in your emails.</p>

<h2>Changes, cancellations and no-shows</h2>
<ul><li>You may change or cancel online until service for that seating begins.</li>
<li>Late arrival: we hold your seats for ${ph('e.g. 15 minutes')} after the seating time.</li>
<li>Fees for late cancellation or no-show: ${ph('policy to be confirmed; none are charged today')}.</li>
<li>Deposits: ${ph('not currently taken; update if card deposits are introduced')}.</li></ul>

<h2>Waitlist</h2>
<p>When seats become available we email the next suitable guest an offer. Offers hold the seats for ${ph('30')} minutes. If not accepted in time, the offer passes to the next guest. Joining the waitlist does not guarantee a seat.</p>

<h2>Dietary needs and allergies</h2>
<p>Please tell us about allergies and dietary needs when booking. We take them seriously, but our kitchen handles nuts, dairy, gluten, shellfish and other allergens, so we cannot guarantee an allergen-free environment.</p>

<h2>Pricing</h2>
<p>Prices for experiences are as shown at the time of booking and ${ph('state whether inclusive of SST / service charge')}.</p>

<h2>Acceptable use</h2>
<p>Do not use automated tools to make bookings in bulk, hold seats you do not intend to use, or interfere with the site. We may cancel bookings and block access where this happens.</p>

<h2>The AI concierge</h2>
<p>The concierge is an automated assistant and can make mistakes. Please check the details in your confirmation email. Our system's records of availability and your booking prevail over anything said in a chat.</p>

<h2>Liability</h2>
<p>${ph('Limitation of liability wording to be supplied by counsel')}. Nothing here limits rights you have under Malaysian consumer law.</p>

<h2>Governing law</h2>
<p>These terms are governed by the laws of Malaysia, and disputes are subject to the courts of ${ph('jurisdiction, e.g. Kuala Lumpur')}.</p>

<h2>Contact</h2>
<p><a href="mailto:${esc(VENUE.email)}">${esc(VENUE.email)}</a></p>`;

const accessibility = () => `
<p>We want everyone to be able to discover Atelier Ochre and book a table. We aim to meet the Web Content Accessibility Guidelines (WCAG) 2.2 level AA. We have not yet had an independent accessibility audit, so we are honest that some gaps may remain.</p>

<h2>What we have done</h2>
<ul><li>Pages use headings, landmarks and labelled form fields so screen readers can navigate them.</li>
<li>The whole booking form, concierge and dialogs can be used with a keyboard.</li>
<li>Animation respects your device's "reduce motion" setting.</li>
<li>Text and controls are designed for strong contrast on our dark background.</li>
<li>Links in emails open simple pages that need no JavaScript.</li></ul>

<h2>Known limitations</h2>
<ul><li>Some photographs may need fuller descriptions. ${ph('review all image alt text')}</li>
<li>The AI concierge is a chat tool and may not suit every assistive technology. The booking form offers the same service.</li></ul>

<h2>The venue</h2>
<p>Step-free access, seating and facilities at our counter: ${ph('describe the premises once confirmed')}. Please tell us what you need when you book and we will prepare.</p>

<h2>Tell us about a problem</h2>
<p>If something is hard to use, email <a href="mailto:${esc(VENUE.email)}">${esc(VENUE.email)}</a>${VENUE.phone ? ` or call ${esc(VENUE.phone)}` : ''}. We will respond and, where we can, fix it.</p>`;

export function registerLegal(app: Express, limit: RequestHandler) {
  const pages: [string, string, () => string][] = [['/privacy', 'Privacy Policy', privacy], ['/terms', 'Terms of Service', terms], ['/accessibility', 'Accessibility', accessibility]];
  for (const [route, title, body] of pages) {
    app.get(route, limit, (_req, res) => {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.type('html').send(shell(title, body()));
    });
  }
}
