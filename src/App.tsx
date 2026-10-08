import { Header } from './sections/Header.tsx';
import { Hero } from './sections/Hero.tsx';
import { Manifesto } from './sections/Manifesto.tsx';
import { Repertoire } from './sections/Repertoire.tsx';
import { Menu } from './sections/Menu.tsx';
import { Rituals } from './sections/Rituals.tsx';
import { Cellar } from './sections/Cellar.tsx';
import { Reserve } from './sections/Reserve.tsx';
import { Footer } from './sections/Footer.tsx';
import { Concierge } from './components/Concierge.tsx';

export default function App() {
  return (
    <>
      <Header />
      <main id="main">
        <Hero />
        <Manifesto />
        <Repertoire />
        <Menu />
        <Rituals />
        <Cellar />
        <Reserve />
      </main>
      <Footer />
      <Concierge />
    </>
  );
}
