import { readFileSync } from 'fs';
import { STEPS, checkStep, lbToKg, kgToLb } from '../src/lib/onboardingSteps';
import { aiProgramme, AI_PROGRAMME_ASK } from '../src/lib/aiProgramme';
import { buildContext } from '../src/lib/coachLogic';
import { generate } from '../src/lib/plan';
import { empty } from './emptyData';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const src = (f: string) => readFileSync(f, 'utf8');
const base: any = { ...empty, name: 'Sam', username: 'sam', age: '16', days: 5, restDays: [5, 6], equipment: ['Dumbbells'], goals: ['Build strength'] };

(async () => {
  // One short question per screen
  const ids = STEPS.map((s) => s.id);
  ok('setup asks name, username, birthdate, body, height, weight on separate screens, in that order', ids.slice(1, 7).join(',') === 'name,username,age,sex,height,weight');
  ok('setup has 21 short screens (birthdate, body, bedtime, wake-up and apps included) and ends with the programme', STEPS.length === 21 && ids[ids.length - 1] === 'programme' && ids[0] === 'welcome');
  ok('every question is a short title (under 40 characters)', STEPS.every((s) => s.title.length < 40));
  ok('name asks what the coach should call you', STEPS[1].title === 'What should your coach call you?');
  ok('only optional questions can be skipped', STEPS.filter((s) => s.skip).map((s) => s.id).join(',') === 'height,weight,limitations,likes');
  const screen = src('src/screens/Onboarding.tsx');
  ok('the screen has a body for every question', ids.every((id) => new RegExp(`\\n    ${id}: `).test(screen)));
  ok('no screen still bundles age, height and username together', screen.split('\n').filter((l) => /^    (name|username|age|height): /.test(l)).every((l) => (l.match(/<Field /g) ?? []).length === 1));

  // Answers
  ok('name is required', checkStep('name', { ...base, name: '  ' }) !== null && checkStep('name', base) === null);
  ok('username needs 2 characters', checkStep('username', { ...base, username: 'a' }) !== null && checkStep('username', base) === null);
  const y = new Date().getFullYear();
  ok('birthdate must be a real date and 13 to 100 years ago', checkStep('age', { ...base, birthDate: `${y - 12}-01-01` }) !== null && checkStep('age', { ...base, birthDate: `${y - 101}-01-01` }) !== null && checkStep('age', { ...base, birthDate: '2009-02-30' }) !== null && checkStep('age', { ...base, birthDate: undefined }) !== null && checkStep('age', { ...base, birthDate: `${y - 16}-01-01` }) === null);
  ok('body (male / female) is required for the energy range', checkStep('sex', { ...base, sex: undefined }) !== null && checkStep('sex', { ...base, sex: 'female' }) === null);
  ok('height is optional but must be sensible', checkStep('height', { ...base, heightCm: '' }) === null && checkStep('height', { ...base, heightCm: '50' }) !== null && checkStep('height', { ...base, heightCm: '175' }) === null);
  ok('weight is optional but must be sensible', checkStep('weight', { ...base, weightKg: '' }) === null && checkStep('weight', { ...base, weightKg: '5' }) !== null && checkStep('weight', { ...base, weightKg: '70' }) === null);
  ok('at least one goal', checkStep('goals', { ...base, goals: [], customGoal: '' }) !== null && checkStep('goals', { ...base, goals: [], customGoal: 'Climb' }) === null);
  ok('pounds convert to whole kilograms and back', lbToKg(154) === 70 && kgToLb(70) === 154);
  ok('weight copy is private and sets no weight goals', /Never shown to anyone, and FITSMEN never sets weight goals/.test(screen) && !/\bBMI\b|lose weight|overweight|ideal weight/i.test(screen));

  // The coach gets the name and weight
  const ctx: any = buildContext({ ...base, weightKg: '70' });
  ok('coach context has the name to call them and their weight', ctx.profile.callThemBy === 'Sam' && ctx.profile.weightKg === '70');
  ok('missing name and weight say "not given"', buildContext({ ...base, name: '', weightKg: '' }).profile.callThemBy === 'not given' && (buildContext({ ...base, weightKg: '' }).profile as any).weightKg === 'not given');
  ok('new profile fields exist on fresh data', (empty as any).name === '' && (empty as any).weightKg === '');

  // AI programme
  const good = generate(base).days.map((d: any) => d && { title: d.title, items: d.items.slice(0, 2).map((it: any) => ({ id: it.id, sets: it.sets, ...(it.reps ? { reps: it.reps } : { seconds: it.seconds }) })) });
  let sent: any = null;
  const r = await aiProgramme(base, async (p) => { sent = p; return { reply: 'ok', proposal: { summary: 'Strength week', reason: 'Fits 5 days', days: good }, proposalInvalid: false }; });
  ok('AI programme asks the coach with the person\'s answers', sent.messages[0].content === AI_PROGRAMME_ASK && sent.context.profile.callThemBy === 'Sam' && sent.personality === base.coach);
  ok('AI programme returns a coach draft for review, not a saved plan', r.programme.source === 'coach' && r.programme.days.length === 7 && r.summary === 'Strength week');
  const throws = async (f: () => Promise<unknown>) => { try { await f(); return false; } catch { return true; } };
  ok('no proposal -> clear error', await throws(() => aiProgramme(base, async () => ({ reply: 'hi', proposal: null, proposalInvalid: false }))));
  ok('invalid proposal -> clear error', await throws(() => aiProgramme(base, async () => ({ reply: 'hi', proposal: { summary: 's', reason: 'r', days: good }, proposalInvalid: true }))));
  ok('training on a rest day is rejected', await throws(() => aiProgramme(base, async () => ({ reply: 'hi', proposal: { summary: 's', reason: 'r', days: good.map((d: any, i: number) => (i === 6 ? good[0] : d)) }, proposalInvalid: false }))));
  ok('unknown exercise is rejected', await throws(() => aiProgramme(base, async () => ({ reply: 'hi', proposal: { summary: 's', reason: 'r', days: good.map((d: any) => d && { ...d, items: [{ id: 'made-up', sets: 3, reps: 10 }] }) }, proposalInvalid: false }))));

  const pb = src('src/screens/ProgrammeBuilder.tsx');
  ok('programme screen no longer says the AI is not connected', !/Not connected|not set up yet/.test(pb));
  ok('AI option needs a logged-in account and says so', /const aiReady = !!supabase && !!session/.test(pb) && /Log in to use the AI coach/.test(pb));
  ok('AI draft is labelled and still needs approval', /AI draft, needs your approval/.test(pb) && /AI can make mistakes/.test(pb));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
