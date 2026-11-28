import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Calendar, CheckCircle2, Clock, MessageSquare, Send, Users, X } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { humanToken } from '../lib/turnstile.ts';
import { formatDate } from '../shared/booking.ts';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
}
interface Booking {
  id: string;
  date: string;
  seating: string;
  party: number;
  experience: string;
  manageUrl?: string;
}
interface AvailabilityCard {
  date: string;
  dateLabel: string;
  open: boolean;
  seatings: { seating: string; seatsLeft: number }[];
}
interface SummaryCard {
  date: string;
  seating: string;
  party: number;
  experience: string;
  name: string;
  email: string;
  phone?: string | null;
  notes?: string | null;
}
interface Action {
  label: string;
  message: string;
}
interface Reply {
  text: string;
  pending?: string | null;
  actions?: Action[];
  availability?: AvailabilityCard;
  summary?: SummaryCard;
  booking?: Booking;
}

const GREETING: Msg = {
  role: 'assistant',
  content: 'Welcome to Atelier Ochre. I can check live counter availability, book or modify your table, and arrange private dining. How may I assist?',
};
const STARTERS = ['Check availability this week', 'Book a table for 2', 'Manage my booking', 'Private dining'];

// One human check opens the chat for a while (the server hands back a short-lived pass).
let chatPass: string | undefined;
async function ensurePass(): Promise<string | undefined> {
  if (chatPass) return chatPass;
  const token = await humanToken();
  if (token === undefined) return undefined; // no check configured on this server
  chatPass = (await api.post<{ pass: string }>('/api/chat/pass', { turnstileToken: token })).pass;
  return chatPass;
}
async function sendChat(messages: Msg[], pending: string | null | undefined): Promise<Reply> {
  for (let attempt = 0; ; attempt++) {
    const pass = await ensurePass();
    try {
      return await api.post<Reply>('/api/chat', { messages, pending }, pass ? { 'X-Chat-Pass': pass } : undefined);
    } catch (err) {
      // An expired pass: verify again once, transparently.
      if (attempt === 0 && (err as ApiError).status === 401) { chatPass = undefined; continue; }
      throw err;
    }
  }
}

export function Concierge() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [pending, setPending] = useState<string | null>(null);
  const [actions, setActions] = useState<Action[]>([]);
  const [availability, setAvailability] = useState<AvailabilityCard | null>(null);
  const [summary, setSummary] = useState<SummaryCard | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const askRef = useRef<(t: string) => void>(() => {});

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, open, busy, booking, availability, summary]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prompt?: string }>).detail;
      setOpen(true);
      if (detail?.prompt) {
        setTimeout(() => askRef.current(detail.prompt!), 120);
      }
    };
    window.addEventListener('atelier:open-concierge', onOpen);
    return () => window.removeEventListener('atelier:open-concierge', onOpen);
  }, []);

  async function ask(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    const next: Msg[] = [...msgs, { role: 'user', content: clean }];
    setMsgs(next); setBusy(true); setError(''); setActions([]);
    try {
      // The greeting is UI-only; the API wants a conversation that starts with the guest.
      const r = await sendChat(next.slice(1), pending);
      setMsgs([...next, { role: 'assistant', content: r.text || 'Sorry, I have nothing to add there.' }]);
      setPending(r.pending ?? null);
      setActions(r.actions ?? []);
      if (r.availability) setAvailability(r.availability);
      if (r.summary) setSummary(r.summary);
      if (r.booking) {
        setBooking(r.booking);
        setSummary(null);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  askRef.current = (t: string) => { void ask(t); };

  const step = booking ? 3 : summary || pending ? 2 : availability ? 1 : 0;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get('q') ?? '');
    form.reset();
    void ask(text);
  }

  return (
    <>
      {open && (
        <section aria-label="AI concierge" className="fixed bottom-24 right-4 z-50 flex h-[min(600px,calc(100dvh-8rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line-gold bg-[#161412] ring-1 ring-black/60">
          <header className="border-b border-line px-4 py-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl leading-none text-ivory">Atelier Concierge</h2>
                <p className="mt-1 text-[11px] text-faint">Sovereign AI Maitre d&apos; · <a href="/privacy" target="_blank" rel="noopener" className="underline">Privacy</a></p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="flex size-11 flex-none items-center justify-center text-muted hover:text-ivory"><X size={18} /></button>
            </div>
            {step > 0 && (
              <ol aria-label="Reservation progress" className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-line pt-2 text-[10px] uppercase tracking-[.14em]">
                <li className={step >= 1 ? 'text-ochre-hi' : 'text-faint'}>1. Seats</li>
                <li className={step >= 2 ? 'text-ochre-hi' : 'text-faint'}>2. Review</li>
                <li className={step >= 3 ? 'text-ochre-hi' : 'text-faint'}>3. Confirmed</li>
              </ol>
            )}
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite">
            {msgs.map((m, i) => (
              <p key={i} className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'ml-auto bg-[#e6d3b3] text-[#1a1109]' : 'bg-[#221e1a] text-body'}`}>{m.content}</p>
            ))}

            {msgs.length === 1 && (
              <div className="flex flex-wrap gap-2">
                {STARTERS.map((s) => (
                  <button key={s} type="button" onClick={() => void ask(s)} disabled={busy} className="min-h-9 rounded-full border border-line-gold px-3.5 text-xs text-ochre-hi transition-colors hover:bg-[#241c14]">{s}</button>
                ))}
              </div>
            )}

            {availability && availability.open && !booking && !summary && (
              <div className="rounded-xl border border-[#4a3c2b] bg-[#1a1612] p-3.5 text-xs" role="status">
                <p className="flex items-center gap-1.5 uppercase tracking-[.14em] text-ochre-hi"><Calendar size={13} aria-hidden /> {availability.dateLabel}</p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {availability.seatings.map((s) => (
                    <button
                      key={s.seating}
                      type="button"
                      disabled={busy || s.seatsLeft === 0}
                      onClick={() => void ask(`I would like the ${s.seating} seating on ${availability.date}.`)}
                      className="flex flex-col items-start rounded-lg border border-[#3a332b] bg-[#141210] px-3 py-2 text-left transition-colors hover:border-ochre-hi disabled:opacity-45"
                    >
                      <span className="flex items-center gap-1 font-serif text-base text-ivory"><Clock size={12} aria-hidden /> {s.seating}</span>
                      <span className="tabular-nums text-[11px] text-muted">{s.seatsLeft === 0 ? 'Full (Waitlist)' : `${s.seatsLeft} seats left`}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {summary && !booking && (
              <div className="rounded-xl border border-line-gold bg-[#1b1611] p-4 text-sm" role="status">
                <p className="text-[11px] uppercase tracking-[.16em] text-ochre-hi">Reservation Summary</p>
                <p className="mt-1.5 font-display text-lg text-ivory">{summary.date} · {summary.seating}</p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted"><Users size={13} aria-hidden /> {summary.party} {summary.party === 1 ? 'guest' : 'guests'} · {summary.experience}</p>
                <p className="mt-1 text-xs text-body">{summary.name} · {summary.email}</p>
                {summary.notes && <p className="mt-1 text-xs italic text-muted">Notes: {summary.notes}</p>}
              </div>
            )}

            {booking && (
              <div className="rounded-xl border border-ochre-hi bg-[#1b1611] p-4 text-sm" role="status">
                <p className="flex items-center gap-2 font-display text-lg text-ivory"><CheckCircle2 size={18} className="text-ochre-hi" aria-hidden /> Table Confirmed</p>
                <p className="mt-2 text-body">Reference <strong className="tracking-wider text-ochre-hi">{booking.id}</strong></p>
                <p className="text-muted">{formatDate(booking.date)} at {booking.seating} · {booking.party} {booking.party === 1 ? 'guest' : 'guests'}</p>
                <p className="text-muted">{booking.experience}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-xs">
                  <span className="text-faint">Confirmation email dispatched</span>
                  {booking.manageUrl && (
                    <a href={booking.manageUrl} target="_blank" rel="noopener" className="font-semibold uppercase tracking-[.12em] text-ochre-hi underline">Manage booking</a>
                  )}
                </div>
              </div>
            )}

            {actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {actions.map((a) => (
                  <button key={a.label} type="button" onClick={() => void ask(a.message)} disabled={busy} className="btn-ochre min-h-10 rounded-full px-5 text-xs font-semibold uppercase tracking-[.12em]">{a.label}</button>
                ))}
              </div>
            )}

            {busy && <p className="text-sm text-muted" aria-live="polite">Typing…</p>}
            {error && <p role="alert" className="text-sm text-[#f0a58a]">{error}</p>}
            <div ref={end} />
          </div>

          <form onSubmit={onSubmit} className="flex gap-2 border-t border-line p-3">
            <label htmlFor="chat-q" className="sr-only">Your message</label>
            <input ref={input} id="chat-q" name="q" maxLength={1000} autoComplete="off" placeholder="Ask about the menu or book a table" className="min-h-11 min-w-0 flex-1 rounded-full border border-[#3a332b] bg-[#0f0e0c] px-4 text-sm placeholder:text-faint" />
            <button type="submit" disabled={busy} aria-label="Send" className="btn-ochre flex size-11 flex-none items-center justify-center rounded-full"><Send size={16} /></button>
          </form>
        </section>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Close AI concierge' : 'Open AI concierge'} className="btn-ochre fixed bottom-5 right-4 z-50 flex size-14 items-center justify-center rounded-full">
        <MessageSquare size={22} />
      </button>
    </>
  );
}
