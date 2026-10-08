import { useState } from 'react';
import { BookOpen, List } from 'lucide-react';
import { COURSES, TAG_LABEL } from '../shared/siteContent.ts';
import { MenuBook } from '../components/MenuBook.tsx';
import { Jali } from '../components/motifs.tsx';

export function Menu() {
  const [view, setView] = useState<'book' | 'list'>('book');
  const tab = (on: boolean) => `inline-flex min-h-11 items-center gap-2 rounded-full border px-5 text-xs uppercase tracking-[.14em] transition-colors ${on ? 'border-ochre bg-[#2a1d14] text-ochre-hi' : 'border-[#3a2f23] text-faint hover:text-ivory'}`;

  return (
    <section id="menu" aria-labelledby="menu-h" className="relative overflow-hidden border-b border-line bg-[#13110f] py-24">
      <Jali id="jali-menu" className="opacity-[.05]" />
      <div className="relative mx-auto max-w-[1296px] px-4 sm:px-10">
        <div data-reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="mb-3.5 text-xs uppercase tracking-[.2em] text-ochre-hi">The Eleven Courses</p>
            <h2 id="menu-h" className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-light leading-[1.05] text-ivory">
              A journey across India, on one counter
            </h2>
            <p className="mt-4 text-[17px] font-light leading-relaxed text-muted">
              From the Konkan coast to the Awadhi courts and the clay ovens of Punjab, each course is cooked to order by
              hand: stone-ground masalas, slow ferments, live fire. Turn the pages.
            </p>
          </div>
          <div role="group" aria-label="Menu view" className="flex gap-2">
            <button type="button" aria-pressed={view === 'book'} onClick={() => setView('book')} className={tab(view === 'book')}>
              <BookOpen size={15} aria-hidden /> Menu book
            </button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} className={tab(view === 'list')}>
              <List size={15} aria-hidden /> Read as a list
            </button>
          </div>
        </div>

        {view === 'book' ? (
          <div data-reveal className="mt-12"><MenuBook /></div>
        ) : (
          <ol className="mt-14 grid gap-x-16 border-t border-line-gold md:grid-cols-2">
            {COURSES.map((c) => (
              <li key={c.n} className="flex gap-5 border-b border-line py-6">
                <span className="w-10 flex-none font-serif text-xl text-ochre-hi">{c.n}</span>
                <div>
                  <h3 className="font-display text-2xl font-normal leading-tight text-[#f6f1e7]">{c.name}</h3>
                  <p className="mt-1 text-xs uppercase tracking-[.16em] text-ochre-hi">{c.region}</p>
                  <p className="mt-2.5 text-[15px] font-light leading-relaxed text-body">{c.note}</p>
                  <ul className="mt-3 flex flex-wrap gap-2" aria-label="Dietary information">
                    {c.tags.map((t) => (
                      <li key={t} className="rounded-full border border-[#5a4a33] px-2.5 py-0.5 text-[11px] uppercase tracking-[.12em] text-muted" title={TAG_LABEL[t]}>
                        <span aria-hidden>{t}</span>
                        <span className="sr-only">{TAG_LABEL[t]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        )}

        <p data-reveal className="mt-10 max-w-2xl text-sm leading-relaxed text-muted">
          The menu follows the season and changes without notice. Vegetarian, vegan and allergen-aware menus are available:
          please tell us when you book.
        </p>
      </div>
    </section>
  );
}
