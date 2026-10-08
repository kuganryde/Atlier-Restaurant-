import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { COURSES, RASAS, TAG_LABEL, type Course } from '../shared/siteContent.ts';
import { Lotus, OrnamentRule, Paisley, SpiceIcon } from './motifs.tsx';

// An immersive tasting-menu book. Leaves turn in 3D around the spine (CSS only: transform and
// opacity, GPU friendly). Wide screens show two pages at a time, phones show one. Reduced-motion
// users get the same pages without the turn. Every control is a real button, the arrow keys turn
// pages, and a swipe works on touch. Pages that are not on view are hidden from assistive tech.

const N = COURSES.length; // 11 courses -> leaves 0..11 (cover + 11), progress p 0..12
const LEAVES = N + 1;
const deva = 'font-[family-name:var(--font-deva)]';
const rasaOf = (k: string) => RASAS.find((r) => r.key === k)!;
const roman = (n: number) => COURSES[n - 1].n;

function useTwoUp() {
  const q = '(min-width: 860px)';
  const [two, setTwo] = useState(() => (typeof window === 'undefined' ? true : window.matchMedia(q).matches));
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setTwo(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return two;
}

// ------------------------------------------------------------------ page faces

const Page = ({ side, children, className = '' }: { side: 'l' | 'r'; children: ReactNode; className?: string }) => (
  <div className={`page page-${side} relative flex size-full flex-col overflow-hidden px-[8%] py-[7%] ${className}`}>
    <span aria-hidden className="pointer-events-none absolute inset-[3.2%] border border-[#6b5638]/55" />
    <span aria-hidden className="pointer-events-none absolute inset-[4.2%] border border-[#6b5638]/25" />
    {children}
  </div>
);

function Chips({ course }: { course: Course }) {
  return (
    <>
      <ul className="flex flex-wrap gap-1.5" aria-label="Key spices">
        {course.spices.map((s) => (
          <li key={s} className="flex items-center gap-1.5 rounded-full border border-[#5a4a33] px-2.5 py-1 text-[11px] uppercase tracking-[.08em] text-body">
            <SpiceIcon name={s} size={14} className="size-3.5 flex-none text-ochre-hi" />
            {s}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted" aria-label="Leading tastes">
        {course.rasa.map((k) => (
          <span key={k}>
            <span lang="hi" className={`${deva} mr-1.5 text-[15px] text-ochre-hi`}>{rasaOf(k).deva}</span>
            {rasaOf(k).name}
          </span>
        ))}
      </p>
    </>
  );
}

const Tags = ({ course }: { course: Course }) => (
  <ul className="flex flex-wrap gap-2" aria-label="Dietary information">
    {course.tags.map((t) => (
      <li key={t} className="rounded-full border border-[#5a4a33] px-2.5 py-0.5 text-[11px] uppercase tracking-[.12em] text-muted" title={TAG_LABEL[t]}>
        <span aria-hidden>{t}</span>
        <span className="sr-only">{TAG_LABEL[t]}</span>
      </li>
    ))}
  </ul>
);

/** Left page of a spread: the illustrated page for a course. */
function ArtPage({ course }: { course: Course }) {
  return (
    <Page side="l">
      <div className="relative flex flex-1 flex-col items-center justify-center text-center">
        <Lotus className="absolute left-1/2 top-[42%] w-[96%] max-w-[360px] -translate-x-1/2 -translate-y-1/2 text-ochre opacity-[.22]" />
        <p className="relative font-display text-[clamp(4.5rem,11vw,7.5rem)] font-light leading-none text-ochre-hi [text-shadow:0_0_40px_rgba(232,150,63,.35)]">{course.n}</p>
        <p className="relative mt-3 text-[11px] uppercase tracking-[.3em] text-ochre-hi">{course.region}</p>
      </div>
      <div className="relative">
        <OrnamentRule className="mb-4" />
        <p className="mb-2.5 text-[10px] uppercase tracking-[.24em] text-faint">Technique · {course.technique}</p>
        <Chips course={course} />
      </div>
    </Page>
  );
}

/** Right page of a spread: the dish itself. */
function DishPage({ course, no }: { course: Course; no: number }) {
  return (
    <Page side="r">
      <p className="text-[10px] uppercase tracking-[.3em] text-ochre-hi">Course {course.n} of XI</p>
      <h3 className="mt-[6%] font-display text-[clamp(1.55rem,3.1vw,2.35rem)] font-light leading-[1.1] text-[#f6f1e7]">{course.name}</h3>
      <OrnamentRule className="my-[6%]" />
      <p className="relative z-[2] text-[clamp(.9rem,1.5vw,1.1rem)] font-light leading-[1.8] text-body">{course.note}</p>
      <Paisley aria-hidden className="pointer-events-none absolute -bottom-[4%] -right-[6%] w-[62%] rotate-[-18deg] text-ochre opacity-[.09]" strokeWidth={0.6} />
      <div className="relative z-[2] mt-auto flex items-end justify-between gap-3 pt-5">
        <Tags course={course} />
        <span className="font-serif text-xs text-faint" aria-hidden>{no}</span>
      </div>
    </Page>
  );
}

/** Phone page: art and dish folded into one. */
function CompactPage({ course }: { course: Course }) {
  return (
    <Page side="r" className="!px-[7%]">
      <Lotus aria-hidden className="pointer-events-none absolute -right-[18%] -top-[8%] w-[70%] text-ochre opacity-[.12]" />
      <div className="relative flex items-baseline justify-between">
        <p className="font-display text-[52px] font-light leading-none text-ochre-hi">{course.n}</p>
        <p className="text-[10px] uppercase tracking-[.26em] text-ochre-hi">{course.region}</p>
      </div>
      <h3 className="relative mt-[5%] font-display text-[clamp(1.45rem,6.2vw,1.9rem)] font-light leading-[1.1] text-[#f6f1e7]">{course.name}</h3>
      <p className="relative z-[2] mt-[4%] text-[15px] font-light leading-[1.7] text-body">{course.note}</p>
      <Paisley aria-hidden className="pointer-events-none absolute bottom-[22%] right-[-8%] w-[60%] rotate-[-18deg] text-ochre opacity-[.08]" strokeWidth={0.6} />
      <div className="relative z-[2] mt-auto space-y-3 pt-4">
        <Chips course={course} />
        <Tags course={course} />
      </div>
    </Page>
  );
}

function CoverPage({ onOpen }: { onOpen: () => void }) {
  return (
    <Page side="r" className="cover items-center justify-between text-center">
      <p className="text-[10px] uppercase tracking-[.4em] text-ochre-hi">Modern Indian Fine Dining</p>
      <div className="relative flex flex-1 flex-col items-center justify-center gap-[4%]">
        <Lotus className="w-[62%] max-w-[240px] text-ochre-hi opacity-80" strokeWidth={0.6} />
        <p className="font-display text-[clamp(1.6rem,3.2vw,2.3rem)] font-light uppercase leading-[1.15] tracking-[.2em] text-ivory-hi">
          Atelier <span className="text-ochre">Ochre</span>
        </p>
      </div>
      <div>
        <p className="font-display text-xl italic text-ivory">The Tasting Menu</p>
        <p className="mt-1 text-[11px] uppercase tracking-[.22em] text-faint">Eleven courses · eleven kitchens</p>
        <button type="button" onClick={onOpen} className="btn-ochre mt-5 inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-[11px] font-semibold uppercase tracking-[.16em]">
          Open the menu <ChevronRight size={14} aria-hidden />
        </button>
      </div>
    </Page>
  );
}

const SeasonPage = () => (
  <Page side="l" className="justify-center text-center">
    <Paisley aria-hidden className="mx-auto w-14 text-ochre-lo" />
    <p className="mt-5 font-display text-2xl font-light text-ivory">The menu follows the season</p>
    <OrnamentRule className="my-5" />
    <p className="text-[14px] font-light leading-[1.75] text-body">
      Dishes change without notice as produce and spice harvests turn. Vegetarian, vegan and allergen-aware menus are available:
      please tell us when you book.
    </p>
  </Page>
);

const EndPage = () => (
  <Page side="r" className="items-center justify-center text-center">
    <Lotus aria-hidden className="w-[60%] max-w-[220px] text-ochre-hi opacity-70" strokeWidth={0.6} />
    <p className="mt-6 font-display text-[clamp(1.5rem,3vw,2.1rem)] font-light leading-tight text-ivory">Your seat at the hearth</p>
    <p className="mt-2 max-w-[260px] text-[14px] font-light leading-relaxed text-body">Fourteen counter seats, two seatings a night.</p>
    <a href="#reserve" className="btn-ochre mt-6 inline-flex min-h-11 items-center gap-2 rounded-full px-7 text-[11px] font-semibold uppercase tracking-[.16em]">Reserve a table</a>
  </Page>
);

// ------------------------------------------------------------------ the book

export function MenuBook() {
  const two = useTwoUp();
  const [p, setP] = useState(0); // leaves turned so far
  const [target, setTarget] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Walk toward the target one leaf at a time so jumping several courses ripples instead of snapping.
  useEffect(() => {
    if (p === target) return;
    if (reduce) { setP(target); return; }
    const id = window.setTimeout(() => setP((x) => x + Math.sign(target - x)), 150);
    return () => window.clearTimeout(id);
  }, [p, target, reduce]);

  const go = useCallback((to: number) => setTarget(Math.max(0, Math.min(LEAVES, to))), []);
  const next = () => go(target + 1);
  const prev = () => go(target - 1);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(LEAVES); }
  };

  const down = useRef<number | null>(null);
  const onDown = (e: PointerEvent) => { down.current = (e.target as HTMLElement).closest('button,a') ? null : e.clientX; };
  const onUp = (e: PointerEvent) => {
    if (down.current == null) return;
    const dx = e.clientX - down.current;
    down.current = null;
    if (dx < -50) next(); else if (dx > 50) prev();
  };

  const course = target >= 1 && target <= N ? COURSES[target - 1] : null;
  const status = target === 0 ? 'Menu cover' : course ? `Course ${course.n} of XI: ${course.name}, ${course.region}` : 'End of the menu';

  // Faces currently on view (all others are hidden from assistive technology and the tab order).
  const visible = (leaf: number, face: 'front' | 'back') => {
    if (two) return face === 'front' ? leaf === p : leaf === p - 1;
    return face === 'front' && leaf === p;
  };
  const hide = (v: boolean) => (v ? {} : ({ 'aria-hidden': true, inert: true } as Record<string, unknown>));

  const frontOf = (k: number): ReactNode => {
    if (k === 0) return <CoverPage onOpen={next} />;
    return two ? <DishPage course={COURSES[k - 1]} no={k * 2 + 1} /> : <CompactPage course={COURSES[k - 1]} />;
  };
  const backOf = (k: number): ReactNode => (k < N ? <ArtPage course={COURSES[k]} /> : <SeasonPage />);

  return (
    <div className="relative">
      <div
        ref={wrap}
        role="group"
        aria-roledescription="book"
        aria-label="Tasting menu book. Use the arrow keys or the buttons to turn pages."
        tabIndex={0}
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerUp={onUp}
        className="relative mx-auto select-none overflow-visible rounded-md py-6 outline-offset-8 [touch-action:pan-y]"
      >
        <div className={`book ${two ? 'two-up' : 'single'}`} data-closed={p === 0} data-open={p > 0}>
          {two && p > 0 && <div aria-hidden className="page-underlay-l" />}
          <div className="page-base-r" {...hide(p === LEAVES)}><EndPage /></div>
          {Array.from({ length: LEAVES }, (_, k) => {
            const flipped = k < p;
            return (
              <div key={k} className={`leaf ${flipped ? 'flipped' : ''}`} style={{ zIndex: flipped ? k : LEAVES - k }}>
                <div className="face front" {...hide(visible(k, 'front'))}>{frontOf(k)}<span aria-hidden className="shade" /></div>
                {two && <div className="face back" {...hide(visible(k, 'back'))}>{backOf(k)}<span aria-hidden className="shade" /></div>}
              </div>
            );
          })}
        </div>
      </div>

      <p role="status" aria-live="polite" className="sr-only">{status}</p>

      <div className="mt-6 flex flex-col items-center gap-5">
        <div className="flex items-center gap-4">
          <button type="button" onClick={prev} disabled={target === 0} aria-label="Previous page" className="flex size-12 items-center justify-center rounded-full border border-line-gold text-ochre-hi transition-colors hover:bg-[#241a12] disabled:opacity-30 disabled:hover:bg-transparent">
            <ChevronLeft size={20} aria-hidden />
          </button>
          <p className="min-w-[200px] text-center text-xs uppercase tracking-[.18em] text-muted" aria-hidden>
            {target === 0 ? 'Cover' : course ? `Course ${course.n} of XI` : 'Reserve'}
          </p>
          <button type="button" onClick={next} disabled={target === LEAVES} aria-label="Next page" className="flex size-12 items-center justify-center rounded-full border border-line-gold text-ochre-hi transition-colors hover:bg-[#241a12] disabled:opacity-30 disabled:hover:bg-transparent">
            <ChevronRight size={20} aria-hidden />
          </button>
        </div>
        <nav aria-label="Jump to a course" className="flex max-w-full flex-wrap justify-center gap-1.5">
          {COURSES.map((c, i) => (
            <button
              key={c.n}
              type="button"
              onClick={() => go(i + 1)}
              aria-label={`Course ${c.n}: ${c.name}`}
              aria-current={target === i + 1 ? 'page' : undefined}
              className={`min-h-9 min-w-9 rounded-full border px-2 font-serif text-[13px] transition-colors ${target === i + 1 ? 'border-ochre bg-[#2a1d14] text-ochre-hi' : 'border-[#3a2f23] text-faint hover:border-ochre-lo hover:text-ivory'}`}
            >
              {c.n}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

