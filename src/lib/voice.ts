// Coach voice: pure settings and wording. Playback uses the phone's own text-to-speech (free, works offline when voices are installed).
export type VoiceSettings = { enabled: boolean; autoSpeak: boolean; workoutLines: boolean; voiceId?: string; volume: number };
export const defaultVoice: VoiceSettings = { enabled: false, autoSpeak: false, workoutLines: false, voiceId: undefined, volume: 1 };
export const clean = (v: Partial<VoiceSettings> | undefined): VoiceSettings => ({
  enabled: !!v?.enabled, autoSpeak: !!v?.enabled && !!v?.autoSpeak, workoutLines: !!v?.enabled && !!v?.workoutLines,
  voiceId: typeof v?.voiceId === 'string' && v.voiceId ? v.voiceId : undefined, volume: typeof v?.volume === 'number' ? Math.min(1, Math.max(0.2, v.volume)) : 1,
});
/** Each personality sounds a little different through the same free voice: pitch and speed. */
export const STYLE = [{ pitch: 0.95, rate: 0.88 }, { pitch: 1.12, rate: 1.1 }, { pitch: 0.9, rate: 1.0 }, { pitch: 1.04, rate: 0.98 }];
export const NAMES = ['Calm', 'Energetic', 'Direct', 'Friendly'];
export function speechOptions(v: VoiceSettings, personality: number) { const s = STYLE[personality] ?? STYLE[0]; return { pitch: s.pitch, rate: s.rate, volume: v.volume, ...(v.voiceId ? { voice: v.voiceId } : {}) }; }
/** Strips things that sound wrong when read out (symbols, bullets, markdown) and keeps it a sensible length. */
export function speakable(text: string, max = 700): string {
  const t = text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/^[\s\-•]+/gm, '').replace(/\s*\n+\s*/g, '. ').replace(/\.\s*\./g, '.').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max).replace(/[^.!?]*$/, '').trim() || t.slice(0, max) : t;
}
export const PREVIEW = ["Hi, I'm your coach. We'll take this at a pace that suits you.", "Hey! Great to see you. Let's make today count.", "Here's the plan. Let's get to work.", "Hi there. Ready when you are, no rush."];
export type Moment = 'setDone' | 'restOver' | 'workoutDone' | 'restDay';
const LINES: Record<Moment, string[]> = {
  setDone: ['Good job. Set completed. Take a breather.', 'Nice work. Set completed. Catch your breath.', 'Set done. Take a moment.', 'Well done. Breathe, then we go again.'],
  restOver: ['Ready when you are. Next set.', 'Rest is over. Let us go.', 'Time for the next set.', 'Whenever you are ready, next set.'],
  workoutDone: ["Good job. You've completed today's workout. We'll see you tomorrow.", 'Workout complete. Nicely done. Rest well.', 'That is today done. Proud of that effort.', 'Done. Great session. See you next time.'],
  restDay: ["Good job. You've completed today's workout. Tomorrow is a rest day. Enjoy it.", 'Workout complete. Tomorrow is for recovery.', 'Done for today. Rest day tomorrow, you earned it.', 'Great session. Take tomorrow easy.'],
};
/** One short line per moment, with the personality's own wording. Never mentions pain, pressure or targets. */
export const lineFor = (moment: Moment, personality: number, variant = 0) => { const set = LINES[moment]; return set[(((personality % 4) + 4) % 4 + variant * 0) % set.length]; };
export const pickVoices = (all: { identifier: string; name: string; language: string }[], lang: string) => { const base = lang.toLowerCase().split(/[-_]/)[0]; const m = all.filter((v) => v.language.toLowerCase().startsWith(base)); return (m.length ? m : all).slice(0, 12); };

/** What the coach says on each counted rep during camera counting. Counting aloud, light cues, never pressure. */
export function repCue(rep: number, target: number, personality: number): string {
  const p = ((personality % 4) + 4) % 4;
  if (rep >= target) return ['That is the target. Lovely set.', 'Target hit! Brilliant work!', 'Target done. Good set.', 'There it is, target reached. Nice one.'][p];
  const left = target - rep;
  if (left === 3) return `${rep}. Three to go.`;
  if (left === 1) return `${rep}. One more if you feel good.`;
  if (target >= 8 && rep === Math.ceil(target / 2)) return `${rep}. Halfway.`;
  return String(rep);
}
/** Spoken when the camera loses sight of you; kept short and calm. */
export function positionCue(status: 'no_body' | 'low_confidence' | 'reposition', personality: number): string {
  const p = ((personality % 4) + 4) % 4;
  if (status === 'no_body') return ['I can not see you yet. Step into view.', 'Where did you go? Step into the frame!', 'Step into view.', 'I lost you for a sec. Step back into view.'][p];
  if (status === 'low_confidence') return 'The view is a bit unclear. More light or a clearer angle helps.';
  return 'Move so your whole body is in the picture.';
}
