// Draft menu: dishes are indicative and need chef sign-off before launch.
type Tag = 'V' | 'VG' | 'GF';

interface Course {
  n: string;
  name: string;
  region: string;
  note: string;
  tags: Tag[];
}

const COURSES: Course[] = [
  { n: 'I', name: 'Kokum & Vetiver Cooler', region: 'Konkan', note: 'Sun-dried kokum, cold-steeped vetiver and sea salt, served over hand-cut ice.', tags: ['VG', 'GF'] },
  { n: 'II', name: 'Pani Puri, Smoked Tamarind', region: 'Mumbai', note: 'A hollow millet crisp filled to order with smoked tamarind water and pomegranate.', tags: ['VG'] },
  { n: 'III', name: 'Dahi Kebab, Saffron Curd', region: 'Awadh', note: 'Hung-curd kebab seared on a griddle, saffron curd, pistachio dust.', tags: ['V'] },
  { n: 'IV', name: 'Scallop, Coconut Rasam Foam', region: 'Chettinad', note: 'Hand-dived scallop, black-pepper rasam lightened into a warm coconut foam.', tags: ['GF'] },
  { n: 'V', name: 'Beetroot Galouti, Black Garlic', region: 'Lucknow', note: 'The melt-in-the-mouth galouti, reimagined in roasted beetroot and slow-aged garlic.', tags: ['V'] },
  { n: 'VI', name: 'Fermented Dosa, Wild Mushroom Podi', region: 'Karnataka', note: 'A lacy, slow-fermented rice dosa with foraged mushroom and lentil podi.', tags: ['VG', 'GF'] },
  { n: 'VII', name: 'Charred Langoustine, Curry-Leaf Emulsion', region: 'Kerala', note: 'Glazed in jaggery and kokum, finished over embers with a green curry-leaf emulsion.', tags: ['GF'] },
  { n: 'VIII', name: 'Tandoori Duck, Plum Chutney', region: 'Punjab', note: 'Clay-oven duck breast, Kashmiri chilli glaze, spiced plum chutney, fresh methi.', tags: ['GF'] },
  { n: 'IX', name: 'Ember-Slow Black Dal', region: 'Delhi', note: 'Whole black lentils kept on the coals for a full day, finished with cultured butter.', tags: ['V', 'GF'] },
  { n: 'X', name: 'Saffron Kulfi, Cardamom Meringue', region: 'Rajasthan', note: 'Slow-reduced milk kulfi, burnt-honey pistachio, a shard of cardamom meringue.', tags: ['V', 'GF'] },
  { n: 'XI', name: 'Petit Fours & Masala Chai', region: 'Kolkata', note: 'Hand-rolled mithai and a chai blended at the table from whole spices.', tags: ['V'] },
];

const TAG_LABEL: Record<Tag, string> = { V: 'Vegetarian', VG: 'Vegan', GF: 'Gluten-free' };

export function Menu() {
  return (
    <section id="menu" aria-labelledby="menu-h" className="border-b border-line bg-[#13110f] py-24">
      <div className="mx-auto max-w-[1296px] px-4 sm:px-10">
        <div data-reveal className="max-w-3xl">
          <p className="mb-3.5 text-xs uppercase tracking-[.2em] text-ochre-hi">The Eleven Courses</p>
          <h2 id="menu-h" className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-light leading-[1.05] text-ivory">
            A journey across India, on one counter
          </h2>
          <p className="mt-4 text-[17px] font-light leading-relaxed text-muted">
            From the Konkan coast to the Awadhi courts and the clay ovens of Punjab, each course is cooked to order by
            hand: stone-ground masalas, slow ferments, live fire.
          </p>
        </div>

        <ol className="mt-14 grid gap-x-16 border-t border-line-gold md:grid-cols-2">
          {COURSES.map((c) => (
            <li key={c.n} data-reveal className="flex gap-5 border-b border-line py-6">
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

        <p data-reveal className="mt-8 max-w-2xl text-sm leading-relaxed text-muted">
          The menu follows the season and changes without notice. Vegetarian, vegan and allergen-aware menus are available:
          please tell us when you book.
        </p>
      </div>
    </section>
  );
}
