import { formatDate, SEATS_PER_SEATING, SEATINGS } from '../../src/shared/booking.ts';
import * as store from '../store.ts';
import { activeProvider, complete } from './deepseek.ts';

const DIET_RE = /allerg|gluten|nut|shellfish|dairy|lactose|vegan|vegetarian|halal|pork|pregnan|celiac|coeliac|intoleran|jain|kosher/i;

export interface ServiceBriefResult {
  date: string;
  dateLabel: string;
  provider: string;
  covers: number;
  capacity: number;
  occupancyPct: number;
  dietaryFlags: { id: string; name: string; seating: string; party: number; notes: string }[];
  unconfirmedCount: number;
  waitlistCount: number;
  brief: string;
}

export async function generateServiceBrief(date: string): Promise<ServiceBriefResult> {
  const all = store.reservationsOn(date).filter((r) => r.status !== 'cancelled');
  const wait = store.waitlistOn(date);
  const covers = all.reduce((n, r) => n + r.party, 0);
  const capacity = SEATINGS.length * SEATS_PER_SEATING;
  const occupancyPct = Math.round((covers / capacity) * 100);
  const unconfirmedCount = all.filter((r) => !r.reconfirmedAt).length;
  const dietaryFlags = all
    .filter((r) => r.notes && DIET_RE.test(r.notes))
    .map((r) => ({ id: r.id, name: r.name, seating: r.seating, party: r.party, notes: r.notes! }));

  const seatingSummary = SEATINGS.map((s) => {
    const rows = all.filter((r) => r.seating === s);
    const taken = rows.reduce((n, r) => n + r.party, 0);
    const veg = rows.filter((r) => /vegetarian/i.test(r.experience)).reduce((n, r) => n + r.party, 0);
    const cellar = rows.filter((r) => /cellar/i.test(r.experience)).reduce((n, r) => n + r.party, 0);
    return `${s}: ${taken}/${SEATS_PER_SEATING} covers (${rows.length} tables, ${veg} vegetarian tasting, ${cellar} cellar pairing)`;
  }).join('\n');

  const deterministicBrief = [
    `Service Overview (${formatDate(date)}): ${covers}/${capacity} covers (${occupancyPct}% occupancy).`,
    seatingSummary,
    `Reconfirmations: ${all.length - unconfirmedCount}/${all.length} confirmed; ${unconfirmedCount} pending.`,
    dietaryFlags.length
      ? `Kitchen Dietary Alerts (${dietaryFlags.length}): ${dietaryFlags.map((d) => `${d.seating} ${d.name} (x${d.party}): ${d.notes}`).join(' | ')}`
      : 'Kitchen Dietary Alerts: None flagged.',
    wait.length ? `Waitlist Demand: ${wait.length} parties waiting.` : 'Waitlist Demand: None.',
  ].join('\n');

  const prov = activeProvider();
  if (prov.provider === 'none') {
    return { date, dateLabel: formatDate(date), provider: 'deterministic', covers, capacity, occupancyPct, dietaryFlags, unconfirmedCount, waitlistCount: wait.length, brief: deterministicBrief };
  }

  try {
    const reply = await complete([
      {
        role: 'system',
        content:
          'You are the Executive Operations & Kitchen Prep Agent for Atelier Ochre, an intimate 14-seat modern Indian fine-dining counter in Kuala Lumpur. Write a crisp, actionable pre-service briefing in plain text (max 180 words, no markdown) covering: 1) Pacing & covers split, 2) Kitchen & allergen prep priorities, 3) Floor/unconfirmed follow-up actions.',
      },
      { role: 'user', content: deterministicBrief },
    ]);
    const text = (reply.content || '').trim() || deterministicBrief;
    return { date, dateLabel: formatDate(date), provider: `${prov.provider}:${prov.model}`, covers, capacity, occupancyPct, dietaryFlags, unconfirmedCount, waitlistCount: wait.length, brief: text };
  } catch {
    return { date, dateLabel: formatDate(date), provider: 'deterministic-fallback', covers, capacity, occupancyPct, dietaryFlags, unconfirmedCount, waitlistCount: wait.length, brief: deterministicBrief };
  }
}

export interface InquiryTriageResult {
  priority: 'high' | 'normal';
  category: 'buyout' | 'private_group' | 'general';
  provider: string;
  summary: string;
  draftReply: string;
}

export async function triageInquiry(input: { name: string; email: string; message: string }): Promise<InquiryTriageResult> {
  const isBuyout = /buyout|exclusive|entire|all 14|corporate|wedding|anniversary|private/i.test(input.message);
  const priority: 'high' | 'normal' = isBuyout ? 'high' : 'normal';
  const category: InquiryTriageResult['category'] = /buyout|exclusive|all 14/i.test(input.message)
    ? 'buyout'
    : /group|party|private|corporate|birthday|anniversary/i.test(input.message)
      ? 'private_group'
      : 'general';

  const fallbackDraft = `Dear ${input.name}, thank you for contacting Atelier Ochre regarding your private dining request. Our events team has received your enquiry and will respond within 24 hours with bespoke menu and counter buyout availability.`;
  const prov = activeProvider();
  if (prov.provider === 'none') {
    return { priority, category, provider: 'deterministic', summary: `${category} enquiry from ${input.name}`, draftReply: fallbackDraft };
  }

  try {
    const reply = await complete([
      {
        role: 'system',
        content:
          'You are the Private Dining & Events Concierge Agent for Atelier Ochre (14-seat modern Indian fine dining in Kuala Lumpur, Wed-Sun, 17:30 & 20:45). Draft a warm, refined plain-text reply (under 110 words, no markdown, never quote prices) acknowledging their event details and asking any missing clarifying questions (preferred date, guest count, dietary needs).',
      },
      { role: 'user', content: `Guest: ${input.name}\nMessage: ${input.message}` },
    ]);
    return {
      priority,
      category,
      provider: `${prov.provider}:${prov.model}`,
      summary: `${priority.toUpperCase()} priority ${category} inquiry from ${input.name}`,
      draftReply: (reply.content || '').trim() || fallbackDraft,
    };
  } catch {
    return { priority, category, provider: 'deterministic-fallback', summary: `${category} enquiry from ${input.name}`, draftReply: fallbackDraft };
  }
}
