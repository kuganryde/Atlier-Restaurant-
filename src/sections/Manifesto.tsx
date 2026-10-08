import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

function Pill({ src, alt, className }: { src: string; alt: string; className: string }) {
  return (
    <span className={`relative mx-1 inline-block overflow-hidden rounded-full border border-[#3a332b] align-middle ${className}`}>
      <img src={src} alt={alt} loading="lazy" data-parallax className="absolute inset-0 size-full object-cover" />
    </span>
  );
}

export function Manifesto() {
  const ref = useRef<HTMLHeadingElement>(null);

  // Scrubbed word reveal. Skipped entirely for reduced-motion users (text stays fully visible).
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !ref.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.scrub',
        { opacity: 0.18 },
        {
          opacity: 1,
          stagger: 0.12,
          ease: 'none',
          scrollTrigger: { trigger: ref.current, start: 'top 80%', end: 'bottom 50%', scrub: 0.6 },
        },
      );
    }, ref);
    return () => ctx.revert();
  }, []);

  return (
    <section
      id="philosophy"
      aria-labelledby="manifesto-h"
      className="relative flex min-h-[800px] items-center border-b border-line bg-gradient-to-b from-[#15130f] via-[#1b1713] to-[#15130f]"
    >
      <span className="absolute left-6 top-8 text-[11px] tracking-[.2em] text-faint">02</span>
      <span className="absolute right-6 top-8 text-[11px] tracking-[.2em] text-faint">02 / 06</span>
      <div className="mx-auto w-full max-w-[1296px] px-4 py-28 sm:px-10">
        <div className="grid items-end gap-10 lg:grid-cols-[72px_minmax(0,1fr)_240px]">
          <div aria-hidden className="hidden h-[520px] gap-2 lg:flex">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} data-grow className="w-px bg-[#4a433a]" />
            ))}
          </div>
          <h2
            id="manifesto-h"
            ref={ref}
            className="font-display text-[clamp(2.5rem,6vw,5.25rem)] font-normal leading-[1.02] tracking-[-.03em]"
          >
            <span className="scrub text-ivory-hi [text-shadow:0_0_36px_rgba(255,236,200,.28)]">We celebrate</span>{' '}
            <Pill src="/images/pill-roots.jpg" alt="Heirloom roots and spices on dark soil" className="h-[72px] w-[206px]" />
            <br />
            <span className="scrub text-ivory-hi [text-shadow:0_0_36px_rgba(255,236,200,.28)]">heirloom spice,</span>
            <br />
            <span className="scrub text-[#9a9185]">clay-oven smoke, and</span>
            <br />
            <Pill src="/images/pill-copper.jpg" alt="Copper fermentation vessels" className="mr-3 h-[68px] w-[154px]" />
            <span className="scrub text-[#8a8175]">living ferments.</span>
          </h2>
          <p data-reveal className="pb-3 text-base font-light leading-relaxed text-body">
            From the stone-ground masala to the slow magic of fermentation, we cook the many kitchens of India with modern
            precision. Every spice comes from small growers and every dish is finished by hand, honouring zero-waste techniques.
          </p>
        </div>
        <div data-reveal className="mt-16 flex flex-wrap items-end justify-between gap-6 text-faint">
          <p className="text-[11px] uppercase tracking-[.2em]">Artisan produce · Zero-waste kitchen</p>
          <a href="#repertoire" className="flex items-center gap-3 text-sm hover:text-ivory">
            Scroll to explore
            <svg width="14" height="30" viewBox="0 0 14 30" fill="none" stroke="currentColor" aria-hidden>
              <path d="M7 0v28M2 23l5 5 5-5" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}
