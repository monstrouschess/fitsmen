// The setup questions, one per screen, in order. Kept separate from the screen so it can be tested.
import type { Data } from '../store';
import { validBedtime } from './lockLogic';
import { ageFrom } from './calories';
const todayYmd = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

export type StepId = 'welcome' | 'name' | 'username' | 'age' | 'sex' | 'height' | 'weight' | 'experience' | 'limitations' | 'goals' | 'place' | 'equipment'
  | 'days' | 'rest' | 'length' | 'likes' | 'reminders' | 'bedtime' | 'wake' | 'apps' | 'programme';

/** skip: what Skip clears (only optional questions have it). */
export const STEPS: { id: StepId; title: string; sub?: string; skip?: Partial<Data> }[] = [
  { id: 'welcome', title: 'Welcome to FITSMEN' },
  { id: 'name', title: 'What should your coach call you?' },
  { id: 'username', title: 'Pick a username' },
  { id: 'age', title: 'When were you born?', sub: 'Your age then updates by itself as the years go by, and your training and food grow with you.' },
  { id: 'sex', title: 'Your body', sub: 'Only used to work out how much energy you burn. Private, never shown to anyone.' },
  { id: 'height', title: 'How tall are you?', skip: { heightCm: '' } },
  { id: 'weight', title: 'What do you weigh?', skip: { weightKg: '' } },
  { id: 'experience', title: 'How experienced are you?' },
  { id: 'limitations', title: 'Anything we should look out for?', skip: { limitations: '' } },
  { id: 'goals', title: 'What are your goals?', sub: 'Pick as many as you like.' },
  { id: 'place', title: 'Where do you train?' },
  { id: 'equipment', title: 'What equipment can you use?', sub: 'Pick everything you have.' },
  { id: 'days', title: 'How many days a week?' },
  { id: 'rest', title: 'Your rest days' },
  { id: 'length', title: 'How long per session?' },
  { id: 'likes', title: 'Exercises you love or hate?', skip: { preferences: '' } },
  { id: 'reminders', title: 'When should we remind you?' },
  { id: 'bedtime', title: 'When do you go to bed?', sub: 'Your apps lock at this time every night. Sleep is when your muscles recover.' },
  { id: 'wake', title: 'When do you get up?', sub: 'Your apps open again at this time.' },
  { id: 'apps', title: 'Which apps lock at night?', sub: 'Instagram, TikTok and YouTube always lock at bedtime. Add any others that keep you up.' },
  { id: 'programme', title: 'Your programme', sub: 'Choose how to build your first week. You approve it before it starts.' },
];

/** null when the answer is fine, otherwise a short message. Optional answers only fail when they are clearly wrong. */
export function checkStep(id: StepId, d: Data): string | null {
  const n = (s: string) => Number(s);
  switch (id) {
    case 'name': return d.name.trim().length >= 1 ? null : 'Tell us what to call you.';
    case 'username': return d.username.trim().length >= 2 ? null : 'Choose a username with at least 2 characters.';
    case 'age': { const a = ageFrom(d.birthDate, todayYmd()); return a === null ? 'Enter your birthdate as DD/MM/YYYY.' : a >= 13 && a <= 100 ? null : 'FITSMEN is for ages 13 and up.'; }
    case 'sex': return d.sex ? null : 'Pick one, so your energy range is right.';
    case 'height': return !d.heightCm || (n(d.heightCm) >= 100 && n(d.heightCm) <= 250) ? null : 'Enter a height between 100 and 250 cm, or tap Skip.';
    case 'weight': return !d.weightKg || (n(d.weightKg) >= 25 && n(d.weightKg) <= 300) ? null : 'Enter a weight between 25 and 300 kg, or tap Skip.';
    case 'bedtime': case 'wake': return d.bedtime && validBedtime(d.bedtime) ? null : 'Pick a bedtime and a wake-up time.';
    case 'goals': return d.goals.length + (d.customGoal.trim() ? 1 : 0) > 0 ? null : 'Pick at least one goal.';
    default: return null;
  }
}

export const lbToKg = (lb: number) => Math.round(lb * 0.45359237);
export const kgToLb = (kg: number) => Math.round(kg / 0.45359237);
