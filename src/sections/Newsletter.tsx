import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api.ts';
import { humanToken } from '../lib/turnstile.ts';

type State = { kind: 'idle' | 'sending' | 'ok' | 'err'; msg: string };

// Its own band between booking and footer: a destination of its own, not a footer afterthought.
export function Newsletter() {
  const [state, setState] = useState<State>({ kind: 'idle', msg: '' });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setState({ kind: 'sending', msg: '' });
    try {
      const turnstileToken = await humanToken();
      await api.post('/api/newsletter', { email: f.get('email'), website: f.get('website'), turnstileToken });
      form.reset();
      setState({ kind: 'ok', msg: 'Almost done. Please open the email we just sent and confirm your subscription.' });
    } catch (err) {
      setState({ kind: 'err', msg: (err as Error).message });
    }
  }

  return (
    <section id="cellar-list" aria-labelledby="nl-h" className="relative overflow-hidden border-y border-line-gold bg-[#13110f] py-24">
      <div
        aria-hidden
        className="absolute inset-0 opacity-60"
        style={{ background: 'radial-gradient(45% 80% at 85% 50%, rgba(217,149,74,.10), rgba(19,17,15,0) 70%)' }}
      />
      <div className="relative mx-auto grid max-w-[1296px] items-center gap-12 px-4 sm:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,520px)] lg:gap-24">
        <div data-reveal>
          <p className="mb-3.5 text-xs uppercase tracking-[.2em] text-ochre-hi">The Cellar List</p>
          <h2 id="nl-h" className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-light leading-[1.05] text-ivory">
            Cellar allocations, before anyone else
          </h2>
          <p className="mt-5 max-w-xl text-[17px] font-light leading-relaxed text-muted">
            New releases from our sommelier, rare pours and the seasonal menu as it changes. Letters only when there is something worth saying.
          </p>
        </div>

        <form data-reveal onSubmit={submit} noValidate aria-describedby="nl-note">
          <label htmlFor="nl-email" className="mb-2 block text-xs uppercase tracking-[.16em] text-muted">
            Email address
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="nl-email"
              name="email"
              type="email"
              required
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={320}
              className="min-h-14 min-w-0 flex-1 rounded-full border border-line-gold bg-[#0f0e0c] px-6 text-base text-ivory placeholder:text-faint focus:border-ochre-hi"
            />
            <div aria-hidden className="absolute -left-[9999px]">
              <input name="website" tabIndex={-1} autoComplete="off" />
            </div>
            <button
              type="submit"
              disabled={state.kind === 'sending'}
              className="btn-ochre min-h-14 rounded-full px-9 text-xs font-semibold uppercase tracking-[.16em]"
            >
              {state.kind === 'sending' ? 'Subscribing…' : 'Subscribe'}
            </button>
          </div>
          <p id="nl-note" className="mt-3 text-[13px] text-muted">
            One-click unsubscribe in every email. We never share your address.
          </p>
          <p role={state.kind === 'err' ? 'alert' : 'status'} className={`mt-2 min-h-6 text-sm ${state.kind === 'err' ? 'text-[#f0a58a]' : 'text-[#e3c9a0]'}`}>
            {state.msg}
          </p>
        </form>
      </div>
    </section>
  );
}
