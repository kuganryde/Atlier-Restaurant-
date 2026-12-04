import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { Embers } from '../components/Embers.tsx';
import { Dialog, Field, fieldCls } from '../components/Dialog.tsx';
import { api, ApiError } from '../lib/api.ts';
import { humanToken } from '../lib/turnstile.ts';
import { BookingActions, NextSteps, type BookingLinks } from '../components/BookingActions.tsx';
import {
  EXPERIENCES,
  PARTY_SIZES,
  SEATINGS,
  formatDate,
  todayLocal,
  upcomingOpenDates,
  type Experience,
  type FieldErrors,
  type Seating,
} from '../shared/booking.ts';

interface Availability {
  seatings: { seating: Seating; seatsLeft: number }[];
}

const partyLabel = (n: number) => (n === 14 ? 'Private Counter (14)' : `${n} Guest${n === 1 ? '' : 's'}`);

function BarSelect({ label, value, onChange, children, grow }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode; grow?: boolean }) {
  return (
    <label className={`flex min-w-0 items-center gap-2 border-b border-[#4a3c2b] py-3 font-serif text-xl text-muted md:border-b-0 md:border-l md:px-6 md:py-0 md:first:border-l-0 md:first:pl-0 ${grow ? 'md:flex-[1.5_1_0]' : 'md:flex-1'}`}>
      <span>{label}:</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="min-h-11 min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-ivory">
        {children}
      </select>
      <ChevronDown size={14} aria-hidden className="shrink-0" />
    </label>
  );
}

export function Reserve() {
  const today = useMemo(() => todayLocal(), []);
  const dates = useMemo(() => upcomingOpenDates(today, 14), [today]);
  const [date, setDate] = useState(dates[0]);
  const [party, setParty] = useState(2);
  const [experience, setExperience] = useState<Experience>(EXPERIENCES[0]);
  const [open, setOpen] = useState(false);

  return (
    <section id="reserve" aria-labelledby="res-h" className="relative overflow-hidden bg-[#10100e]">
      <div
        aria-hidden
        className="glow absolute -bottom-40 left-1/2 h-[560px] w-[900px] -translate-x-1/2"
        style={{ background: 'radial-gradient(50% 50% at 50% 70%, rgba(232,120,40,.45), rgba(16,16,14,0) 70%)' }}
      />
      <Embers rise={620} className="opacity-70" />
      <div className="relative mx-auto max-w-[1240px] px-4 pb-10 pt-[88px] sm:px-10">
        <div data-reveal className="text-center">
          <p className="mb-5 text-sm uppercase tracking-[.22em] text-ochre-hi">Experience the Feast</p>
          <h2 id="res-h" className="font-display text-[clamp(2.5rem,5.6vw,5rem)] font-normal leading-[1.05] text-[#f6f1e7]">
            Claim Your Seat at the Hearth
          </h2>
        </div>

        <form
          data-reveal
          onSubmit={(e) => { e.preventDefault(); setOpen(true); }}
          aria-label="Start a reservation"
          className="mt-14 flex flex-col rounded-[28px] border border-[#8a6a3f] bg-[#141210]/80 p-4 md:flex-row md:items-center md:rounded-full md:py-1.5 md:pl-7 md:pr-1.5"
        >
          <BarSelect label="Date" value={date} onChange={setDate}>
            {dates.map((d) => <option key={d} value={d} className="bg-[#181614]">{formatDate(d)}</option>)}
          </BarSelect>
          <BarSelect label="Party" value={String(party)} onChange={(v) => setParty(Number(v))}>
            {PARTY_SIZES.map((n) => <option key={n} value={n} className="bg-[#181614]">{partyLabel(n)}</option>)}
          </BarSelect>
          <BarSelect label="Experience" value={experience} onChange={(v) => setExperience(v as Experience)} grow>
            {EXPERIENCES.map((x) => <option key={x} value={x} className="bg-[#181614]">{x}</option>)}
          </BarSelect>
          <button type="submit" className="btn-ochre mt-4 min-h-14 flex-none rounded-full px-9 font-serif text-xl font-medium md:mt-0">
            Confirm Reservation
          </button>
        </form>
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('atelier:open-concierge', {
                  detail: {
                    prompt: `Please check availability on ${date} for ${party} ${party === 1 ? 'guest' : 'guests'} for the ${experience}.`,
                  },
                }),
              )
            }
            className="text-sm text-ochre-hi underline decoration-[#6b5638] underline-offset-4 transition-colors hover:text-ivory"
          >
            Prefer conversational booking? Check seats &amp; reserve with our AI Concierge
          </button>
        </div>
      </div>

      <ReservationDialog open={open} onClose={() => setOpen(false)} date={date} party={party} experience={experience} />
    </section>
  );
}

function ReservationDialog({ open, onClose, date, party, experience }: { open: boolean; onClose: () => void; date: string; party: number; experience: Experience }) {
  const [avail, setAvail] = useState<Availability | null>(null);
  const [seating, setSeating] = useState<Seating>(SEATINGS[0]);
  const [status, setStatus] = useState<'idle' | 'sending' | 'done'>('idle');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [ref, setRef] = useState('');
  const [links, setLinks] = useState<BookingLinks | undefined>();
  const [waitPos, setWaitPos] = useState(0);
  const [anySeating, setAnySeating] = useState(true);

  useEffect(() => {
    if (!open) return;
    setStatus('idle'); setErrors({}); setFormError(''); setAvail(null);
    let live = true;
    api.get<Availability>(`/api/availability?date=${date}`)
      .then((a) => {
        if (!live) return;
        setAvail(a);
        const first = a.seatings.find((s) => s.seatsLeft >= party);
        if (first) setSeating(first.seating);
      })
      .catch((e: ApiError) => live && setFormError(e.message));
    return () => { live = false; };
  }, [open, date, party]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setStatus('sending'); setErrors({}); setFormError('');
    try {
      const turnstileToken = await humanToken();
      if (soldOut) {
        const w = await api.post<{ id: string; position: number }>('/api/waitlist', {
          date, seating: anySeating ? 'any' : seating, party, experience,
          name: f.get('name'), email: f.get('email'), phone: f.get('phone'), notes: f.get('notes'),
          consent: f.get('consent') === 'on', website: f.get('website'), turnstileToken,
        });
        setRef(w.id); setWaitPos(w.position); setStatus('done');
        return;
      }
      const res = await api.post<{ id: string; links?: BookingLinks }>('/api/reservations', {
        date, seating, party, experience,
        name: f.get('name'), email: f.get('email'), phone: f.get('phone'), notes: f.get('notes'),
        consent: f.get('consent') === 'on', website: f.get('website'), turnstileToken,
      });
      setRef(res.id); setLinks(res.links); setStatus('done');
    } catch (err) {
      const ae = err as ApiError;
      setErrors(((ae as ApiError).fields ?? {}) as FieldErrors);
      setFormError(ae.message);
      setStatus('idle');
    }
  }

  const seatsLeft = (s: Seating) => avail?.seatings.find((x) => x.seating === s)?.seatsLeft;
  // Every seating too small for this party: offer the waitlist instead of a dead end.
  const soldOut = !!avail && avail.seatings.every((s) => s.seatsLeft < party);

  return (
    <Dialog open={open} onClose={onClose} title={status === 'done' ? (soldOut ? 'You are on the waitlist' : 'Reservation received') : soldOut ? 'Join the waitlist' : 'Complete your reservation'}>
      {status === 'done' ? (
        <div role="status" className="text-center">
          <CheckCircle2 size={44} className="mx-auto text-ochre-hi" aria-hidden />
          {soldOut ? (
            <>
              <p className="mt-5 text-body">
                Your waitlist reference is <strong className="font-semibold text-ivory">{ref}</strong>. You are number {waitPos} in line for {formatDate(date)}, {partyLabel(party)}.
              </p>
              <NextSteps kind="waitlist" />
            </>
          ) : (
            <>
              <p className="mt-5 text-body">
                Your reference is <strong className="font-semibold text-ivory">{ref}</strong>. {formatDate(date)} at {seating}, {partyLabel(party)}.
              </p>
              <BookingActions links={links} />
              <NextSteps kind="booking" />
            </>
          )}
          <button type="button" onClick={onClose} className="btn-ochre mt-8 min-h-12 rounded-full px-8 text-sm font-semibold uppercase tracking-[.14em]">Close</button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <p className="text-sm text-muted">{formatDate(date)} · {partyLabel(party)} · {experience}</p>

          {soldOut && (
            <div role="status" className="rounded-lg border border-line-gold bg-[#1b1611] px-4 py-3 text-sm text-body">
              That evening is fully booked for {partyLabel(party)}. Join the waitlist and we will email you the moment a seat opens.
              <label className="mt-3 flex items-center gap-3 text-sm">
                <input type="checkbox" checked={anySeating} onChange={(e) => setAnySeating(e.target.checked)} className="size-4 accent-[#d9954a]" />
                Either seating is fine
              </label>
            </div>
          )}
          <fieldset className={soldOut && anySeating ? 'hidden' : undefined}>
            <legend className="mb-1.5 text-xs uppercase tracking-[.14em] text-muted">Seating</legend>
            <div className="grid grid-cols-2 gap-3">
              {SEATINGS.map((s) => {
                const left = seatsLeft(s);
                const full = !soldOut && left !== undefined && left < party;
                return (
                  <label key={s} className={`flex min-h-14 cursor-pointer flex-col justify-center rounded-lg border px-4 ${seating === s ? 'border-ochre-hi bg-[#241c14]' : 'border-[#3a332b]'} ${full ? 'cursor-not-allowed opacity-45' : ''}`}>
                    <input type="radio" name="seating" value={s} checked={seating === s} disabled={full} onChange={() => setSeating(s)} className="sr-only" />
                    <span className="font-serif text-xl">{s}</span>
                    <span className="text-xs tabular-nums text-muted">{left === undefined ? 'Checking…' : full ? 'Unavailable' : `${left} seats left`}</span>
                  </label>
                );
              })}
            </div>
            {errors.seating && <p role="alert" className="mt-1.5 text-[13px] text-[#f0a58a]">{errors.seating}</p>}
          </fieldset>

          <Field id="r-name" label="Full name" error={errors.name}>
            <input id="r-name" name="name" required maxLength={80} autoComplete="name" aria-describedby={errors.name ? 'r-name-err' : undefined} aria-invalid={!!errors.name} className={fieldCls} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="r-email" label="Email" error={errors.email}>
              <input id="r-email" name="email" type="email" required maxLength={320} autoComplete="email" aria-describedby={errors.email ? 'r-email-err' : undefined} aria-invalid={!!errors.email} className={fieldCls} />
            </Field>
            <Field id="r-phone" label="Phone (optional)" error={errors.phone}>
              <input id="r-phone" name="phone" type="tel" maxLength={30} autoComplete="tel" aria-describedby={errors.phone ? 'r-phone-err' : undefined} className={fieldCls} />
            </Field>
          </div>
          <Field id="r-notes" label="Dietary needs or occasion (optional)">
            <textarea id="r-notes" name="notes" rows={3} maxLength={500} className={`${fieldCls} py-2.5`} />
          </Field>

          {/* Honeypot: hidden from people and assistive tech; bots fill it. */}
          <div aria-hidden className="absolute -left-[9999px]">
            <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
          </div>

          <div>
            <label className="flex items-start gap-3 text-sm text-body">
              <input type="checkbox" name="consent" className="mt-1 size-4 accent-[#d9954a]" />
              <span>I agree that Atelier Ochre may contact me about this booking and use the details I give, including any dietary notes, as described in the <a href="/privacy" target="_blank" rel="noopener" className="underline hover:text-ivory">Privacy Policy</a>.</span>
            </label>
            {errors.consent && <p role="alert" className="mt-1.5 text-[13px] text-[#f0a58a]">{errors.consent}</p>}
          </div>

          {formError && <p role="alert" className="rounded-lg border border-[#6b3a2a] bg-[#2a1712] px-4 py-3 text-sm text-[#f3c3b0]">{formError}</p>}

          <button type="submit" disabled={status === 'sending'} className="btn-ochre min-h-12 rounded-full px-8 text-sm font-semibold uppercase tracking-[.14em]">
            {status === 'sending' ? 'Sending…' : soldOut ? 'Join the waitlist' : 'Confirm reservation'}
          </button>
        </form>
      )}
    </Dialog>
  );
}
