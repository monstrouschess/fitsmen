import { CATEGORY_LABEL, Category, ExerciseInfo, LIBRARY } from '../data/library';

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const getExercise = (id: string): ExerciseInfo | undefined => LIBRARY.find((e) => e.id === id);
export const CATEGORIES: (Category | 'all')[] = ['all', 'upper', 'lower', 'core', 'full', 'recovery'];
export const categoryLabel = (c: Category | 'all') => (c === 'all' ? 'All' : CATEGORY_LABEL[c]);
export const BODYWEIGHT = 'Bodyweight';
/** Filter chips: Bodyweight (needs no equipment) plus every piece of equipment that some exercise requires. */
export const EQUIPMENT_FILTERS = [BODYWEIGHT, ...[...new Set(LIBRARY.flatMap((e) => e.equipment))].sort()];

export type Filters = { query: string; category: Category | 'all'; equipment: string[] };
export const noFilters: Filters = { query: '', category: 'all', equipment: [] };

/** Name search ignores case, spaces and hyphens ("push up", "Push-Ups" and "pushup" all find Push-ups) and also checks nicknames.
 *  Equipment chips combine with OR (show anything doable with any chosen item); with none chosen, everything shows. */
export function searchExercises(f: Partial<Filters> = {}, list: ExerciseInfo[] = LIBRARY): ExerciseInfo[] {
  const q = norm(f.query ?? ''); const cat = f.category ?? 'all'; const eq = f.equipment ?? [];
  return list
    .filter((e) => cat === 'all' || e.category === cat)
    .filter((e) => !q || [e.name, ...e.aliases].some((n) => norm(n).includes(q)))
    .filter((e) => eq.length === 0 || eq.some((x) => (x === BODYWEIGHT ? e.equipment.length === 0 : e.equipment.includes(x))))
    .sort((a, b) => a.name.localeCompare(b.name));
}
/** Equipment filter that matches what the user said they own in onboarding. */
export const myEquipmentFilter = (owned: string[]) => [BODYWEIGHT, ...owned.filter((o) => EQUIPMENT_FILTERS.includes(o))];

/* Library screen navigation: list <-> detail. Going back keeps the search and filters. */
export type LibNav = Filters & { view: 'list' | 'detail'; id?: string };
export type LibEvent = { t: 'open'; id: string } | { t: 'back' } | { t: 'query'; q: string } | { t: 'category'; c: Category | 'all' } | { t: 'equipment'; e: string } | { t: 'myEquipment'; owned: string[] } | { t: 'clear' };
export const libStart: LibNav = { ...noFilters, view: 'list' };
export function libReduce(s: LibNav, e: LibEvent): LibNav {
  switch (e.t) {
    case 'open': return getExercise(e.id) ? { ...s, view: 'detail', id: e.id } : s;
    case 'back': return { ...s, view: 'list', id: undefined };
    case 'query': return { ...s, query: e.q };
    case 'category': return { ...s, category: e.c };
    case 'equipment': return { ...s, equipment: s.equipment.includes(e.e) ? s.equipment.filter((x) => x !== e.e) : [...s.equipment, e.e] };
    case 'myEquipment': return { ...s, equipment: myEquipmentFilter(e.owned) };
    case 'clear': return { ...s, ...noFilters };
  }
}
