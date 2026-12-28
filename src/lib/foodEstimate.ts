// "Add what you ate": type a food, how many and in what (piece, bowl, plate…), get a calorie and protein estimate.
// Common foods are worked out on the phone from typical values per 100 g and typical portion weights (no network).
// Anything else is estimated by the coach server (AI). Every number is an estimate and the screen says so.
// Halal only: no pork or alcohol in the list.

export type Unit = 'piece' | 'slice' | 'bowl' | 'plate' | 'serving' | 'cup' | 'glass' | 'tbsp' | 'handful' | 'g';
export const UNITS: Unit[] = ['piece', 'slice', 'bowl', 'plate', 'serving', 'cup', 'glass', 'tbsp', 'handful', 'g'];
const PLURAL: Record<Unit, string> = { piece: 'pieces', slice: 'slices', bowl: 'bowls', plate: 'plates', serving: 'servings', cup: 'cups', glass: 'glasses', tbsp: 'tbsp', handful: 'handfuls', g: 'g' };
/** Typical weights when a food has no weight of its own for that unit. A "piece" has no general weight. */
const GENERIC: Partial<Record<Unit, number>> = { bowl: 250, plate: 350, serving: 150, cup: 240, glass: 250, tbsp: 15, handful: 30, slice: 30, g: 1 };

export type CommonFood = { name: string; alias?: string[]; kcal: number; protein: number; unit: Unit; grams?: Partial<Record<Unit, number>> };
// kcal and protein per 100 g; unit = the usual way people say how much; grams = typical weight of one of that unit.
export const COMMON_FOODS: CommonFood[] = [
  // Fruit
  { name: 'Banana', kcal: 89, protein: 1.1, unit: 'piece', grams: { piece: 118 } },
  { name: 'Apple', kcal: 52, protein: 0.3, unit: 'piece', grams: { piece: 180 } },
  { name: 'Orange', kcal: 47, protein: 0.9, unit: 'piece', grams: { piece: 130 } },
  { name: 'Mango', kcal: 60, protein: 0.8, unit: 'piece', grams: { piece: 200 } },
  { name: 'Pear', kcal: 57, protein: 0.4, unit: 'piece', grams: { piece: 180 } },
  { name: 'Grapes', kcal: 69, protein: 0.7, unit: 'handful', grams: { handful: 80 } },
  { name: 'Strawberries', kcal: 32, protein: 0.7, unit: 'handful', grams: { handful: 80 } },
  { name: 'Watermelon', kcal: 30, protein: 0.6, unit: 'slice', grams: { slice: 280 } },
  { name: 'Dates', kcal: 282, protein: 2.5, unit: 'piece', grams: { piece: 8 } },
  { name: 'Avocado', kcal: 160, protein: 2, unit: 'piece', grams: { piece: 150 } },
  // Breakfast
  { name: 'Egg', alias: ['boiled egg', 'eggs'], kcal: 155, protein: 13, unit: 'piece', grams: { piece: 50 } },
  { name: 'Fried egg', kcal: 196, protein: 14, unit: 'piece', grams: { piece: 46 } },
  { name: 'Scrambled eggs', kcal: 148, protein: 10, unit: 'serving', grams: { serving: 120 } },
  { name: 'Omelette', kcal: 154, protein: 11, unit: 'piece', grams: { piece: 120 } },
  { name: 'Bread', alias: ['white bread', 'toast'], kcal: 265, protein: 9, unit: 'slice', grams: { slice: 30 } },
  { name: 'Brown bread', alias: ['wholemeal bread', 'whole wheat bread'], kcal: 247, protein: 13, unit: 'slice', grams: { slice: 33 } },
  { name: 'French toast', kcal: 229, protein: 8, unit: 'slice', grams: { slice: 65 } },
  { name: 'Pancake', kcal: 227, protein: 6.4, unit: 'piece', grams: { piece: 77 } },
  { name: 'Waffle', kcal: 291, protein: 7.9, unit: 'piece', grams: { piece: 75 } },
  { name: 'Porridge', alias: ['oats', 'oatmeal'], kcal: 71, protein: 2.5, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Cereal', alias: ['cornflakes'], kcal: 380, protein: 7, unit: 'bowl', grams: { bowl: 40 } },
  { name: 'Granola', kcal: 471, protein: 10, unit: 'bowl', grams: { bowl: 60 } },
  { name: 'Croissant', kcal: 406, protein: 8, unit: 'piece', grams: { piece: 57 } },
  { name: 'Bagel', kcal: 257, protein: 10, unit: 'piece', grams: { piece: 100 } },
  // Dairy and spreads
  { name: 'Milk', kcal: 61, protein: 3.2, unit: 'glass' },
  { name: 'Yogurt', alias: ['yoghurt', 'curd', 'dahi'], kcal: 61, protein: 3.5, unit: 'bowl', grams: { bowl: 200 } },
  { name: 'Greek yogurt', kcal: 97, protein: 9, unit: 'bowl', grams: { bowl: 170 } },
  { name: 'Cheese', kcal: 402, protein: 25, unit: 'slice', grams: { slice: 20 } },
  { name: 'Butter', kcal: 717, protein: 0.9, unit: 'tbsp', grams: { tbsp: 14 } },
  { name: 'Peanut butter', kcal: 588, protein: 25, unit: 'tbsp', grams: { tbsp: 16 } },
  { name: 'Honey', kcal: 304, protein: 0.3, unit: 'tbsp', grams: { tbsp: 21 } },
  { name: 'Hummus', kcal: 166, protein: 8, unit: 'tbsp', grams: { tbsp: 15 } },
  // Rice, pasta, bread
  { name: 'Rice', alias: ['white rice', 'boiled rice', 'chawal'], kcal: 130, protein: 2.7, unit: 'bowl', grams: { bowl: 200, plate: 300, cup: 158 } },
  { name: 'Fried rice', kcal: 163, protein: 4, unit: 'plate', grams: { plate: 300, bowl: 220 } },
  { name: 'Biryani', kcal: 170, protein: 7, unit: 'plate', grams: { plate: 350, bowl: 250 } },
  { name: 'Pasta', alias: ['spaghetti', 'penne', 'macaroni'], kcal: 158, protein: 5.8, unit: 'bowl', grams: { bowl: 220, plate: 300 } },
  { name: 'Spaghetti bolognese', kcal: 132, protein: 7, unit: 'plate', grams: { plate: 350 } },
  { name: 'Mac and cheese', kcal: 164, protein: 7, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Lasagne', alias: ['lasagna'], kcal: 135, protein: 8.5, unit: 'piece', grams: { piece: 250 } },
  { name: 'Noodles', kcal: 138, protein: 4.5, unit: 'bowl', grams: { bowl: 220 } },
  { name: 'Instant noodles', alias: ['maggi', 'ramen'], kcal: 450, protein: 9, unit: 'piece', grams: { piece: 85 } },
  { name: 'Roti', alias: ['chapati', 'chapatti', 'phulka'], kcal: 297, protein: 9.8, unit: 'piece', grams: { piece: 40 } },
  { name: 'Naan', kcal: 290, protein: 9, unit: 'piece', grams: { piece: 90 } },
  { name: 'Paratha', kcal: 326, protein: 6.5, unit: 'piece', grams: { piece: 80 } },
  { name: 'Potato', alias: ['boiled potato', 'aloo'], kcal: 87, protein: 1.9, unit: 'piece', grams: { piece: 170 } },
  { name: 'Chips', alias: ['fries', 'french fries'], kcal: 312, protein: 3.4, unit: 'serving', grams: { serving: 117 } },
  // Meat, fish, eggs, beans
  { name: 'Chicken breast', alias: ['grilled chicken', 'chicken'], kcal: 165, protein: 31, unit: 'piece', grams: { piece: 170 } },
  { name: 'Chicken curry', kcal: 150, protein: 13, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Butter chicken', kcal: 150, protein: 12, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Fried chicken', kcal: 246, protein: 19, unit: 'piece', grams: { piece: 120 } },
  { name: 'Chicken nuggets', alias: ['nuggets'], kcal: 296, protein: 15, unit: 'piece', grams: { piece: 18 } },
  { name: 'Burger', alias: ['beef burger', 'hamburger'], kcal: 245, protein: 12, unit: 'piece', grams: { piece: 220 } },
  { name: 'Cheeseburger', kcal: 263, protein: 15, unit: 'piece', grams: { piece: 210 } },
  { name: 'Pizza', kcal: 266, protein: 11, unit: 'slice', grams: { slice: 107 } },
  { name: 'Shawarma', alias: ['chicken wrap', 'doner', 'kebab wrap'], kcal: 210, protein: 12, unit: 'piece', grams: { piece: 300 } },
  { name: 'Seekh kebab', alias: ['kebab'], kcal: 240, protein: 17, unit: 'piece', grams: { piece: 60 } },
  { name: 'Sandwich', kcal: 250, protein: 11, unit: 'piece', grams: { piece: 150 } },
  { name: 'Wrap', kcal: 230, protein: 10, unit: 'piece', grams: { piece: 200 } },
  { name: 'Burrito', kcal: 206, protein: 8, unit: 'piece', grams: { piece: 250 } },
  { name: 'Taco', kcal: 226, protein: 9, unit: 'piece', grams: { piece: 100 } },
  { name: 'Fish', alias: ['grilled fish', 'cod'], kcal: 140, protein: 24, unit: 'piece', grams: { piece: 150 } },
  { name: 'Salmon', kcal: 208, protein: 20, unit: 'piece', grams: { piece: 150 } },
  { name: 'Tuna', kcal: 116, protein: 26, unit: 'piece', grams: { piece: 120 } },
  { name: 'Sushi', kcal: 150, protein: 6, unit: 'piece', grams: { piece: 30 } },
  { name: 'Lamb curry', alias: ['mutton curry', 'gosht'], kcal: 180, protein: 14, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Keema', kcal: 190, protein: 15, unit: 'bowl', grams: { bowl: 200 } },
  { name: 'Dal', alias: ['daal', 'dhal', 'lentils', 'lentil soup'], kcal: 104, protein: 6, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Chana masala', alias: ['chickpea curry', 'chole'], kcal: 140, protein: 7, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Rajma', alias: ['kidney beans'], kcal: 120, protein: 6, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Paneer curry', alias: ['paneer', 'palak paneer', 'paneer butter masala'], kcal: 200, protein: 9, unit: 'bowl', grams: { bowl: 250 } },
  { name: 'Baked beans', kcal: 78, protein: 4.7, unit: 'serving', grams: { serving: 200 } },
  { name: 'Tofu', kcal: 76, protein: 8, unit: 'serving', grams: { serving: 150 } },
  { name: 'Falafel', kcal: 333, protein: 13, unit: 'piece', grams: { piece: 17 } },
  // South Asian snacks and breakfasts
  { name: 'Samosa', kcal: 280, protein: 5, unit: 'piece', grams: { piece: 90 } },
  { name: 'Pakora', alias: ['bhaji', 'pakoda'], kcal: 270, protein: 7, unit: 'piece', grams: { piece: 25 } },
  { name: 'Idli', kcal: 130, protein: 4, unit: 'piece', grams: { piece: 30 } },
  { name: 'Dosa', kcal: 168, protein: 4, unit: 'piece', grams: { piece: 100 } },
  { name: 'Poha', kcal: 130, protein: 2.6, unit: 'plate', grams: { plate: 250, bowl: 200 } },
  { name: 'Upma', kcal: 150, protein: 4, unit: 'bowl', grams: { bowl: 200 } },
  { name: 'Khichdi', kcal: 120, protein: 4.5, unit: 'bowl', grams: { bowl: 250 } },
  // Veg, soup, salad
  { name: 'Salad', alias: ['green salad'], kcal: 20, protein: 1.5, unit: 'bowl', grams: { bowl: 100 } },
  { name: 'Vegetables', alias: ['mixed vegetables', 'sabzi', 'veg'], kcal: 65, protein: 2.9, unit: 'bowl', grams: { bowl: 200 } },
  { name: 'Soup', kcal: 40, protein: 2, unit: 'bowl', grams: { bowl: 250 } },
  // Snacks and sweets
  { name: 'Crisps', alias: ['chips packet', 'potato chips'], kcal: 536, protein: 7, unit: 'piece', grams: { piece: 25, handful: 30 } },
  { name: 'Chocolate', alias: ['chocolate bar'], kcal: 546, protein: 4.9, unit: 'piece', grams: { piece: 45 } },
  { name: 'Biscuit', alias: ['cookie', 'cookies', 'biscuits'], kcal: 488, protein: 5, unit: 'piece', grams: { piece: 12 } },
  { name: 'Cake', kcal: 371, protein: 4.5, unit: 'slice', grams: { slice: 80 } },
  { name: 'Doughnut', alias: ['donut'], kcal: 452, protein: 5, unit: 'piece', grams: { piece: 60 } },
  { name: 'Ice cream', kcal: 207, protein: 3.5, unit: 'serving', grams: { serving: 70, bowl: 130 } },
  { name: 'Granola bar', alias: ['cereal bar', 'protein bar'], kcal: 471, protein: 10, unit: 'piece', grams: { piece: 25 } },
  { name: 'Almonds', alias: ['nuts'], kcal: 579, protein: 21, unit: 'handful' },
  { name: 'Peanuts', kcal: 567, protein: 26, unit: 'handful' },
  { name: 'Protein shake', alias: ['whey', 'protein powder'], kcal: 400, protein: 80, unit: 'serving', grams: { serving: 30 } },
  // Drinks
  { name: 'Orange juice', alias: ['juice'], kcal: 45, protein: 0.7, unit: 'glass' },
  { name: 'Cola', alias: ['coke', 'soda', 'fizzy drink', 'pepsi'], kcal: 42, protein: 0, unit: 'piece', grams: { piece: 330 } },
  { name: 'Energy drink', kcal: 45, protein: 0, unit: 'piece', grams: { piece: 250 } },
  { name: 'Chai', alias: ['tea', 'tea with milk'], kcal: 50, protein: 1.5, unit: 'cup', grams: { cup: 150 } },
  { name: 'Coffee', alias: ['black coffee'], kcal: 2, protein: 0.3, unit: 'cup' },
  { name: 'Latte', kcal: 56, protein: 3, unit: 'cup', grams: { cup: 300 } },
  { name: 'Smoothie', kcal: 60, protein: 1.5, unit: 'glass', grams: { glass: 300 } },
  { name: 'Milkshake', kcal: 112, protein: 3.5, unit: 'glass', grams: { glass: 300 } },
  { name: 'Lassi', kcal: 75, protein: 3, unit: 'glass', grams: { glass: 250 } },
  // South Asian sweets and home food, malted drinks, cereal and South-East Asian dishes
  { name: 'Milk with Bornvita', alias: ['bournvita milk', 'bornvita', 'bournvita', 'milk with bournvita'], kcal: 85, protein: 3.3, unit: 'glass', grams: { glass: 265, cup: 255 } },
  { name: 'Milk with Milo', alias: ['milo', 'milo milk'], kcal: 88, protein: 3.9, unit: 'glass', grams: { glass: 270, cup: 260 } },
  { name: 'Milk with Horlicks', alias: ['horlicks'], kcal: 84, protein: 3.7, unit: 'glass', grams: { glass: 265, cup: 255 } },
  { name: 'Hot chocolate', alias: ['drinking chocolate', 'cocoa'], kcal: 77, protein: 3.5, unit: 'cup', grams: { cup: 250 } },
  { name: 'Milk with Coco Pops', alias: ['cocoa pops', 'coco pops', 'cereal with cocoa pops'], kcal: 102, protein: 3.6, unit: 'bowl', grams: { bowl: 285, cup: 285 } },
  { name: 'Weet-Bix with milk', alias: ['weetbix', 'weet bix'], kcal: 106, protein: 4.8, unit: 'bowl', grams: { bowl: 230 } },
  { name: 'Sooji halwa (seera)', alias: ['seera', 'sheera', 'seerah', 'sheerah', 'siro', 'sooji halwa', 'suji halwa', 'rava kesari', 'semolina halwa'], kcal: 290, protein: 3.8, unit: 'bowl', grams: { bowl: 180, serving: 120, tbsp: 25 } },
  { name: 'Gajar halwa', alias: ['gajar ka halwa', 'carrot halwa'], kcal: 190, protein: 3.5, unit: 'bowl', grams: { bowl: 170, serving: 110 } },
  { name: 'Kheer', alias: ['rice pudding', 'payasam', 'dudhpak'], kcal: 140, protein: 3.9, unit: 'bowl', grams: { bowl: 200 } },
  { name: 'Gulab jamun', alias: ['gulab jaman'], kcal: 320, protein: 5, unit: 'piece', grams: { piece: 45 } },
  { name: 'Jalebi', alias: [], kcal: 380, protein: 3, unit: 'piece', grams: { piece: 30 } },
  { name: 'Barfi', alias: ['burfi', 'kaju katli'], kcal: 420, protein: 9, unit: 'piece', grams: { piece: 25 } },
  { name: 'Ladoo', alias: ['laddu', 'laddoo', 'besan ladoo'], kcal: 450, protein: 8, unit: 'piece', grams: { piece: 35 } },
  { name: 'Rasmalai', alias: ['ras malai'], kcal: 190, protein: 7, unit: 'piece', grams: { piece: 65 } },
  { name: 'Baklava', alias: ['baklawa'], kcal: 430, protein: 6.5, unit: 'piece', grams: { piece: 40 } },
  { name: 'Tuver lilva dal', alias: ['tuver lilva', 'tuwer lilva', 'tuver lilva nu shaak', 'lilva nu shaak', 'tuwer lilva dal', 'fresh pigeon peas'], kcal: 125, protein: 6.2, unit: 'bowl', grams: { bowl: 230 } },
  { name: 'Undhiyu', alias: [], kcal: 150, protein: 4, unit: 'bowl', grams: { bowl: 220 } },
  { name: 'Chole', alias: ['chana masala', 'chickpea curry'], kcal: 135, protein: 6.5, unit: 'bowl', grams: { bowl: 240 } },
  { name: 'Dhokla', alias: ['khaman'], kcal: 165, protein: 7, unit: 'piece', grams: { piece: 45 } },
  { name: 'Thepla', alias: ['methi thepla'], kcal: 300, protein: 8, unit: 'piece', grams: { piece: 45 } },
  { name: 'Haleem', alias: [], kcal: 145, protein: 10, unit: 'bowl', grams: { bowl: 260 } },
  { name: 'Nihari', alias: [], kcal: 155, protein: 13, unit: 'bowl', grams: { bowl: 260 } },
  { name: 'Raita', alias: [], kcal: 60, protein: 3, unit: 'bowl', grams: { bowl: 150, tbsp: 20 } },
  { name: 'Chicken biryani', alias: ['hyderabadi biryani', 'chicken biriyani'], kcal: 175, protein: 9, unit: 'plate', grams: { plate: 350, bowl: 250 } },
  { name: 'Banh mi', alias: ['bánh mì', 'bahn mi', 'chicken banh mi'], kcal: 225, protein: 11, unit: 'piece', grams: { piece: 260 } },
  { name: 'Pho', alias: ['beef pho', 'chicken pho'], kcal: 55, protein: 4.5, unit: 'bowl', grams: { bowl: 600 } },
  { name: 'Laksa', alias: [], kcal: 110, protein: 5.5, unit: 'bowl', grams: { bowl: 520 } },
  { name: 'Pad thai', alias: [], kcal: 175, protein: 7.5, unit: 'plate', grams: { plate: 350 } },
  { name: 'Nasi goreng', alias: [], kcal: 170, protein: 6, unit: 'plate', grams: { plate: 340 } },
];

const norm = (t: string) => t.toLowerCase().trim().replace(/\s+/g, ' ');
const sing = (t: string) => (t.endsWith('ies') ? t.slice(0, -3) + 'y' : t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t);
/** The common food a typed name means (exact name or alias, plurals too), or null. */
export function findFood(text: string): CommonFood | null {
  const t = norm(text); if (!t) return null;
  const keys = (f: CommonFood) => [f.name, ...(f.alias ?? [])].map(norm);
  return COMMON_FOODS.find((f) => keys(f).includes(t)) ?? COMMON_FOODS.find((f) => keys(f).some((k) => sing(k) === sing(t))) ?? null;
}
/** Suggestions while typing (names that start with, then contain, the text). */
export function suggestFoods(text: string, max = 6): CommonFood[] {
  const t = norm(text); if (t.length < 2) return [];
  const keys = (f: CommonFood) => [f.name, ...(f.alias ?? [])].map(norm);
  const starts = COMMON_FOODS.filter((f) => keys(f).some((k) => k.startsWith(t)));
  const has = COMMON_FOODS.filter((f) => !starts.includes(f) && keys(f).some((k) => k.includes(t)));
  return [...starts, ...has].slice(0, max);
}
/** Grams for an amount of a unit of this food, or null when it cannot be known on the phone (e.g. "a piece" of something unknown). */
export function gramsFor(f: CommonFood | null, amount: number, unit: Unit): number | null {
  const per = f?.grams?.[unit] ?? (unit === 'glass' || unit === 'cup' ? f?.grams?.glass ?? f?.grams?.cup : undefined) ?? GENERIC[unit];
  return per && amount > 0 ? amount * per : null;
}
/** kcal and protein for an amount of a common food, or null when it needs the AI estimate. */
export function estimateLocal(f: CommonFood | null, amount: number, unit: Unit): { kcal: number; protein: number; grams: number } | null {
  if (!f) return null;
  const g = gramsFor(f, amount, unit); if (g === null) return null;
  return { kcal: Math.round((f.kcal * g) / 100), protein: Math.round((f.protein * g) / 100), grams: Math.round(g) };
}
/** "1 piece", "2 bowls", "150 g", "0.5 plate". */
export function amountText(amount: number, unit: Unit): string {
  const n = Number.isInteger(amount) ? String(amount) : String(Math.round(amount * 10) / 10);
  if (unit === 'g') return `${n} g`;
  return `${n} ${amount === 1 || amount < 1 ? unit : PLURAL[unit]}`;
}
/** Steps for the amount buttons: grams go in 25 g, everything else in halves. */
export const amountStep = (unit: Unit) => (unit === 'g' ? 25 : 0.5);
