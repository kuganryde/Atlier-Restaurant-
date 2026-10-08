const card = 'card group relative overflow-hidden rounded-[20px] border border-line-gold bg-[#0e0d0b]';
const num = 'absolute right-[18px] top-3.5 text-xs text-[#cfc6b8]';
const h3 = 'font-display font-normal leading-[1.1] text-[#f6f1e7]';

export function Repertoire() {
  return (
    <section id="repertoire" aria-labelledby="rep-h" className="border-b border-line bg-[#12110f] py-24 md:pb-28">
      <div className="mx-auto max-w-[1296px] px-4 sm:px-10">
        <div data-reveal className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="mb-3.5 text-xs uppercase tracking-[.2em] text-ochre-hi">03 / The Repertoire</p>
            <h2 id="rep-h" className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-light leading-[1.05] text-ivory">
              The Signature Repertoire
            </h2>
            <p className="mt-3.5 text-[17px] font-light text-muted">
              Four signatures from an eleven-course progression that follows the Indian seasons.
            </p>
          </div>
          <p className="text-[13px] tracking-[.18em] text-faint">03 / 06</p>
        </div>

        {/* Gapless 12-col bento: 6 | 3 | 3 over 6, no dead cells. */}
        <div className="mt-14 grid gap-4 md:grid-cols-12 md:grid-rows-[290px_230px]">
          <article data-reveal="scale" className={`${card} min-h-[420px] md:col-span-6 md:row-span-2`}>
            <img
              src="/images/langoustine.jpg"
              alt="Charred langoustine on a dark ceramic plate with a green curry-leaf emulsion, wreathed in smoke"
              loading="lazy"
              data-parallax
              className="absolute inset-0 size-full object-cover"
            />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent from-40% to-[#0e0d0b]/95" />
            <span className={num}>01</span>
            <div className="absolute inset-x-7 bottom-6">
              <p className="mb-1.5 text-xs uppercase tracking-[.14em] text-ochre-hi">Course VII</p>
              <h3 className={`${h3} text-[clamp(1.75rem,3vw,2.4rem)]`}>Charred Langoustine in Curry-Leaf Emulsion</h3>
              <p className="mt-2.5 max-w-[420px] text-sm leading-relaxed text-body">
                Kerala-style: glazed in jaggery and kokum, finished over embers with a green curry-leaf emulsion.
              </p>
            </div>
          </article>

          <article data-reveal="scale" className={`${card} min-h-[260px] bg-gradient-to-br from-[#2a1d14] to-[#14100c] md:col-span-3`}>
            <span className={num}>02</span>
            <div className="absolute inset-x-[22px] top-5 pr-6">
              <p className="mb-1.5 text-[11px] uppercase tracking-[.14em] text-muted">Fermentation / Aging</p>
              <h3 className={`${h3} text-[28px]`}>Koji-Aged Chilli &amp; Black Garlic</h3>
            </div>
            <p className="absolute inset-x-[22px] bottom-5 text-[13px] leading-relaxed text-body">
              Kashmiri chilli and garlic aged slowly for a deep, sweet, savoury heat.
            </p>
          </article>

          <article data-reveal="scale" className={`${card} min-h-[260px] bg-[#0e0b09] md:col-span-3`}>
            <div
              aria-hidden
              className="glow absolute inset-0"
              style={{
                background:
                  'radial-gradient(70% 55% at 55% 85%, rgba(232,120,40,.55), rgba(14,11,9,0) 70%), radial-gradient(30% 25% at 70% 62%, rgba(255,190,90,.35), rgba(14,11,9,0) 70%)',
              }}
            />
            <span className={num}>03</span>
            <div className="absolute inset-x-[22px] top-5 pr-6">
              <p className="mb-1.5 text-[11px] uppercase tracking-[.14em] text-ochre-hi">The Method</p>
              <h3 className={`${h3} text-[28px]`}>The Clay-Oven Hearth</h3>
            </div>
            <p className="absolute inset-x-[22px] bottom-5 text-[13px] leading-relaxed text-[#e6dfd2]">
              Tandoor and charcoal cooking brings real smoke and char to every course.
            </p>
          </article>

          <article data-reveal="scale" className={`${card} min-h-[240px] md:col-span-6`}>
            <img
              src="/images/wines.jpg"
              alt="Bottles of wine in a candlelit cellar"
              loading="lazy"
              data-parallax
              className="absolute inset-y-0 right-0 hidden h-full w-[46%] object-cover md:block"
            />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-[#0e0d0b] from-45% via-[#0e0d0b]/55 to-[#0e0d0b]/10" />
            <span className={num}>04</span>
            <div className="absolute bottom-6 left-7 max-w-[56%] max-md:max-w-[85%]">
              <p className="mb-1.5 text-[11px] uppercase tracking-[.14em] text-ochre-hi">Pairings</p>
              <h3 className={`${h3} text-[clamp(1.5rem,2.4vw,2rem)]`}>Wine, Sake &amp; Spiced Botanicals</h3>
              <p className="mt-2.5 text-[13px] leading-relaxed text-body">
                Low-intervention wines and house-infused spirits chosen to meet spice.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
