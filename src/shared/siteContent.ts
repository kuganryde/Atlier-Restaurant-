// Website content the concierge AI is grounded in, and the Menu section renders from.
// Draft menu: dishes are indicative and need chef sign-off before launch.
export type Tag = 'V' | 'VG' | 'GF';

export interface Course {
  n: string;
  name: string;
  region: string;
  note: string;
  tags: Tag[];
}

export const COURSES: Course[] = [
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
