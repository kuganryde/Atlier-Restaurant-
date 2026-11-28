# Legal pages: notes for the reviewing lawyer

`/privacy`, `/terms` and `/accessibility` are drafts written from what the system actually does (source: `server/legal.ts`). They show a "Draft for legal review" banner until `LEGAL_REVIEWED=true` is set in the environment. They are not legal advice.

## Placeholders to complete (shown in brackets on the pages)
- Registered company name and SSM number (`src/shared/venue.ts`: `legalName`, `companyNo`), DPO name and email.
- Retention periods for reservations and enquiries.
- Late-arrival grace, late-cancellation and no-show fees, deposits, SST and service charge wording.
- Limitation of liability, governing court.
- Venue accessibility details and image alt-text review.

## Questions for counsel
1. PDPA 2010 and its recent amendments: is a DPO appointment, breach notification, or a registration required for this business?
2. Cross-border transfer: guest chat text goes to DeepSeek (an AI provider outside Malaysia); email goes via Resend and hosting is on Render. Is the notice and consent wording sufficient, and is a transfer agreement needed?
3. Dietary notes may be sensitive personal data. Is the booking consent checkbox enough, or is separate explicit consent needed?
4. Is the 24-hour auto-release of unreconfirmed bookings adequately disclosed in the terms?
5. Newsletter: is the opt-in wording and one-click unsubscribe compliant with the PDPA's direct-marketing rules?

## Facts the pages state (verify they stay true)
No analytics or advertising cookies; typefaces are self-hosted (no request to Google Fonts); no card payments are taken; DeepSeek processes concierge chats only; the booking form does not use DeepSeek.
