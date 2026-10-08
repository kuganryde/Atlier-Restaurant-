import { useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';

const STAGES = [
  { n: '01', title: 'Harvest & Spice', img: '/images/flora.jpg', caption: 'Whole spices and heirloom produce from small growers, ground on stone.' },
  { n: '02', title: 'Tandoor & Ember', img: '/images/hearth.jpg', caption: 'The transformative discipline of fire, ember, and smoke.' },
  { n: '03', title: 'Living Ferment', img: '/images/ferment.jpg', caption: 'Pickles, koji and cultures aged in clay and copper.' },
  { n: '04', title: 'The Plated Canvas', img: '/images/plated.jpg', caption: 'Hand-thrown ceramics and a final brush of sauce, herb and ember.' },
];

export function Rituals() {
  const [active, setActive] = useState(1);

  return (
    <section id="rituals" aria-labelledby="rit-h" className="border-b border-line bg-[#141210] py-24">
      <div className="mx-auto max-w-[1296px] px-4 sm:px-10">
        <div className="grid gap-12 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div data-reveal className="flex flex-col justify-between gap-12">
            <div>
              <h2 id="rit-h" className="font-display text-[clamp(2.5rem,4.6vw,4rem)] font-light leading-[1.05] text-ivory">
                The Artisan Rituals
              </h2>
              <p className="mt-7 max-w-[320px] text-[15px] font-light leading-[1.7] text-[#c4bcaf]">
                Each dish passes through four stages of craft, from the spice jar to the finished plate.
              </p>
              <ol className="mt-11 flex flex-col gap-1.5">
                {STAGES.map((s, i) => (
                  <li key={s.n}>
                    <button
                      type="button"
                      onClick={() => setActive(i)}
                      aria-label={`${s.n} ${s.title}`}
                      aria-pressed={active === i}
                      className={`flex min-h-11 items-center gap-3.5 text-[15px] tracking-[.06em] ${active === i ? 'text-ochre-hi' : 'text-faint hover:text-ivory'}`}
                    >
                      <span className="w-7">{s.n}</span>
                      <span aria-hidden className={`block h-px bg-ochre transition-all duration-500 ${active === i ? 'w-24' : 'w-0'}`} />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
            <a href="#reserve" className="inline-flex min-h-11 items-center gap-2.5 text-xs uppercase tracking-[.16em]">
              Discover the process <ArrowRight size={14} aria-hidden />
            </a>
          </div>

          <div data-reveal="scale" role="group" aria-label="The four stages" className="flex h-auto flex-col gap-3 lg:h-[628px] lg:flex-row">
            {STAGES.map((s, i) => {
              const on = active === i;
              return (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => setActive(i)}
                  onMouseEnter={() => setActive(i)}
                  aria-label={`${s.n} ${s.title}`}
                  aria-pressed={on}
                  className={`relative min-h-[110px] min-w-0 overflow-hidden rounded-md border bg-[#0e0d0b] text-left transition-[flex,border-color] duration-700 ease-out ${on ? 'border-ochre-lo lg:flex-[2.4_1_0] max-lg:min-h-[320px]' : 'border-[#2f2923] lg:flex-[1_1_0]'}`}
                >
                  <img src={s.img} alt="" loading="lazy" className={`absolute inset-0 size-full object-cover transition-transform duration-[7000ms] ease-out ${on ? 'scale-110' : 'scale-100'}`} />
                  {on ? (
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 bg-gradient-to-b from-transparent to-[#0e0d0b]/90 to-40% p-5 pt-16">
                      <div>
                        <p className="mb-2 text-xs uppercase tracking-[.14em] text-ivory">
                          <span className="mr-2 rounded-[3px] bg-[#c9843a] px-2 py-0.5 font-semibold text-[#17110a]">{s.n}</span>
                          {s.title}
                        </p>
                        <p className="max-w-[260px] text-sm leading-relaxed text-[#e6dfd2]">{s.caption}</p>
                      </div>
                      <span aria-hidden className="flex h-[30px] w-11 flex-none items-center justify-center rounded-full border border-line-gold text-ochre-hi">
                        <Plus size={14} />
                      </span>
                    </div>
                  ) : (
                    <div className="absolute bottom-0 left-0 top-[62%] flex w-11 items-end justify-center bg-[#0e0d0b]/90 pb-4 max-lg:inset-x-0 max-lg:top-auto max-lg:h-11 max-lg:w-auto max-lg:items-center max-lg:justify-start max-lg:px-4 max-lg:pb-0">
                      <span className="text-xs uppercase tracking-[.16em] text-ivory [writing-mode:vertical-rl] [transform:rotate(180deg)] max-lg:[transform:none] max-lg:[writing-mode:horizontal-tb]">
                        <span className="text-ochre-hi">{s.n}</span>&nbsp; {s.title}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-12 text-center text-xs uppercase tracking-[.2em] text-faint">04 / 06</p>
      </div>
    </section>
  );
}
