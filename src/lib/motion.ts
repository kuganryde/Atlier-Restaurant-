import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Site-wide motion, driven by data attributes so components stay declarative:
 *   data-hero      load-in sequence (hero only)
 *   data-word      masked headline word rise (hero h1)
 *   data-reveal    fade + rise when scrolled into view (batched, so siblings stagger)
 *   data-grow      vertical rule that draws itself
 *   data-parallax  image that drifts inside its overflow-hidden frame
 * Everything runs only for `prefers-reduced-motion: no-preference`. The `motion` class that
 * hides elements before they animate is added here, so without JS (or with reduced motion)
 * every element is simply visible. Only transform and opacity are animated.
 */
export function initMotion(): () => void {
  const root = document.documentElement;
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    try {
      root.classList.add('motion');

      // Hero entrance
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, delay: 0.1 });
      tl.to('[data-hero="eyebrow"]', { opacity: 1, y: 0, duration: 0.8 })
        .to('[data-word]', { y: 0, duration: 1.1, stagger: 0.09 }, '-=0.5')
        .to('[data-hero="sub"]', { opacity: 1, y: 0, duration: 0.9 }, '-=0.6')
        .to('[data-hero="cta"]', { opacity: 1, y: 0, duration: 0.8 }, '-=0.6')
        .to('[data-hero="meta"]', { opacity: 1, y: 0, duration: 0.8 }, '-=0.5');

      // Scroll reveals: batch so elements entering together stagger instead of popping at once
      ScrollTrigger.batch('[data-reveal]', {
        start: 'top 93%',
        once: true,
        onEnter: (els) =>
          gsap.to(els, { opacity: 1, y: 0, scale: 1, duration: 0.95, ease: 'power3.out', stagger: 0.12, overwrite: 'auto' }),
      });

      ScrollTrigger.batch('[data-grow]', {
        start: 'top 92%',
        once: true,
        onEnter: (els) => gsap.to(els, { scaleY: 1, duration: 1.4, ease: 'power3.inOut', stagger: 0.08 }),
      });

      // Safety net: content near the very bottom of the page can never reach a mid-viewport
      // trigger line, so reveal anything still hidden once the page end is reached.
      ScrollTrigger.create({
        trigger: document.body,
        start: 'bottom bottom',
        onEnter: () => {
          gsap.to('[data-reveal]', { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'power3.out', stagger: 0.05, overwrite: 'auto' });
          gsap.to('[data-grow]', { scaleY: 1, duration: 0.7, overwrite: 'auto' });
        },
      });

      // Image parallax inside its frame (frame clips; image is pre-scaled in CSS so edges never show)
      gsap.utils.toArray<HTMLElement>('[data-parallax]').forEach((el) => {
        gsap.fromTo(
          el,
          { yPercent: -7 },
          {
            yPercent: 7,
            ease: 'none',
            scrollTrigger: { trigger: el.parentElement ?? el, start: 'top bottom', end: 'bottom top', scrub: true },
          },
        );
      });

      // Reading-progress line under the header
      gsap.to('[data-progress]', {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
      });

      // Layout settles after fonts/images: recompute trigger positions once.
      const refresh = () => ScrollTrigger.refresh();
      window.addEventListener('load', refresh, { once: true });
      document.fonts?.ready.then(refresh).catch(() => undefined);
    } catch (err) {
      // Fail open: never leave content hidden because an animation could not start.
      console.warn('[motion] disabled', err);
      root.classList.remove('motion');
    }

    return () => root.classList.remove('motion');
  });

  return () => mm.revert();
}
