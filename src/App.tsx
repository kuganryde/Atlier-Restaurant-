import { useLayoutEffect } from 'react';
import { initMotion } from './lib/motion.ts';
import { Header } from './sections/Header.tsx';
import { Hero } from './sections/Hero.tsx';
import { Manifesto } from './sections/Manifesto.tsx';
import { Traditions } from './sections/Traditions.tsx';
import { Repertoire } from './sections/Repertoire.tsx';
import { Menu } from './sections/Menu.tsx';
import { Rituals } from './sections/Rituals.tsx';
import { Cellar } from './sections/Cellar.tsx';
import { Reserve } from './sections/Reserve.tsx';
import { Newsletter } from './sections/Newsletter.tsx';
import { Footer } from './sections/Footer.tsx';
import { Concierge } from './components/Concierge.tsx';

export default function App() {
  // Layout effect so hidden start states apply before first paint (no flash of unanimated content).
  useLayoutEffect(() => initMotion(), []);

  return (
    <>
      <div aria-hidden data-progress className="fixed inset-x-0 top-0 z-[60] h-0.5 bg-gradient-to-r from-ochre-lo to-ochre-hi" />
      <Header />
      <main id="main">
        <Hero />
        <Manifesto />
        <Traditions />
        <Repertoire />
        <Menu />
        <Rituals />
        <Cellar />
        <Reserve />
        <Newsletter />
      </main>
      <Footer />
      <Concierge />
    </>
  );
}
