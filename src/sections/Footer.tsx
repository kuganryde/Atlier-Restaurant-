import { useState, type FormEvent } from 'react';
import { Dialog, Field, fieldCls } from '../components/Dialog.tsx';
import { api, ApiError } from '../lib/api.ts';
import { VENUE, addressLine, phoneHref } from '../shared/venue.ts';

const h3 = 'font-display text-[26px] font-normal leading-[1.1] text-ivory';
const sub = 'mb-2 mt-6 font-serif text-[22px] uppercase tracking-[.02em] text-ivory';
const body = 'text-[15px] font-light leading-[1.7] text-body';
const link = 'transition-colors hover:text-ivory';
const col = 'lg:border-l lg:border-[#5a4a33] lg:px-7 lg:first:border-l-0 lg:first:pl-0 lg:last:pr-0';

function Newsletter() {
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'ok' | 'err'; msg: string }>({ kind: 'idle', msg: '' });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setState({ kind: 'sending', msg: '' });
    try {
      await api.post('/api/newsletter', { email: f.get('email'), website: f.get('website') });
      form.reset();
      setState({ kind: 'ok', msg: 'Thank you. You are on the list.' });
    } catch (err) {
      setState({ kind: 'err', msg: (err as ApiError).message });
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="flex overflow-hidden rounded-full border border-line-gold bg-[#141210]/80">
        <label htmlFor="nl-email" className="sr-only">Email address</label>
        <input id="nl-email" name="email" type="email" required placeholder="Email" autoComplete="email" maxLength={320} className="min-h-11 min-w-0 flex-1 bg-transparent px-4 text-[15px] placeholder:text-faint" />
        <div aria-hidden className="absolute -left-[9999px]"><input name="website" tabIndex={-1} autoComplete="off" /></div>
        <button type="submit" disabled={state.kind === 'sending'} className="min-h-11 flex-none bg-[#e6d3b3] px-5 text-sm font-medium text-[#1a1109] transition-[filter] hover:brightness-110 disabled:opacity-60">
          {state.kind === 'sending' ? '…' : 'Subscribe'}
        </button>
      </div>
      <p role={state.kind === 'err' ? 'alert' : 'status'} className={`mt-2 min-h-5 text-[13px] ${state.kind === 'err' ? 'text-[#f0a58a]' : 'text-[#e3c9a0]'}`}>{state.msg}</p>
    </form>
  );
}

function InquiryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'ok'; err: string }>({ kind: 'idle', err: '' });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ kind: 'sending', err: '' });
    try {
      await api.post('/api/inquiries', { name: f.get('name'), email: f.get('email'), message: f.get('message'), website: f.get('website') });
      setState({ kind: 'ok', err: '' });
    } catch (err) {
      setState({ kind: 'idle', err: (err as ApiError).message });
    }
  }

  return (
    <Dialog open={open} onClose={() => { onClose(); setState({ kind: 'idle', err: '' }); }} title="Private dining enquiry">
      {state.kind === 'ok' ? (
        <p role="status" className="text-body">Thank you. Our events team will reply by email.</p>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <Field id="i-name" label="Name"><input id="i-name" name="name" required maxLength={80} autoComplete="name" className={fieldCls} /></Field>
          <Field id="i-email" label="Email"><input id="i-email" name="email" type="email" required maxLength={320} autoComplete="email" className={fieldCls} /></Field>
          <Field id="i-msg" label="Date, group size and occasion"><textarea id="i-msg" name="message" required minLength={10} maxLength={1000} rows={4} className={`${fieldCls} py-2.5`} /></Field>
          <div aria-hidden className="absolute -left-[9999px]"><input name="website" tabIndex={-1} autoComplete="off" /></div>
          {state.err && <p role="alert" className="text-sm text-[#f0a58a]">{state.err}</p>}
          <button type="submit" disabled={state.kind === 'sending'} className="btn-ochre min-h-12 rounded-full px-8 text-sm font-semibold uppercase tracking-[.14em]">
            {state.kind === 'sending' ? 'Sending…' : 'Send enquiry'}
          </button>
        </form>
      )}
    </Dialog>
  );
}

export function Footer() {
  const [inquiry, setInquiry] = useState(false);
  return (
    <footer className="relative overflow-hidden bg-[#10100e]">
      <div aria-hidden className="glow absolute -bottom-52 left-1/2 h-[480px] w-[900px] -translate-x-1/2" style={{ background: 'radial-gradient(50% 50% at 50% 70%, rgba(232,120,40,.4), rgba(16,16,14,0) 70%)' }} />
      <div className="relative mx-auto max-w-[1240px] px-4 pb-10 sm:px-10">
        <div className="border-t border-line-gold pt-11">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-0">
            <div data-reveal className={col}>
              <h3 className={h3}>Brand Logo<br />&amp; Philosophy</h3>
              <p className="mt-7 bg-gradient-to-b from-[#d9b27a] to-[#a8743a] bg-clip-text font-serif text-[52px] font-light uppercase leading-[.95] text-transparent">Atelier<br />Ochre</p>
              <p className="mt-3 text-sm text-[#c9a06a]">The Modern Indian Atelier &amp; Hearth</p>
            </div>
            <div data-reveal className={col}>
              <h3 className={h3}>Contact Coordinates<br />&amp; Location</h3>
              <p className={sub}>The Atelier</p>
              <address className={`${body} not-italic`}>
                {addressLine()}<br />
                {VENUE.country}<br />
                {VENUE.phone && (
                  <>
                    <a className={link} href={phoneHref()}>{VENUE.phone}</a><br />
                  </>
                )}
                <a className={`${link} break-all`} href="mailto:reservations@atelierochre.com">reservations@atelierochre.com</a>
              </address>
            </div>
            <div data-reveal className={col}>
              <h3 className={h3}>Seasonal Service<br />Hours</h3>
              <p className={sub}>The Hearth</p>
              <p className={body}>Wednesday – Sunday<br />Dinner: 17:30 – 23:30<br />Closed Monday &amp; Tuesday</p>
            </div>
            <div data-reveal className={col}>
              <h3 className={h3}>Private Dining<br />&amp; Salons</h3>
              <p className={sub}>The Salons</p>
              <p className={body}>Private Events &amp; Group Buyouts<br /><a className={`${link} break-all`} href="mailto:events@atelierochre.com">events@atelierochre.com</a></p>
              <button type="button" onClick={() => setInquiry(true)} className="mt-2.5 min-h-11 border-b border-[#c9a06a] text-[15px] text-[#e3c9a0] hover:text-ivory">Inquire for Private Dining</button>
            </div>
            <div data-reveal className={col}>
              <h3 className={h3}>Cellar Allocations<br />(Newsletter)</h3>
              <p className={sub}>The Cellar</p>
              <p className={`${body} mb-4`}>Subscribe for exclusive cellar allocations and seasonal releases.</p>
              <Newsletter />
            </div>
          </div>

          <div data-reveal className="mt-14 flex flex-wrap items-center justify-between gap-5 border-t border-line-gold pt-5 text-[13px] text-[#c4bcaf]">
            <p className="uppercase tracking-[.06em]">© 2026 Atelier Ochre. All rights reserved.</p>
            <nav aria-label="Social and press" className="flex gap-7">
              <a className={link} href="https://instagram.com/atelierochre" rel="noopener noreferrer" target="_blank">Instagram</a>
              <a className={link} href="mailto:press@atelierochre.com">Press</a>
            </nav>
            <nav aria-label="Legal" className="flex flex-wrap gap-7">
              <a className={link} href="#top">Privacy Policy</a>
              <a className={link} href="#top">Terms of Service</a>
              <a className={link} href="#top">Accessibility</a>
            </nav>
          </div>
        </div>
      </div>
      <InquiryDialog open={inquiry} onClose={() => setInquiry(false)} />
    </footer>
  );
}
