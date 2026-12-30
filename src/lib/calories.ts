// Daily calorie range (a minimum and a maximum), from birthdate, sex, height, weight and how much you train.
// Safety rules: never a diet. Nobody gets a range below what their body uses (teens never below maintenance; adults at
// most a small step under it), no scolding for eating more, and the words used are about building and getting fitter,
// never about weight or body size. Energy: Mifflin-St Jeor. Body focus: BMI for adults; for 2-18 year olds the
// IOTF age- and sex-specific cut-offs (Cole et al. 2000 and 2007), which line up with BMI 18.5 and 25 at age 18.
import type { Meal } from './meals';

export type Sex = 'male' | 'female';
export type Focus = 'build' | 'steady' | 'fitter';
export type Range = { min: number; max: number; maintenance: number; focus: Focus; estimate: boolean };

/** Age in whole years on `today` (YYYY-MM-DD), or null when the birthdate is missing or not a real date. */
export function ageFrom(birthDate: string | undefined, today: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate ?? ''); const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!m || !t) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d); if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  let age = Number(t[1]) - y; if (Number(t[2]) < mo || (Number(t[2]) === mo && Number(t[3]) < d)) age--;
  return age >= 0 && age < 120 ? age : null;
}

// IOTF cut-offs, BMI equivalent to 18.5 (thinness) and 25 (overweight) at 18, by whole year of age.
const IOTF: Record<Sex, { thin: number[]; over: number[] }> = {
  male: { // ages 10..18
    thin: [14.64, 14.97, 15.35, 15.84, 16.41, 16.98, 17.54, 18.05, 18.5],
    over: [19.84, 20.55, 21.22, 21.91, 22.62, 23.29, 23.9, 24.46, 25],
  },
  female: {
    thin: [14.61, 15.05, 15.62, 16.26, 16.88, 17.45, 17.91, 18.25, 18.5],
    over: [19.86, 20.74, 21.68, 22.58, 23.34, 23.94, 24.37, 24.7, 25],
  },
};
/** build = gain some size and strength, steady = keep it and get stronger, fitter = keep eating well and train for fitness. */
export function bodyFocus(age: number, sex: Sex | undefined, heightCm: number, weightKg: number): Focus {
  const bmi = weightKg / (heightCm / 100) ** 2;
  let thin = 18.5, over = 25;
  if (age < 18) {
    const i = Math.max(0, Math.min(8, Math.floor(age) - 10));
    const t = sex ? IOTF[sex] : { thin: IOTF.male.thin.map((v, k) => (v + IOTF.female.thin[k]) / 2), over: IOTF.male.over.map((v, k) => (v + IOTF.female.over[k]) / 2) };
    thin = t.thin[i]; over = t.over[i];
  }
  return bmi < thin ? 'build' : bmi >= over ? 'fitter' : 'steady';
}

/**
 * Activity factor from training minutes a week. "Very active" (1.725) is for about 7.5 hours a week or more; an hour
 * of training most days is "active" (1.55). (2026-12-22: the old cut-offs called 5 hours "very active" and made ranges
 * about 400-600 kcal too high for active teens.)
 */
export function activity(days: number, minutes: number): number {
  const load = days * Math.min(90, Math.max(10, minutes));
  return load >= 450 ? 1.725 : load >= 200 ? 1.55 : load >= 90 ? 1.45 : 1.375;
}
/** A little extra for growth, which tapers off as growing slows: +10% up to 14, +8% at 15, +6% at 16-17, none from 18. */
export const growthFactor = (age: number) => (age <= 14 ? 1.1 : age === 15 ? 1.08 : age < 18 ? 1.06 : 1);

export function calorieRange(p: { age: number | null; sex?: Sex; heightCm: number; weightKg: number; days: number; minutes: number }): Range | null {
  const { age, heightCm: h, weightKg: w } = p;
  if (age === null || age < 10 || !(h >= 120 && h <= 230) || !(w >= 25 && w <= 300)) return null;
  const base = 10 * w + 6.25 * h - 5 * age;
  const bmr = p.sex === 'male' ? base + 5 : p.sex === 'female' ? base - 161 : base - 78;
  // Teens grow: a little extra on top so growth is never short-changed.
  const maintenance = Math.round((bmr * activity(p.days, p.minutes) * growthFactor(age)) / 10) * 10;
  const focus = bodyFocus(age, p.sex, h, w);
  const teen = age < 18;
  const [lo, hi] = focus === 'build' ? [200, 400] : focus === 'fitter' ? [teen ? 0 : -150, 100] : [-100, 200];
  const round = (n: number) => Math.round(n / 50) * 50;
  return { min: round(maintenance + lo), max: round(maintenance + hi), maintenance, focus, estimate: !p.sex };
}

export const FOCUS_TITLE: Record<Focus, string> = { build: 'Build strength and size', steady: 'Get stronger', fitter: 'Get fitter and stronger' };
export const FOCUS_LINE: Record<Focus, string> = {
  build: 'Eat a bit more than you burn, every day, and lift with fewer, harder reps. That is how muscle gets built.',
  steady: 'Eat around what you burn and keep raising the bar in training.',
  fitter: 'Keep eating properly (never skip meals) and train with more movement and shorter rests. Fitness does the work.',
};

/** Where today's intake sits, in kind words. Eating past the range is fine; under the minimum gets a nudge to eat. */
export function intakeLine(kcal: number, r: Range, hour: number): string {
  if (kcal === 0) return hour < 11 ? 'Start with breakfast. Your body runs on it.' : 'Nothing logged yet today. Scan or add what you eat.';
  if (kcal < r.min) return `${(r.min - kcal).toLocaleString()} kcal to go to your minimum. ${r.focus === 'build' ? 'A snack with protein helps you build.' : 'Keep fuelling your training.'}`;
  if (kcal <= r.max) return 'In your range. Nice work.';
  return 'Past your range today. That is fine, tomorrow is a new day.';
}

export const mealKcal = (m: Meal) => m.foods.reduce((a, f) => a + (f.kcal ?? 0), 0);
export const mealProtein = (m: Meal) => m.foods.reduce((a, f) => a + (f.protein ?? 0), 0);
/** Carbs, fat and sugars of one day, from the foods that list them. null when none does. */
export function dayExtras(meals: Meal[], date: string): { carbs: number | null; fat: number | null; sugars: number | null } {
  const foods = meals.filter((m) => m.date === date).flatMap((m) => m.foods);
  const sum = (k: 'carbs' | 'fat' | 'sugars') => { const l = foods.map((f) => f[k]).filter((v): v is number => v !== undefined); return l.length ? Math.round(l.reduce((a, b) => a + b, 0)) : null; };
  return { carbs: sum('carbs'), fat: sum('fat'), sugars: sum('sugars') };
}
export function dayTotals(meals: Meal[], date: string) {
  const ms = meals.filter((m) => m.date === date);
  return { kcal: Math.round(ms.reduce((a, m) => a + mealKcal(m), 0)), protein: Math.round(ms.reduce((a, m) => a + mealProtein(m), 0)), meals: ms.length };
}
/** Protein target: 1.6 g per kg to build, 1.4 otherwise (training people). */
export const proteinTarget = (weightKg: number, focus: Focus) => Math.round(weightKg * (focus === 'build' ? 1.6 : 1.4));

/** Height in cm from what people type: "172", "172cm", "1.72m", "5'9", "5 ft 9", "5'9\"". null if it is not a height. */
export function parseHeightCm(raw: string | number | undefined | null): number | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  const ft = s.match(/^(\d)\s*(?:'|ft|feet|foot)\s*(\d{1,2}(?:\.\d+)?)?\s*(?:"|in|inches)?$/) ?? s.match(/^(\d)\s+(\d{1,2})$/);
  const cm = ft ? Number(ft[1]) * 30.48 + Number(ft[2] ?? 0) * 2.54
    : /^\d(?:\.\d+)?\s*m$/.test(s) ? Number(s.replace(/m$/, '')) * 100
    : Number(s.replace(/\s*cm$/, ''));
  return cm >= 120 && cm <= 230 ? Math.round(cm) : null;
}
/** Weight in kg from "68", "68kg", "150 lb", "150lbs". null if it is not a weight. */
export function parseWeightKg(raw: string | number | undefined | null): number | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  const lb = s.match(/^(\d+(?:\.\d+)?)\s*(?:lb|lbs|pounds?)$/);
  const kg = lb ? Number(lb[1]) * 0.4536 : Number(s.replace(/\s*kgs?$/, ''));
  return kg >= 25 && kg <= 300 ? Math.round(kg) : null;
}
