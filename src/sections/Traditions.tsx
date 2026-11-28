import { useState } from 'react';
import { DABBA, RASAS, TECHNIQUES } from '../shared/siteContent.ts';
import { Jali, Lotus, OrnamentRule, Paisley, SpiceIcon, ToranaBand } from '../components/motifs.tsx';

const deva = 'font-[family-name:var(--font-deva)]';

/** The masala dabba, seen from above: seven wells around a steel tin. Each well is a real button. */
function MasalaDabba() {
  const [i, setI] = useState(0);
  const cur = DABBA[i];
  // Centre well + six around it.
  const pos = [[50, 50], ...Array.from({ length: 6 }, (_, k) => {
    const a = (k * 60 - 90) * (Math.PI / 180);
    return [50 + 31 * Math.cos(a), 50 + 31 * Math.sin(a)];
  })];
  return (
    <div className="grid items-center gap-10 md:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div role="group" aria-label="The masala dabba: choose a spice" className="relative mx-auto aspect-square w-full max-w-[420px]">
        <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 size-full text-ochre-lo" fill="none" stroke="currentColor">
          <circle cx="50" cy="50" r="49" strokeWidth=".6" />
          <circle cx="50" cy="50" r="46" strokeWidth=".3" strokeDasharray="1 1.6" />
          <circle cx="50" cy="50" r="45" fill="#1a1511" strokeWidth=".8" />
          {Array.from({ length: 24 }, (_, k) => (
            <circle key={k} cx={50 + 47.5 * Math.cos((k * 15 * Math.PI) / 180)} cy={50 + 47.5 * Math.sin((k * 15 * Math.PI) / 180)} r=".5" fill="currentColor" stroke="none" />
          ))}
        </svg>
        {DABBA.map((s, k) => {
          const on = k === i;
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              aria-label={`${s.name} (${s.roman})`}
              onClick={() => setI(k)}
              onMouseEnter={() => setI(k)}
              style={{ left: `${pos[k][0]}%`, top: `${pos[k][1]}%` }}
              className={`absolute flex size-[27%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border transition-[transform,border-color,background-color,color] duration-500 ${on ? 'scale-110 border-ochre bg-[#2a1d14] text-ochre-hi shadow-[0_0_28px_rgba(232,150,63,.35)]' : 'border-[#4a3d2e] bg-[#12100d] text-[#9a8a72] hover:border-ochre-lo hover:text-ochre-hi'}`}
            >
              <SpiceIcon name={s.key} size={34} className="size-[54%]" strokeWidth={1.1} />
            </button>
          );
        })}
      </div>

      <div aria-live="polite" className="min-h-[220px]">
        <p className="text-xs uppercase tracking-[.2em] text-ochre-hi">The masala dabba</p>
        <h3 className="mt-3 font-display text-[clamp(2rem,3.4vw,2.9rem)] font-light leading-[1.05] text-ivory">{cur.name}</h3>
        <p className="mt-2 text-lg text-ochre-hi">
          <span lang="hi" className={deva}>{cur.deva}</span>
          <span className="ml-3 text-sm italic text-muted">{cur.roman}</span>
        </p>
        <p className="mt-5 max-w-[460px] text-[16px] font-light leading-[1.75] text-body">{cur.role}</p>
        <p className="mt-6 max-w-[460px] text-sm leading-relaxed text-faint">
          Nearly every Indian kitchen keeps these seven in a round steel tin, within arm&rsquo;s reach of the stove. We keep ours the same way.
        </p>
      </div>
    </div>
  );
}

export function Traditions() {
  return (
    <section id="traditions" aria-labelledby="trad-h" className="relative overflow-hidden border-b border-line bg-[#13110e]">
      <ToranaBand className="relative z-10 border-b border-line" />
      <div className="relative">
        <Jali id="jali-trad" className="opacity-[.07]" />
        <Lotus aria-hidden className="pointer-events-none absolute -right-40 top-10 hidden w-[620px] text-ochre opacity-[.07] motion-safe:animate-[spin_240s_linear_infinite] lg:block" />

        <div className="relative mx-auto max-w-[1296px] px-4 py-24 sm:px-10">
          <div data-reveal className="max-w-3xl">
            <p className="mb-3.5 text-xs uppercase tracking-[.2em] text-ochre-hi">Rooted in the Indian kitchen</p>
            <h2 id="trad-h" className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-light leading-[1.05] text-ivory">
              Old techniques, cooked with intent
            </h2>
            <p className="mt-4 text-[17px] font-light leading-relaxed text-muted">
              Before there were menus there were traditions: six tastes to balance a meal, a tin of spices by the stove, fire and stone and slow steam.
              Every course here begins in one of them.
            </p>
          </div>

          {/* Atithi Devo Bhava */}
          <div data-reveal className="relative mt-14 overflow-hidden rounded-[20px] border border-line-gold bg-gradient-to-br from-[#241a12] to-[#14100c] px-6 py-10 text-center sm:px-12">
            <Paisley aria-hidden className="absolute left-5 top-5 hidden w-12 rotate-[-12deg] text-ochre-lo opacity-60 sm:block" />
            <Paisley aria-hidden className="absolute bottom-5 right-5 hidden w-12 rotate-[168deg] text-ochre-lo opacity-60 sm:block" />
            <p lang="sa" className={`${deva} text-[clamp(2.1rem,5.2vw,3.9rem)] leading-[1.25] text-ochre-hi`}>अतिथि देवो भव</p>
            <p className="mt-2 font-display text-xl italic text-ivory">Atithi devo bhava: the guest is god</p>
            <p className="mx-auto mt-3 max-w-[520px] text-sm leading-relaxed text-muted">
              An old teaching from the Taittiriya Upanishad, and the rule of every Indian home. It is how we set our counter.
            </p>
          </div>

          {/* Shad rasa */}
          <div className="mt-20">
            <div data-reveal className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="mb-2 text-xs uppercase tracking-[.2em] text-ochre-hi">Shad rasa</p>
                <h3 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-light text-ivory">The six tastes</h3>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-muted">
                Ayurveda names six tastes, and a classic Indian meal reaches for all of them. We compose the eleven courses with that balance in mind.
              </p>
            </div>
            {/* Varied spans (5/4/3 over 3/4/5, then a full-width strip) so the six tastes read as a composed plate, not a card grid. */}
            <ul className="mt-8 grid gap-3 lg:grid-cols-12 lg:[grid-auto-rows:minmax(150px,auto)]">
              {RASAS.map((r, k) => {
                const span = ['lg:col-span-5 lg:row-span-2', 'lg:col-span-4', 'lg:col-span-3', 'lg:col-span-3', 'lg:col-span-4', 'lg:col-span-12'][k];
                const feature = k === 0;
                const strip = k === 5;
                return (
                  <li key={r.key} data-reveal className={`group relative flex overflow-hidden rounded-xl border border-[#3a2f23] bg-[#171310] p-5 transition-colors duration-150 hover:border-ochre-lo ${span} ${strip ? 'flex-col justify-between gap-3 sm:flex-row sm:items-end' : 'flex-col justify-end'} ${feature ? 'lg:p-8' : ''}`}>
                    <span aria-hidden className={`pointer-events-none absolute -right-2 -top-4 font-serif leading-none text-ochre opacity-[.07] tabular-nums ${feature ? 'text-[220px]' : 'text-[96px]'}`}>{k + 1}</span>
                    <div>
                      <p lang="hi" className={`${deva} leading-tight text-ochre-hi ${feature ? 'text-[64px]' : 'text-[34px]'}`}>{r.deva}</p>
                      <p className={`mt-1 font-display text-ivory ${feature ? 'text-4xl' : 'text-2xl'}`}>
                        {r.name} <span className="text-base font-light italic text-muted">· {r.taste}</span>
                      </p>
                    </div>
                    <p className={`text-[14px] leading-relaxed text-body ${feature ? 'mt-6 max-w-[320px] text-[15px]' : 'mt-2.5'} ${strip ? 'sm:mt-0 sm:max-w-[420px] sm:text-right' : ''}`}>{r.found}</p>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Masala dabba */}
          <div className="mt-24">
            <OrnamentRule className="mb-14" />
            <div data-reveal><MasalaDabba /></div>
          </div>

          {/* Techniques: sticky title on the left, ruled rows on the right: structure from type and alignment, no cards. */}
          <div className="mt-24 grid gap-10 lg:grid-cols-12">
            <div data-reveal className="lg:col-span-4">
              <div className="lg:sticky lg:top-28">
                <p className="mb-2 text-xs uppercase tracking-[.2em] text-ochre-hi">Six disciplines</p>
                <h3 className="font-display text-[clamp(1.75rem,3vw,2.5rem)] font-light text-ivory">Fire, stone, steam and fat</h3>
                <p className="mt-4 max-w-[300px] text-sm leading-relaxed text-muted">The methods behind the eleven courses, each older than the menu it now serves.</p>
              </div>
            </div>
            <ol className="divide-y divide-[#3a2f23] border-y border-[#3a2f23] lg:col-span-8">
              {TECHNIQUES.map((t, k) => (
                <li key={t.name} data-reveal className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 py-6 sm:grid-cols-[3rem_minmax(0,14rem)_minmax(0,1fr)] sm:gap-x-8">
                  <span className="font-serif text-sm text-ochre-lo tabular-nums sm:pt-2">{String(k + 1).padStart(2, '0')}</span>
                  <p className="font-display text-[28px] leading-none text-ivory">
                    {t.name} <span lang="hi" className={`${deva} ml-1.5 block text-xl text-ochre-hi sm:mt-1.5`}>{t.deva}</span>
                  </p>
                  <p className="col-start-2 text-[15px] leading-relaxed text-body sm:col-start-3 sm:pt-1.5">{t.line}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
