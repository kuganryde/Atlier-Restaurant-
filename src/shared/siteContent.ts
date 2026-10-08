// Website content the concierge AI is grounded in, and the Menu section renders from.
// Draft menu: dishes are indicative and need chef sign-off before launch.
export type Tag = 'V' | 'VG' | 'GF';

export type RasaKey = 'madhura' | 'amla' | 'lavana' | 'katu' | 'tikta' | 'kashaya';

export interface Course {
  n: string;
  name: string;
  region: string;
  note: string;
  tags: Tag[];
  /** Leading spices and flavourings (drives the spice icons on the menu book). */
  spices: string[];
  /** Leading tastes, in the Ayurvedic shad-rasa vocabulary. */
  rasa: RasaKey[];
  /** The cooking method that defines the course. */
  technique: string;
}

export const COURSES: Course[] = [
  { n: 'I', name: 'Kokum & Vetiver Cooler', region: 'Konkan', note: 'Sun-dried kokum, cold-steeped vetiver and sea salt, served over hand-cut ice.', tags: ['VG', 'GF'], spices: ['kokum','vetiver','sea salt'], rasa: ['amla','lavana'], technique: 'Cold infusion' },
  { n: 'II', name: 'Pani Puri, Smoked Tamarind', region: 'Mumbai', note: 'A hollow millet crisp filled to order with smoked tamarind water and pomegranate.', tags: ['VG'], spices: ['tamarind','black salt','cumin','mint'], rasa: ['amla','katu'], technique: 'Smoked water' },
  { n: 'III', name: 'Dahi Kebab, Saffron Curd', region: 'Awadh', note: 'Hung-curd kebab seared on a griddle, saffron curd, pistachio dust.', tags: ['V'], spices: ['saffron','green cardamom','pistachio'], rasa: ['madhura'], technique: 'Tawa sear' },
  { n: 'IV', name: 'Scallop, Coconut Rasam Foam', region: 'Chettinad', note: 'Hand-dived scallop, black-pepper rasam lightened into a warm coconut foam.', tags: ['GF'], spices: ['black pepper','curry leaf','tamarind'], rasa: ['katu','amla'], technique: 'Rasam, whipped warm' },
  { n: 'V', name: 'Beetroot Galouti, Black Garlic', region: 'Lucknow', note: 'The melt-in-the-mouth galouti, reimagined in roasted beetroot and slow-aged garlic.', tags: ['V'], spices: ['black garlic','green cardamom','mace'], rasa: ['madhura','katu'], technique: 'Galouti, reimagined' },
  { n: 'VI', name: 'Fermented Dosa, Wild Mushroom Podi', region: 'Karnataka', note: 'A lacy, slow-fermented rice dosa with foraged mushroom and lentil podi.', tags: ['VG', 'GF'], spices: ['mustard seed','curry leaf','red chilli'], rasa: ['lavana','katu'], technique: 'Slow ferment' },
  { n: 'VII', name: 'Charred Langoustine, Curry-Leaf Emulsion', region: 'Kerala', note: 'Glazed in jaggery and kokum, finished over embers with a green curry-leaf emulsion.', tags: ['GF'], spices: ['curry leaf','kokum','jaggery'], rasa: ['amla','madhura'], technique: 'Ember grill' },
  { n: 'VIII', name: 'Tandoori Duck, Plum Chutney', region: 'Punjab', note: 'Clay-oven duck breast, Kashmiri chilli glaze, spiced plum chutney, fresh methi.', tags: ['GF'], spices: ['kashmiri chilli','fenugreek','plum'], rasa: ['katu','tikta'], technique: 'Tandoor' },
  { n: 'IX', name: 'Ember-Slow Black Dal', region: 'Delhi', note: 'Whole black lentils kept on the coals for a full day, finished with cultured butter.', tags: ['V', 'GF'], spices: ['black lentil','cultured butter','smoke'], rasa: ['kashaya','madhura'], technique: 'Dum on the coals' },
  { n: 'X', name: 'Saffron Kulfi, Cardamom Meringue', region: 'Rajasthan', note: 'Slow-reduced milk kulfi, burnt-honey pistachio, a shard of cardamom meringue.', tags: ['V', 'GF'], spices: ['saffron','green cardamom','pistachio'], rasa: ['madhura'], technique: 'Slow-reduced milk' },
  { n: 'XI', name: 'Petit Fours & Masala Chai', region: 'Kolkata', note: 'Hand-rolled mithai and a chai blended at the table from whole spices.', tags: ['V'], spices: ['green cardamom','cinnamon','clove'], rasa: ['katu','madhura'], technique: 'Blended at the table' },
];


export const TAG_LABEL: Record<Tag, string> = { V: 'Vegetarian', VG: 'Vegan', GF: 'Gluten-free' };

export const EXPERIENCE_INFO: Record<string, string> = {
  '11-Course Signature Tasting': 'The full eleven-course journey across India, cooked at the clay-oven hearth.',
  '11-Course Vegetarian Tasting': 'The same eleven-course journey, composed entirely of vegetarian dishes.',
  'Cellar Reserve Pairing': 'Sommelier-led pairings of low-intervention wines and house-infused spirits with the tasting.',
};

export const SIGNATURES = [
  'Charred Langoustine in Curry-Leaf Emulsion (Kerala, course VII)',
  'Koji-Aged Chilli & Black Garlic (fermentation, aged slowly)',
  'The Clay-Oven Hearth (tandoor and charcoal cooking)',
  'Wine, Sake & Spiced Botanicals (pairings)',
];

export const SOMMELIER = {
  name: 'Jean-Laurent Morel',
  title: 'Head Sommelier',
  selection: "2018 vintage 'La Saignée'",
  notes: 'crushed flint, smoked plum, dried rowanberry',
};


export interface Rasa {
  key: RasaKey;
  name: string;
  deva: string;
  taste: string;
  found: string;
}

/** The six tastes (shad rasa) of Ayurvedic cooking. */
export const RASAS: Rasa[] = [
  { key: 'madhura', name: 'Madhura', deva: 'मधुर', taste: 'Sweet', found: 'Ghee, milk, rice, jaggery, saffron' },
  { key: 'amla', name: 'Amla', deva: 'अम्ल', taste: 'Sour', found: 'Tamarind, kokum, yoghurt, raw mango' },
  { key: 'lavana', name: 'Lavana', deva: 'लवण', taste: 'Salty', found: 'Sea salt, rock salt, black salt' },
  { key: 'katu', name: 'Katu', deva: 'कटु', taste: 'Pungent', found: 'Chilli, black pepper, ginger, mustard' },
  { key: 'tikta', name: 'Tikta', deva: 'तिक्त', taste: 'Bitter', found: 'Fenugreek, bitter gourd, turmeric' },
  { key: 'kashaya', name: 'Kashaya', deva: 'कषाय', taste: 'Astringent', found: 'Lentils, pomegranate, raw banana' },
];

export interface DabbaSpice {
  key: string;
  name: string;
  deva: string;
  roman: string;
  role: string;
}

/** The masala dabba: the round steel spice tin at the centre of nearly every Indian kitchen. */
export const DABBA: DabbaSpice[] = [
  { key: 'turmeric', name: 'Turmeric', deva: 'हल्दी', roman: 'haldi', role: 'Golden colour and an earthy, faintly bitter warmth. Cooked early in the fat so its raw edge softens.' },
  { key: 'cumin', name: 'Cumin', deva: 'जीरा', roman: 'jeera', role: 'Crackled in hot ghee to start a dish, or roasted and ground to finish raita and chaat.' },
  { key: 'mustard seed', name: 'Mustard seed', deva: 'राई', roman: 'rai', role: 'Pops in hot oil for a nutty bite. The backbone of southern and eastern tempering.' },
  { key: 'coriander seed', name: 'Coriander seed', deva: 'धनिया', roman: 'dhania', role: 'Ground, it thickens and mellows gravies with a sweet, citrus note.' },
  { key: 'red chilli', name: 'Red chilli', deva: 'लाल मिर्च', roman: 'lal mirch', role: 'Heat and colour. Kashmiri chilli gives vivid red with gentle fire.' },
  { key: 'garam masala', name: 'Garam masala', deva: 'गरम मसाला', roman: 'garam masala', role: 'A warming blend of whole spices ground fresh and added at the end for aroma. Every family has its own.' },
  { key: 'asafoetida', name: 'Asafoetida', deva: 'हींग', roman: 'heeng', role: 'A resin used by the pinch in hot oil, melting into a savoury, onion-and-garlic depth.' },
];

export interface Technique {
  name: string;
  deva: string;
  line: string;
}

export const TECHNIQUES: Technique[] = [
  { name: 'Tadka', deva: 'तड़का', line: 'Whole spices bloomed in sizzling ghee, then poured over a dish to wake it up.' },
  { name: 'Dum', deva: 'दम', line: 'Slow cooking in a sealed pot, in its own steam, the way the Awadhi kitchens perfected.' },
  { name: 'Tandoor', deva: 'तंदूर', line: 'A clay oven fed with charcoal: fierce dry heat, real smoke, a blistered char.' },
  { name: 'Sil-batta', deva: 'सिल बट्टा', line: 'Spices crushed on stone, so the oils release without heat and the flavour stays bright.' },
  { name: 'Bhuna', deva: 'भूना', line: 'Patient frying of the masala until it darkens and the oil separates: depth you cannot rush.' },
  { name: 'Ghee', deva: 'घी', line: 'Butter simmered until the milk solids turn nutty and golden, the fat behind a thousand dishes.' },
];
