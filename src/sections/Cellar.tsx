import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Quote {
  before: string;
  accent: string;
  source: string;
}

// Only the first quote is real copy. Replace the placeholders with genuine, attributable press or guest quotes.
const QUOTES: Quote[] = [
  {
    before: 'An unforgettable encounter with elemental gastronomy where smoke and acidity achieve ',
    accent: 'rare poetic harmony.',
    source: 'Michelin Guide Inspector’s Evaluation 2026',
  },
  { before: '[Guest or press quote 02]', accent: '', source: '[Source]' },
  { before: '[Guest or press quote 03]', accent: '', source: '[Source]' },
  { before: '[Guest or press quote 04]', accent: '', source: '[Source]' },
];

const MARQUEE = (
  <div className="flex items-center gap-[120px] whitespace-nowrap pr-[120px] text-lg uppercase tracking-[.06em] text-muted">
    <span className="inline-flex items-center gap-3">
      <svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="#D9954A" strokeWidth="1.2" aria-hidden>
        <path d="M15 3c3 4 3 9 0 13-3-4-3-9 0-13zM15 16c-1 5-5 7-9 6 1-4 4-6 9-6zM15 16c1 5 5 7 9 6-1-4-4-6-9-6zM15 16v10" />
      </svg>
      Relais &amp; Châteaux
    </span>
    <span className="inline-flex items-center gap-3">
      <svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="#D9954A" strokeWidth="1.2" aria-hidden>
        <circle cx="15" cy="15" r="11" />
        <path d="M15 25V11M15 11c-4 0-6-3-6-6 4 0 6 3 6 6zM15 15c4 0 6-3 6-6-4 0-6 3-6 6zM15 20c-3 0-5-2-5-5 3 0 5 2 5 5z" />
      </svg>
      Demeter Biodynamic
    </span>
    <span>World’s 50 Best Discovery</span>
  </div>
);

export function Cellar() {
  const [i, setI] = useState(0);
  const q = QUOTES[i];
  const step = (d: number) => setI((n) => (n + d + QUOTES.length) % QUOTES.length);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <section id="cellar" aria-labelledby="cellar-h" className="border-b border-line bg-[#12110f]">
      <div className="mx-auto max-w-[1296px] px-4 pb-16 pt-20 sm:px-10">
        <div className="grid gap-10 lg:grid-cols-[72px_minmax(0,1fr)_1px_minmax(0,1fr)]">
          <div className="hidden lg:block">
            <p className="text-[32px] font-light tracking-[.04em] text-ochre-hi">05</p>
            <div aria-hidden className="mt-2.5 h-px w-[30px] bg-ochre-hi" />
          </div>

          <div data-reveal>
            <h2 id="cellar-h" className="mb-7 text-[26px] font-light uppercase leading-tight tracking-[.06em]">
              The Cellar &amp; the Sommelier
            </h2>
            <article className="overflow-hidden rounded-xl border border-[#3a332b] bg-ink-3">
              <img
                src="/images/decanter.jpg"
                alt="Red wine being poured into a glass beside a crystal decanter"
                loading="lazy"
                className="block h-[226px] w-full object-cover"
              />
              <div className="px-[22px] pb-[18px] pt-5">
                <p className="mb-1.5 text-xs uppercase tracking-[.16em] text-muted">Sommelier’s Selection</p>
                <h3 className="font-display text-2xl font-normal text-[#f6f1e7]">2018 vintage ‘La Saignée’</h3>
                <p className="mt-1.5 text-[15px] font-light text-body">Notes of crushed flint, smoked plum, dried rowanberry. Poured alongside the clay-oven courses.</p>
                <div className="mt-[18px] border-t border-[#3a332b] pt-3 text-center">
                  <p aria-hidden className="font-script text-[30px] leading-[1.1] text-[#e3c9a0]">Jean-Laurent Morel</p>
                  <p className="mt-0.5 text-xs text-muted">Jean-Laurent Morel, Head Sommelier</p>
                </div>
              </div>
            </article>
          </div>

          <div aria-hidden className="hidden bg-[#3a332b] lg:block" />

          <div data-reveal className="flex flex-col items-center text-center">
            <h2 className="mb-14 text-[26px] font-light uppercase leading-tight tracking-[.06em]">Guest Chronicles</h2>
            <figure key={i} className="quote-anim max-w-[520px]" aria-live="polite">
              <blockquote className="font-display text-[clamp(1.75rem,3.2vw,2.9rem)] font-normal leading-[1.18] tracking-[-.015em] [text-shadow:0_0_30px_rgba(255,236,200,.18)]">
                “{q.before}
                <span className="text-ochre-hi">{q.accent}</span>”
              </blockquote>
              <figcaption className="mt-9 text-xs uppercase tracking-[.16em] text-muted">— {q.source}</figcaption>
            </figure>
            <div className="mt-16 flex items-center gap-3.5 text-sm text-muted">
              <button type="button" onClick={() => step(-1)} aria-label="Previous quote" className="flex size-11 items-center justify-center hover:text-ivory">
                <ChevronLeft size={16} />
              </button>
              <span>
                <span className="text-ivory">{pad(i + 1)}</span> / {pad(QUOTES.length)}
              </span>
              <button type="button" onClick={() => step(1)} aria-label="Next quote" className="flex size-11 items-center justify-center text-ochre-hi hover:text-ivory">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden border-t border-[#5a4a33] bg-[#10100e] py-6" aria-label="Affiliations and recognitions">
        <div className="marquee-track">
          {MARQUEE}
          <div aria-hidden>{MARQUEE}</div>
        </div>
      </div>
    </section>
  );
}
