import { Fragment } from 'react';
import { ArrowRight } from 'lucide-react';
import { Embers } from '../components/Embers.tsx';

// Each word sits in a clipping mask and rises into place (animated from motion.ts).
function SplitWords({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        // The space must sit outside the clipping span: trailing whitespace inside an inline-block collapses.
        <Fragment key={i}>
          <span className="inline-block overflow-hidden pb-[.12em] align-bottom">
            <span data-word className="inline-block">{w}</span>
          </span>{' '}
        </Fragment>
      ))}
    </>
  );
}

export function Hero() {
  return (
    <section
      id="top"
      aria-labelledby="hero-h"
      className="relative flex min-h-[760px] items-center justify-center overflow-hidden border-b border-line px-6 py-24"
    >
      <div
        aria-hidden
        className="glow absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 55% at 50% 100%, rgba(217,119,54,.28), rgba(17,16,14,0) 70%), radial-gradient(40% 40% at 50% 40%, rgba(217,149,74,.07), rgba(17,16,14,0) 70%)',
        }}
      />
      <Embers rise={760} />
      <div aria-hidden className="absolute inset-y-0 left-[68px] hidden w-px bg-line lg:block" />
      <div aria-hidden className="absolute inset-y-0 right-[68px] hidden w-px bg-line lg:block" />
      <div className="relative flex max-w-5xl flex-col items-center text-center">
        <p data-hero="eyebrow" className="mb-7 text-[13px] font-medium uppercase tracking-[.34em] text-ochre-hi">Modern Indian Fine Dining</p>
        <h1
          id="hero-h"
          className="font-display text-[clamp(2.5rem,5.4vw,4.75rem)] font-light leading-[1.08] text-[#f6f1e7]"
        >
          <SplitWords text="India, Reimagined Over Fire & Spice" />
        </h1>
        <p data-hero="sub" className="mt-8 max-w-[640px] text-lg font-light leading-relaxed text-muted">
          An eleven-course journey through the regional kitchens of India, with contemporary technique, artisan produce and a live clay-oven hearth.
        </p>
        <div data-hero="cta" className="mt-11 flex flex-wrap justify-center gap-4">
          <a
            href="#reserve"
            className="btn-ochre inline-flex min-h-[52px] items-center gap-2.5 rounded-full px-8 text-xs font-semibold uppercase tracking-[.16em]"
          >
            Reserve Tasting Journey <ArrowRight size={16} aria-hidden />
          </a>
          <a
            href="#menu"
            className="inline-flex min-h-[52px] items-center rounded-full border border-[#3e3630] bg-[#181614]/50 px-8 text-xs font-medium uppercase tracking-[.16em] transition-colors hover:border-[#6b5a44] hover:bg-[#221e1a]"
          >
            Explore the Menu
          </a>
        </div>
        <p data-hero="meta" className="tabular-nums mt-16 text-xs uppercase tracking-[.2em] text-faint">
          Dinner 17:30 – 23:30 &nbsp;·&nbsp; 14 seats at the counter
        </p>
      </div>
      <span className="absolute bottom-8 right-6 text-[11px] tracking-[.2em] text-faint sm:right-24">01 / 06</span>
    </section>
  );
}
