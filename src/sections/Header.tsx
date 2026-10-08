import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';

const LINKS = [
  { href: '#menu', label: 'Menu' },
  { href: '#repertoire', label: 'Experience' },
  { href: '#philosophy', label: 'Philosophy' },
  { href: '#traditions', label: 'Traditions' },
  { href: '#reserve', label: 'Reservations' },
];

export function Header() {
  const [open, setOpen] = useState(false);

  // Close the mobile menu with Escape so keyboard users are never trapped.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur-md">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ochre focus:px-4 focus:py-2 focus:text-[#17110a]"
      >
        Skip to content
      </a>
      <div className="mx-auto flex max-w-[1296px] items-center justify-between gap-6 px-4 py-4 sm:px-10">
        <a href="#top" className="font-serif text-2xl font-light uppercase tracking-[.06em]">
          Atelier <span className="text-ochre">Ochre</span>
        </a>
        <nav aria-label="Primary" className="hidden gap-10 text-xs uppercase tracking-[.16em] text-muted md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="transition-colors hover:text-ivory">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <a
            href="#reserve"
            className="inline-flex min-h-11 items-center border border-ochre-lo px-5 text-xs uppercase tracking-[.16em] text-ochre-hi transition-colors hover:bg-ochre hover:text-[#17110a]"
          >
            Book
          </a>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center text-muted md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line bg-ink md:hidden">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className="block px-4 py-4 text-sm uppercase tracking-[.16em] text-muted hover:text-ivory"
            >
              {l.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
