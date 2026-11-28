import { CalendarPlus, CalendarDays, SlidersHorizontal } from 'lucide-react';

export interface BookingLinks {
  manage: string;
  calendar: string;
  google: string;
}

const pill = 'inline-flex min-h-11 items-center gap-2 rounded-full border border-line-gold px-5 text-xs font-medium uppercase tracking-[.12em] text-ochre-hi transition-colors hover:bg-[#241a12] active:scale-[.985]';

/** What a guest can do the moment a booking is made: put it in a calendar, or change it later. */
export function BookingActions({ links, compact = false }: { links?: BookingLinks; compact?: boolean }) {
  if (!links) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? 'mt-3' : 'mt-6 justify-center'}`}>
      <a className={pill} href={links.calendar} download><CalendarPlus size={15} aria-hidden /> Apple / Outlook</a>
      <a className={pill} href={links.google} target="_blank" rel="noopener noreferrer"><CalendarDays size={15} aria-hidden /> Google Calendar</a>
      <a className={pill} href={links.manage}><SlidersHorizontal size={15} aria-hidden /> Change or cancel</a>
    </div>
  );
}

/** The few things that happen next, so a guest never wonders. Plain language, no jargon. */
export function NextSteps({ kind }: { kind: 'booking' | 'waitlist' }) {
  const steps =
    kind === 'booking'
      ? [
          ['Now', 'Your confirmation is in your inbox, with a calendar file.'],
          ['48 hours before', 'We ask you to reconfirm with one tap.'],
          ['24 hours before', 'Seats you have not reconfirmed are offered to the waitlist, so please reply.'],
        ]
      : [
          ['If a seat opens', 'We email you straight away.'],
          ['Your hold', 'The seats are kept for you for 30 minutes.'],
          ['One tap', 'Claim them from the email and your booking is confirmed.'],
        ];
  return (
    <ol className="mx-auto mt-6 max-w-[420px] space-y-3 border-t border-line-gold pt-5 text-left">
      {steps.map(([when, what]) => (
        <li key={when} className="grid grid-cols-[7.5rem_1fr] gap-3 text-sm">
          <span className="text-xs uppercase tracking-[.14em] text-ochre-hi">{when}</span>
          <span className="text-body">{what}</span>
        </li>
      ))}
    </ol>
  );
}
