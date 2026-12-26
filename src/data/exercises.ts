import { LIBRARY } from './library';
import { MORE, type Sides } from './moreExercises';
export type Exercise = { id: string; name: string; sets: number; reps?: number; seconds?: number; rest: number;
  how: string; focus: string; tips: string; mistakes: string; camera: boolean; equip?: string; recovery?: boolean;
  /** Only for plans people bring themselves: the quick draft and the starter session do not use it. */
  more?: boolean;
  /** Done once per leg, side or arm. */
  sides?: Sides;
  /** The library guide to open, when it is not the id itself. close = the nearest one, not an exact match. */
  guide?: string; close?: boolean };
// Camera counting is NOT implemented yet: `camera` marks which exercises it is planned for.
export const exercises: Exercise[] = [
  { id: 'pushup', name: 'Push-ups', sets: 3, reps: 12, rest: 45, camera: true,
    how: 'Hands under shoulders, body in a straight line. Lower your chest toward the floor, then press back up.',
    focus: 'Chest, shoulders, triceps and a tight core.', tips: 'Keep elbows about 45 degrees from your body. Breathe in going down, out going up.',
    mistakes: 'Sagging hips, flaring elbows, half repetitions. Use your knees or an incline if needed.' },
  { id: 'squat', name: 'Squats', sets: 3, reps: 15, rest: 45, camera: true,
    how: 'Feet shoulder width apart. Push hips back and bend your knees until thighs are near parallel, then stand.',
    focus: 'Quads, glutes and balance.', tips: 'Keep your chest up and weight through your whole foot.',
    mistakes: 'Heels lifting, knees caving in, rounding your back.' },
  { id: 'situp', name: 'Sit-ups', sets: 3, reps: 15, rest: 30, camera: true,
    how: 'Lie on your back with knees bent. Curl your torso up toward your knees, then lower with control.',
    focus: 'Abdominals and hip flexors.', tips: 'Exhale as you rise. Keep your neck relaxed.',
    mistakes: 'Pulling on your neck, using momentum, flat-out dropping back down.' },
  { id: 'plank', name: 'Plank', sets: 2, seconds: 30, rest: 30, camera: false,
    how: 'Forearms on the floor, elbows under shoulders, body straight from head to heels. Hold.',
    focus: 'Core, shoulders and glutes.', tips: 'Squeeze your glutes and keep breathing steadily.',
    mistakes: 'Hips too high or sagging, holding your breath. Stop if you feel pain.' },
];

const mk = (id: string, name: string, sets: number, reps: number | undefined, seconds: number | undefined, how: string, focus: string, equip?: string, recovery?: boolean): Exercise =>
  ({ id, name, sets, reps, seconds, rest: 40, how, focus, tips: 'Move with control and breathe steadily.', mistakes: 'Rushing, poor form. Stop if you feel pain.', camera: false, equip, recovery });
exercises.push(
  mk('lunge', 'Lunges', 3, 10, undefined, 'Step forward, lower your back knee toward the floor, push back up. Alternate legs.', 'Quads, glutes, balance.'),
  mk('bridge', 'Glute bridges', 3, 15, undefined, 'Lie on your back, knees bent. Lift your hips until your body is straight, then lower.', 'Glutes and hamstrings.', 'Exercise mat'),
  mk('jacks', 'Jumping jacks', 3, undefined, 30, 'Jump feet out while raising arms overhead, then return.', 'Cardio and coordination.'),
  mk('dbpress', 'Dumbbell press', 3, 10, undefined, 'Press dumbbells from chest height to above your shoulders, then lower with control.', 'Chest, shoulders, triceps.', 'Dumbbells'),
  mk('pullup', 'Pull-ups', 3, 6, undefined, 'Hang from the bar, pull your chin over it, lower slowly. Use bands for help if needed.', 'Back and biceps.', 'Pull-up bar'),
  mk('stretch', 'Full-body stretch', 2, undefined, 60, 'Move gently through hamstring, hip, chest and shoulder stretches. No pain.', 'Mobility and recovery.', undefined, true),
  mk('breathe', 'Breathing reset', 1, undefined, 90, 'Breathe in for 4 seconds, out for 6. Relax your shoulders.', 'Calm and recovery.', undefined, true),
);

for (const { id, name, plan, equipment, category } of MORE) exercises.push({ ...mk(id, name, plan.sets, plan.reps, plan.seconds, '', '', equipment[0], category === 'recovery'), rest: plan.rest, sides: plan.sides, more: true });

// Single source of truth: the explanation text comes from the exercise library.
for (const e of exercises) {
  const info = LIBRARY.find((x) => x.id === e.id);
  if (info) { e.how = info.steps.join(' '); e.focus = info.muscles.primary.join(', '); e.tips = info.tips.join(' '); e.mistakes = info.mistakes.join(' '); }
}
