import type { ReactNode, SVGProps } from 'react';

// Original SVG motifs drawn for Atelier Ochre, inspired by Indian craft traditions: the lotus
// (padma) mandala, jali lattice screens, the paisley (boteh) and kolam/rangoli floor patterns.
// All are decorative (aria-hidden), take colour from currentColor, and cost no network requests.

type P = SVGProps<SVGSVGElement>;
const base = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false } as const;

/** Lotus mandala: concentric rings of petals around a seeded centre. */
export function Lotus({ strokeWidth = 0.7, ...p }: P) {
  const petal = (len: number, w: number) => `M0 0 C ${-w} ${-len * 0.35}, ${-w} ${-len * 0.75}, 0 ${-len} C ${w} ${-len * 0.75}, ${w} ${-len * 0.35}, 0 0Z`;
  return (
    <svg viewBox="-50 -50 100 100" {...base} strokeWidth={strokeWidth} {...p}>
      <circle r="48" strokeDasharray="0.6 2.2" />
      <circle r="44" />
      {Array.from({ length: 16 }, (_, i) => <path key={`o${i}`} d={petal(40, 6)} transform={`rotate(${i * 22.5})`} />)}
      {Array.from({ length: 8 }, (_, i) => <path key={`m${i}`} d={petal(27, 7.5)} transform={`rotate(${i * 45 + 22.5})`} />)}
      {Array.from({ length: 8 }, (_, i) => <path key={`i${i}`} d={petal(15, 5)} transform={`rotate(${i * 45})`} />)}
      <circle r="4.2" />
      <circle r="1.4" fill="currentColor" />
    </svg>
  );
}

/** Paisley (boteh): the teardrop of Kashmiri shawls and Banarasi silk. */
export function Paisley({ strokeWidth = 1.1, ...p }: P) {
  return (
    <svg viewBox="0 0 48 48" {...base} strokeWidth={strokeWidth} {...p}>
      <path d="M10 43 C-1 35 1 14 17 6 C31 -1 44 8 41 22 C39 31 32 35 27 31 C23 27 26 20 32 20 C30 14 22 15 20 23 C17 33 22 41 10 43Z" />
      <path d="M14 38 C8 32 9 20 18 14" />
      <circle cx="31" cy="12" r="1.2" fill="currentColor" />
      <circle cx="37" cy="17" r="1" fill="currentColor" />
      <circle cx="24" cy="9" r="1" fill="currentColor" />
    </svg>
  );
}

/** Divider: a kolam-style diamond with seed dots between two fine rules. */
export function OrnamentRule({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`flex items-center justify-center gap-3 text-ochre-lo ${className}`}>
      <span className="h-px w-14 flex-1 bg-gradient-to-r from-transparent to-[#6b5638]" />
      <svg viewBox="0 0 60 16" width="60" height="16" {...base} strokeWidth="1">
        <path d="M30 1 L37 8 L30 15 L23 8Z" />
        <path d="M30 4.5 L33.5 8 L30 11.5 L26.5 8Z" fill="currentColor" />
        <circle cx="14" cy="8" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="46" cy="8" r="1.4" fill="currentColor" stroke="none" />
        <path d="M5 8 H11 M49 8 H55" />
      </svg>
      <span className="h-px w-14 flex-1 bg-gradient-to-l from-transparent to-[#6b5638]" />
    </div>
  );
}

/** Jali: a lattice screen of eight-pointed stars, like the carved stone windows of Rajasthan and Mughal India. */
export function Jali({ id, className = '', fade = true }: { id: string; className?: string; fade?: boolean }) {
  return (
    <svg aria-hidden focusable="false" className={`pointer-events-none absolute inset-0 size-full text-ochre ${className}`} style={fade ? { maskImage: 'radial-gradient(75% 70% at 50% 50%, #000 20%, transparent 85%)', WebkitMaskImage: 'radial-gradient(75% 70% at 50% 50%, #000 20%, transparent 85%)' } : undefined}>
      <defs>
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="0.7">
            <path d="M28 4 L33 17 L46 12 L39 24 L52 28 L39 32 L46 44 L33 39 L28 52 L23 39 L10 44 L17 32 L4 28 L17 24 L10 12 L23 17Z" />
            <circle cx="28" cy="28" r="5" />
            <path d="M0 0 L8 0 M0 0 L0 8 M56 0 L48 0 M56 0 L56 8 M0 56 L8 56 M0 56 L0 48 M56 56 L48 56 M56 56 L56 48" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Torana-style border band: a repeating row of lotus buds, for the top of a section or page. */
export function ToranaBand({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`h-5 w-full text-ochre-lo ${className}`} style={{ backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(TORANA)}")`, backgroundRepeat: 'repeat-x', backgroundSize: '44px 20px', backgroundPosition: 'center' }} />
  );
}
const TORANA = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 20'><g fill='none' stroke='#b87f3e' stroke-width='1' stroke-linecap='round'><path d='M22 2 C28 7 28 13 22 18 C16 13 16 7 22 2Z'/><path d='M22 6 C25 9 25 12 22 15 C19 12 19 9 22 6Z' fill='#b87f3e' fill-opacity='.45'/><path d='M0 10 H8 M36 10 H44'/><circle cx='4' cy='10' r='1.1' fill='#b87f3e' stroke='none'/><circle cx='40' cy='10' r='1.1' fill='#b87f3e' stroke='none'/></g></svg>`;

// ---------------------------------------------------------------- spice icons (24 x 24)

const ICONS: Record<string, ReactNode> = {
  'star anise': (
    <>
      <path d="M12 2.5 L14.2 8.2 L20 6 L16.8 11.2 L21.5 15 L15.6 14.8 L15.6 21 L12 16.4 L8.4 21 L8.4 14.8 L2.5 15 L7.2 11.2 L4 6 L9.8 8.2Z" />
      <circle cx="12" cy="12" r="2" />
    </>
  ),
  cardamom: (
    <>
      <path d="M12 2.5 C19 7 19 17 12 21.5 C5 17 5 7 12 2.5Z" />
      <path d="M12 2.5 V21.5 M8.6 6.5 C9.3 11 9.3 14 8.8 17.5 M15.4 6.5 C14.7 11 14.7 14 15.2 17.5" />
    </>
  ),
  'green cardamom': null,
  clove: (
    <>
      <circle cx="12" cy="5.6" r="2.6" />
      <path d="M7.8 4.2 L5.2 3.2 M16.2 4.2 L18.8 3.2 M7.8 7.2 L5.2 8.4 M16.2 7.2 L18.8 8.4" />
      <path d="M10.6 8.3 L11.3 21 H12.7 L13.4 8.3" />
    </>
  ),
  cinnamon: (
    <>
      <path d="M4.5 18.5 L16.5 6.5" />
      <path d="M7 21 L19 9" />
      <ellipse cx="17.8" cy="7.7" rx="2.2" ry="3.4" transform="rotate(45 17.8 7.7)" />
      <path d="M17.2 7.3 C17.9 6.6 18.8 7 18.5 7.9" />
      <path d="M4.5 18.5 C3.6 19.4 3.6 20.4 4.6 21.3 C5.5 22 6.3 21.9 7 21" />
    </>
  ),
  saffron: (
    <>
      <path d="M12 21.5 C12 15 8 10.5 5.5 5" />
      <path d="M12 21.5 C12.3 14 12 9 12 3" />
      <path d="M12 21.5 C12 15 16 10.5 18.5 5" />
      <path d="M3.8 5.6 L7.2 3.6 M10.5 3.6 L13.5 3.6 M16.8 3.6 L20.2 5.6" />
    </>
  ),
  'curry leaf': (
    <>
      <path d="M12 22 V3" />
      <path d="M12 7 C9.5 6 7.5 4.8 6.5 3.6 M12 7 C14.5 6 16.5 4.8 17.5 3.6" />
      <path d="M12 11 C9 10.5 6.5 9 5 7 M12 11 C15 10.5 17.5 9 19 7" />
      <path d="M12 15 C9 14.5 6.5 13 5 11 M12 15 C15 14.5 17.5 13 19 11" />
      <path d="M12 19 C9.5 18.5 8 17.4 7 16 M12 19 C14.5 18.5 16 17.4 17 16" />
    </>
  ),
  'black pepper': (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <path d="M8 9 C9.5 7.8 11 7.6 12.4 8 M15.6 13 C15 14.6 13.8 15.6 12.2 16 M7.8 13.6 C8 14.6 8.6 15.2 9.4 15.6" />
      <circle cx="14.4" cy="9.6" r=".6" fill="currentColor" />
    </>
  ),
  'red chilli': (
    <>
      <path d="M5.5 9 C10.5 3.8 19.5 7 19 15.5 C18.8 19.2 15.2 19.4 14 15.8 C12.6 12 9.4 11 5.5 9Z" />
      <path d="M5.5 9 C4.2 8 3.6 6.6 4.2 5 M5.5 9 C4 9.6 2.8 9.4 2 8.4" />
    </>
  ),
  'kashmiri chilli': null,
  'mustard seed': (
    <>
      <circle cx="8.5" cy="9" r="3.4" />
      <circle cx="16" cy="10.5" r="3" />
      <circle cx="11.5" cy="16.6" r="3.2" />
    </>
  ),
  turmeric: (
    <>
      <path d="M4 17 C3 13.5 6 10 10 9.5 L15.5 4 C17 2.6 19.4 4.6 18 6.2 L14 11.5 C16 13.5 15 17 11.5 18.6 C8.5 20 5 19.6 4 17Z" />
      <path d="M7 13 C8.6 13.4 9.6 14.4 9.8 15.8 M11 11 C12.2 11.6 12.8 12.4 13 13.4" />
    </>
  ),
  'coriander seed': (
    <>
      <circle cx="12" cy="12" r="7.4" />
      <path d="M12 4.6 C9.6 8.4 9.6 15.6 12 19.4 M12 4.6 C14.4 8.4 14.4 15.6 12 19.4 M4.6 12 H19.4" />
    </>
  ),
  cumin: (
    <>
      <path d="M5 16.5 C8 6 13 4.4 17.5 5.4 M7.5 18.6 C10.5 9.6 15 8 19.5 8.8" />
      <path d="M9 13 L7.2 12.4 M12 9.6 L10.4 8.6 M14.6 12.8 L13 11.8 M16.6 9.6 L15.2 8.4" />
    </>
  ),
  'garam masala': (
    <>
      <path d="M12 3 L14 8.6 L20 8.6 L15.2 12.2 L17 18 L12 14.6 L7 18 L8.8 12.2 L4 8.6 L10 8.6Z" />
      <circle cx="12" cy="11.4" r="1.4" />
    </>
  ),
  asafoetida: (
    <>
      <path d="M5 14.5 L7.5 7.5 L13.5 5 L19 9 L18 16.5 L11.5 19.5Z" />
      <path d="M7.5 7.5 L11.5 19.5 M13.5 5 L11.5 12 L18 16.5 M5 14.5 L11.5 12" />
    </>
  ),
  kokum: (
    <>
      <circle cx="12" cy="13.4" r="7.2" />
      <path d="M9 6.8 L12 8.6 L15 6.8 M12 8.6 V4 M10 4.8 C10.8 3.6 13.2 3.6 14 4.8" />
    </>
  ),
  tamarind: (
    <>
      <path d="M3.5 15.5 C6 11 9 13.5 11.4 10 C13.5 7 16.5 9.6 20 6.2 C20.8 9.6 18.6 11.8 16 12.8 C13 14 12.8 17 10 18 C7.4 19 5 18.6 3.5 15.5Z" />
      <path d="M8 14.4 L8.6 16.6 M12.4 11.2 L13 13.2 M16.4 8.8 L16.8 10.4" />
    </>
  ),
  jaggery: (
    <>
      <path d="M4.5 9 L12 4.5 L19.5 9 V16.5 L12 21 L4.5 16.5Z" />
      <path d="M4.5 9 L12 13.5 L19.5 9 M12 13.5 V21" />
    </>
  ),
  pistachio: (
    <>
      <path d="M12 3.5 C17.5 4.5 19.5 12 16 18.5 C14.6 21 9.4 21 8 18.5 C4.5 12 6.5 4.5 12 3.5Z" />
      <path d="M12 3.5 V9 M10 21 L10.6 18 M14 21 L13.4 18" />
    </>
  ),
  mint: (
    <>
      <path d="M12 21 V12" />
      <path d="M12 13 C6 13.5 4 9 5 5.4 C9 5.4 12 8 12 13Z M12 13 C18 13.5 20 9 19 5.4 C15 5.4 12 8 12 13Z" />
    </>
  ),
  fenugreek: (
    <>
      <path d="M12 21 V13" />
      <circle cx="12" cy="8.6" r="2.6" />
      <circle cx="7.6" cy="11.4" r="2.4" />
      <circle cx="16.4" cy="11.4" r="2.4" />
    </>
  ),
  plum: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 6.5 C12 9 12 17 12 20.4 M12 6.5 C13 5 14.8 4.2 16.6 4.4" />
    </>
  ),
  beetroot: (
    <>
      <path d="M12 21.5 C6 21 4 16.4 6.6 12.4 C8.6 9.6 15.4 9.6 17.4 12.4 C20 16.4 18 21 12 21.5Z" />
      <path d="M12 9.8 C10.6 7 11 4.8 12.4 3 M12 9.8 C14 7.4 15.6 6.6 17 6.6" />
    </>
  ),
  'black garlic': (
    <>
      <path d="M12 3 C13.6 6 17.8 8 17.8 13.4 C17.8 18 15 21 12 21 C9 21 6.2 18 6.2 13.4 C6.2 8 10.4 6 12 3Z" />
      <path d="M12 3 V21 M9.2 9 C8.4 12.6 8.6 16.4 10 19.6 M14.8 9 C15.6 12.6 15.4 16.4 14 19.6" />
    </>
  ),
  mace: (
    <>
      <path d="M12 3 C18 6 20 13 15 20 C13.6 21 10.4 21 9 20 C4 13 6 6 12 3Z" />
      <path d="M12 6 C14.5 9 14.5 14 12 18 M12 6 C9.5 9 9.5 14 12 18" />
    </>
  ),
  vetiver: (
    <>
      <path d="M12 21 C11.6 14 9 8.6 5.4 4 M12 21 C12 14 12 8 12 3 M12 21 C12.4 14 15 8.6 18.6 4" />
      <path d="M8 21 H16" />
    </>
  ),
  'sea salt': (
    <>
      <path d="M4 12 L8 8 L12 11 L16 7 L20 12 L16 17 L12 14 L8 17Z" />
    </>
  ),
  'black salt': null,
  'black lentil': (
    <>
      <ellipse cx="9" cy="10" rx="4.2" ry="3.2" transform="rotate(-25 9 10)" />
      <ellipse cx="15.6" cy="14.6" rx="4.2" ry="3.2" transform="rotate(-25 15.6 14.6)" />
    </>
  ),
  'cultured butter': (
    <>
      <path d="M3.6 10 L8 6 H20.4 L16 10Z M3.6 10 V17 H16 V10 M16 17 L20.4 13 V6" />
    </>
  ),
  smoke: (
    <>
      <path d="M8 21 C4.6 18 9.4 16 8.4 12.6 C7.6 10 10.6 9 10 6 M15 21 C11.6 17.6 16.6 15.6 15.4 12 C14.4 9.4 17.4 8 16.8 4.4" />
    </>
  ),
  ginger: (
    <>
      <path d="M4 15 C3 12.6 5 11 7 11.6 L8.6 7 C9.4 5 12 5.6 11.8 7.6 L11.4 11 L15.6 9.4 C17.6 8.8 18.6 11 17 12 L14.6 13.6 C17 14 19.4 14.6 20 16.6 C20.4 18.6 18.6 19.6 16.6 19.2 L8 19.6 C5.6 19.8 4.6 17 4 15Z" />
    </>
  ),
  'green chilli': null,
  coconut: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4 C9 8 9 16 12 20 M12 4 C15 8 15 16 12 20 M4.6 9.4 C9 11 15 11 19.4 9.4" />
    </>
  ),
};
// Aliases for spices that share a drawing.
ICONS['green cardamom'] = ICONS.cardamom;
ICONS['kashmiri chilli'] = ICONS['red chilli'];
ICONS['black salt'] = ICONS['sea salt'];
ICONS['green chilli'] = ICONS['red chilli'];

export const hasSpiceIcon = (name: string) => !!ICONS[name.toLowerCase()];

/** A spice drawn as a single-colour line icon; unknown names fall back to a small diamond. */
export function SpiceIcon({ name, size = 24, strokeWidth = 1.3, ...p }: P & { name: string; size?: number }) {
  const g = ICONS[name.toLowerCase()];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} {...base} strokeWidth={strokeWidth} {...p}>
      {g ?? <path d="M12 4 L19 12 L12 20 L5 12Z" />}
    </svg>
  );
}
