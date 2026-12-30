// Meals: what you ate, with calories and protein when known (from a barcode, a plate photo or typed). Totals feed the
// daily range on the Food tab; there are no scores and no "bad" foods. Stored on the phone and synced
// with the rest of the profile (deletions are remembered so another phone cannot bring a deleted meal back).
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'dessert' | 'other';
export type MealFood = { name: string; code?: string; amount?: string; kcal?: number; protein?: number; carbs?: number; fat?: number; sugars?: number; source?: 'barcode' | 'plate' | 'label' | 'typed' };
export type Meal = { id: string; date: string; slot: MealSlot; foods: MealFood[]; note: string; createdAt: number; updatedAt: number };
export const SLOT_LABEL: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack', dessert: 'Dessert', other: 'Other' };
export const MAX_FOODS = 20, MAX_NOTE = 1000, MAX_NAME = 80;
export type MealErr = 'empty' | 'bad_date' | 'bad_slot' | 'too_many' | 'too_long' | 'not_found';
export type MealOut = { ok: true; meals: Meal[]; id: string } | { ok: false; error: MealErr };
export const MEAL_ERROR: Record<MealErr, string> = {
  empty: 'Add a food or write a note.', bad_date: 'That date is not valid.', bad_slot: 'Pick a meal.', too_many: `Up to ${MAX_FOODS} foods per meal.`,
  too_long: 'That is a bit long. Keep it shorter.', not_found: 'That meal no longer exists.',
};
const dateOk = (d: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const [y, m, day] = d.split('-').map(Number); const dt = new Date(y, m - 1, day, 12); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === day; };
export type MealDraft = { id?: string; date: string; slot: MealSlot; foods: MealFood[]; note: string };

export function saveMeal(list: Meal[], d: MealDraft, now: number, idGen: () => string = () => Math.random().toString(36).slice(2, 10) + now.toString(36)): MealOut {
  if (!dateOk(d.date)) return { ok: false, error: 'bad_date' };
  if (!(d.slot in SLOT_LABEL)) return { ok: false, error: 'bad_slot' };
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v) : undefined);
  const foods = (d.foods ?? []).map((f) => {
    const kcal = num(f.kcal, 5000), protein = num(f.protein, 300), carbs = num(f.carbs, 1000), fat = num(f.fat, 500), sugars = num(f.sugars, 1000);
    return { name: (f.name ?? '').trim(), ...(f.code ? { code: String(f.code).replace(/\D/g, '').slice(0, 14) } : {}), ...(f.amount?.trim() ? { amount: f.amount.trim().slice(0, 30) } : {}),
      ...(kcal !== undefined ? { kcal } : {}), ...(protein !== undefined ? { protein } : {}), ...(carbs !== undefined ? { carbs } : {}), ...(fat !== undefined ? { fat } : {}), ...(sugars !== undefined ? { sugars } : {}), ...(f.source && ['barcode', 'plate', 'label', 'typed'].includes(f.source) ? { source: f.source } : {}) };
  }).filter((f) => f.name);
  const note = (d.note ?? '').trim();
  if (!foods.length && !note) return { ok: false, error: 'empty' };
  if (foods.length > MAX_FOODS) return { ok: false, error: 'too_many' };
  if (note.length > MAX_NOTE || foods.some((f) => f.name.length > MAX_NAME)) return { ok: false, error: 'too_long' };
  if (d.id) {
    const cur = list.find((m) => m.id === d.id); if (!cur) return { ok: false, error: 'not_found' };
    return { ok: true, id: cur.id, meals: list.map((m) => (m.id === cur.id ? { ...m, date: d.date, slot: d.slot, foods, note, updatedAt: now } : m)) };
  }
  const id = idGen();
  return { ok: true, id, meals: [...list, { id, date: d.date, slot: d.slot, foods, note, createdAt: now, updatedAt: now }] };
}
export const deleteMeal = (list: Meal[], id: string): MealOut => (list.some((m) => m.id === id) ? { ok: true, id, meals: list.filter((m) => m.id !== id) } : { ok: false, error: 'not_found' });
export const ORDER: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'other'];
/** The meals shown on Today, in order. */
export const DAY_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'];
export type FoodLine = { mealId: string; index: number; food: MealFood };
/** Today's foods grouped by meal (several meals of one kind are joined), with kcal and protein per meal. */
export function daySlots(list: Meal[], date: string): { slot: MealSlot; foods: FoodLine[]; kcal: number; protein: number; notes: string[] }[] {
  return ORDER.map((slot) => {
    const ms = list.filter((m) => m.date === date && m.slot === slot).sort((a, b) => a.createdAt - b.createdAt);
    const foods = ms.flatMap((m) => m.foods.map((food, index) => ({ mealId: m.id, index, food })));
    return { slot, foods, kcal: foods.reduce((a, f) => a + (f.food.kcal ?? 0), 0), protein: foods.reduce((a, f) => a + (f.food.protein ?? 0), 0), notes: ms.map((m) => m.note).filter(Boolean) };
  }).filter((g) => DAY_SLOTS.includes(g.slot) || g.foods.length || g.notes.length);
}
/** Removes one food from a meal; the meal goes when it has nothing left. */
export function removeFood(list: Meal[], mealId: string, index: number, now: number): MealOut {
  const m = list.find((x) => x.id === mealId); if (!m || !m.foods[index]) return { ok: false, error: 'not_found' };
  const foods = m.foods.filter((_, i) => i !== index);
  if (!foods.length && !m.note.trim()) return deleteMeal(list, mealId);
  return saveMeal(list, { id: m.id, date: m.date, slot: m.slot, foods, note: m.note }, now);
}
/** Days newest first, meals in a natural order within each day. */
export function mealsByDay(list: Meal[]): { date: string; meals: Meal[] }[] {
  const m = new Map<string, Meal[]>();
  for (const x of list) m.set(x.date, [...(m.get(x.date) ?? []), x]);
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, meals]) => ({ date, meals: meals.sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot) || a.createdAt - b.createdAt) }));
}

/** The meal for this time of day. */
export const slotNow = (hour: number): MealSlot => (hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 21 ? 'dinner' : 'snack');
/** One tap "Add to today": joins today's meal for this time of day, or starts it. */
export function addFoods(list: Meal[], date: string, slot: MealSlot, foods: MealFood[], now: number): MealOut {
  const cur = list.find((m) => m.date === date && m.slot === slot);
  if (cur && cur.foods.length + foods.length > MAX_FOODS) return saveMeal(list, { date, slot, foods, note: '' }, now);
  return saveMeal(list, cur ? { id: cur.id, date, slot, foods: [...cur.foods, ...foods], note: cur.note } : { date, slot, foods, note: '' }, now);
}
/** kcal and protein for an amount in grams, from per-100 g values. */
export function portion(per100: { energyKcal?: number; protein?: number }, grams: number): { kcal?: number; protein?: number } {
  const k = per100.energyKcal, p = per100.protein;
  return { ...(k !== undefined ? { kcal: Math.round((k * grams) / 100) } : {}), ...(p !== undefined ? { protein: Math.round((p * grams) / 100) } : {}) };
}
