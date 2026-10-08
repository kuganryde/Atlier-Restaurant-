// Single source of truth for venue details, shared by the site, emails and the concierge.
// PLACEHOLDER ADDRESS: replace with the real premises before launch. Leave `phone` empty
// until there is a real number; every place that shows it hides the line when it is empty.
export const VENUE = {
  name: 'Atelier Ochre',
  tagline: 'Modern Indian Fine Dining',
  street: '14 Jalan Ochre',
  area: 'Bukit Bintang',
  postcode: '50200',
  city: 'Kuala Lumpur',
  region: 'Wilayah Persekutuan Kuala Lumpur',
  country: 'Malaysia',
  countryCode: 'MY',
  timeZone: 'Asia/Kuala_Lumpur',
  timeZoneLabel: 'MYT',
  utcOffset: '+08:00', // Malaysia has no daylight saving, so a fixed offset is exact
  phone: '' as string, // e.g. '+60 3 1234 5678'
  email: 'reservations@atelierochre.com',
  /** PLACEHOLDERS for the legal pages: replace with the registered business before launch. */
  legalName: '[REGISTERED COMPANY NAME] (operating as Atelier Ochre)',
  companyNo: '[SSM REGISTRATION NO.]',
  dpoEmail: 'privacy@atelierochre.com',
  hours: { days: 'Wednesday – Sunday', dinner: '17:30 – 23:30', closed: 'Closed Monday & Tuesday' },
} as const;

/** "14 Jalan Ochre, Bukit Bintang, 50200 Kuala Lumpur" */
export const addressLine = (v: typeof VENUE = VENUE) => `${v.street}, ${v.area}, ${v.postcode} ${v.city}`;
export const phoneHref = (v: typeof VENUE = VENUE) => (v.phone ? `tel:${v.phone.replace(/[^+\d]/g, '')}` : '');
