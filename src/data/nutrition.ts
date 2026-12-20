// Nutrition education. Awareness only: no targets, no "good" or "bad" foods, no diets, no weight-loss advice.
// Written for teenagers and adults alike. scripts/test-nutrition.ts checks this text for dieting language.
export type Topic = { id: string; title: string; icon: string; summary: string; sections: { heading: string; body: string }[]; foundIn: string[] };

export const TOPICS: Topic[] = [
  {
    id: 'protein', title: 'Protein', icon: 'barbell-outline',
    summary: 'Protein helps your body build and repair tissue, including muscle after training.',
    sections: [
      { heading: 'What it does', body: 'Protein is made of building blocks called amino acids. Your body uses them to repair muscle, make enzymes and hormones, and keep skin, hair and nails healthy.' },
      { heading: 'Spreading it out', body: 'Many people find it easy to include some protein in each meal rather than having it all at once. There is no need to count it: a varied way of eating usually covers it.' },
      { heading: 'Supplements', body: 'Protein shakes are optional. Everyday foods can cover what most people need. If you are under 18, talk to a parent, carer or doctor before using any supplement.' },
    ],
    foundIn: ['Eggs', 'Milk, yoghurt and cheese', 'Beans, lentils and chickpeas', 'Fish', 'Chicken and other meats', 'Tofu and tempeh', 'Nuts and seeds'],
  },
  {
    id: 'carbs', title: 'Carbohydrates', icon: 'flash-outline',
    summary: 'Carbohydrates are your body\'s main source of energy, for training and for your brain.',
    sections: [
      { heading: 'What they do', body: 'Your body turns carbohydrates into glucose, which your muscles and brain use for energy. Muscles also store some as glycogen, which helps you train.' },
      { heading: 'Different kinds', body: 'Starchy foods like oats, rice, potatoes and bread release energy more gradually, especially wholegrain versions. Fruit, milk and sweets contain sugars, which are used more quickly. All of these can fit into a varied way of eating.' },
      { heading: 'Around training', body: 'Some people like a snack with carbohydrate an hour or two before exercise, and a meal afterwards. Do what feels comfortable for you.' },
    ],
    foundIn: ['Oats and cereals', 'Rice and pasta', 'Bread and wraps', 'Potatoes', 'Fruit', 'Beans and lentils', 'Milk and yoghurt'],
  },
  {
    id: 'fats', title: 'Fats', icon: 'water-outline',
    summary: 'Fats help your body absorb some vitamins, make hormones and store energy.',
    sections: [
      { heading: 'What they do', body: 'Fats carry vitamins A, D, E and K, help build cell walls and are a concentrated source of energy. Your body needs some fat to work well.' },
      { heading: 'Types of fat', body: 'Unsaturated fats are found in foods such as olive oil, nuts, seeds, avocado and oily fish. Saturated fats are found in foods such as butter, cheese and fatty meat. Food labels often list both.' },
      { heading: 'Reading a label', body: 'Labels show fat and "of which saturates" per 100 g. Looking at per 100 g makes it easier to compare similar products.' },
    ],
    foundIn: ['Olive and rapeseed oil', 'Nuts and nut butters', 'Seeds', 'Avocado', 'Oily fish like salmon and sardines', 'Dairy foods', 'Eggs'],
  },
  {
    id: 'fibre', title: 'Fibre', icon: 'leaf-outline',
    summary: 'Fibre helps keep your digestion regular and helps you feel comfortably full.',
    sections: [
      { heading: 'What it does', body: 'Fibre is the part of plant foods your body does not fully digest. It supports regular digestion and feeds the helpful bacteria in your gut.' },
      { heading: 'Where it comes from', body: 'Wholegrains, fruit, vegetables, beans and lentils all contain fibre. Variety helps, because different plant foods contain different types.' },
      { heading: 'A tip', body: 'If you add more fibre, do it gradually and drink water with it, which most people find more comfortable.' },
    ],
    foundIn: ['Oats', 'Wholemeal bread and pasta', 'Beans, lentils and chickpeas', 'Fruit, especially with the skin', 'Vegetables', 'Nuts and seeds', 'Potatoes with skins'],
  },
  {
    id: 'hydration', title: 'Hydration', icon: 'water',
    summary: 'Water helps control your temperature, move nutrients around and keep you feeling alert.',
    sections: [
      { heading: 'Why it matters for training', body: 'You lose water through sweat, more on hot days and in longer sessions. Even mild dehydration can make exercise feel harder and leave you tired or with a headache.' },
      { heading: 'How much', body: 'Needs differ from person to person and day to day. A simple guide is to drink regularly through the day and when you are thirsty, and to have some water before, during and after exercise.' },
      { heading: 'Other drinks', body: 'Milk, tea and other drinks count too, and so does the water in foods like fruit, soup and yoghurt. Energy drinks are not recommended for under-18s.' },
    ],
    foundIn: ['Water', 'Milk', 'Fruit like watermelon and oranges', 'Soups', 'Yoghurt', 'Cucumber and tomatoes'],
  },
];

export const NUTRITION_NOTE = 'This is general information, not medical or dietary advice. Everyone\'s needs are different. If you have a health condition, allergies, or if food or eating is worrying you, talk to a doctor or someone you trust.';
export const NO_PHOTO_RECOGNITION = 'Plate photos are described by the AI coach through your own FITSMEN server and AI key. The photo is not stored. The description can be wrong, and it never tells you whether to eat something.';
