// Plate photos and recipe ideas on the server: image checks, provider request format, and output validation
// (no verdicts, no calorie numbers, no good/bad labels, halal filter). The AI provider is mocked: no network.
import { handle } from '../supabase/functions/coach/handler';
import { parsePlate, parseRecipes, checkImage, FOOD_RULES } from '../supabase/functions/coach/food';
import { RECIPES } from '../src/data/recipes';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const jwt = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
const IMG = 'A'.repeat(4000);
const req = (body: unknown, user = 'u-' + Math.random()) => new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${jwt(user)}` }, body: JSON.stringify(body) });
const env = { COACH_API_KEY: 'k' };
let sent: any = null;
const provider = (reply: unknown) => (async (_url: any, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ content: [{ type: 'text', text: typeof reply === 'string' ? reply : JSON.stringify(reply) }] }), { status: 200 }); }) as typeof fetch;

const good = { foods: [{ name: 'Rice', portion: 'a fist' }, { name: 'Grilled chicken', portion: 'a palm' }, { name: 'Junk sauce', portion: '' }],
  groups: { protein: 'some', carbs: 'plenty', veg_fruit: 'none', fats: 'a little' },
  notes: ['Mostly rice and chicken.', 'About 650 calories, a bit unhealthy.'], ideas: ['Some veg on the side would add colour.', 'You should skip the sauce.'],
  recipes: [{ title: 'Chicken veg rice bowl', minutes: 20, ingredients: ['Rice', 'Chicken'], steps: ['Cook rice.', 'Cook chicken.'] }, { title: 'Bacon fried rice', minutes: 15, ingredients: ['Rice', 'Bacon'], steps: ['Fry.'] }], confidence: 'high' };

(async () => {
  ok('images must be base64 JPEG or PNG of a sensible size', !checkImage('', 'image/jpeg').ok && !checkImage(IMG, 'image/gif').ok && !checkImage('<script>' + IMG, 'image/jpeg').ok && checkImage(IMG, 'image/png').ok && !checkImage('A'.repeat(2_000_001), 'image/jpeg').ok);
  let r = await handle(req({ action: 'plate', image: IMG, mediaType: 'image/jpeg', halal: true }), env, provider(good));
  const j: any = await r.json();
  ok('plate scan returns a validated description', r.status === 200 && j.plate.foods.length === 2 && j.plate.groups.carbs === 'plenty' && j.plate.groups.vegFruit === 'none');
  ok('the photo is sent to the AI as an image block with the food rules', sent.messages[0].content[0].type === 'image' && sent.messages[0].content[0].source.media_type === 'image/jpeg' && /Never say whether someone should or should not eat/.test(sent.system));
  ok('calorie numbers, "unhealthy", "junk" and "skip" never reach the app', !/calorie|unhealthy|junk|skip/i.test(JSON.stringify(j.plate)) && j.plate.notes.length === 1 && j.plate.ideas.length === 1);
  ok('with halal on, recipes that mention pork are dropped', j.plate.recipes.length === 1 && j.plate.recipes[0].title === 'Chicken veg rice bowl');
  r = await handle(new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${jwt('u1')}` }, body: JSON.stringify({ action: 'plate', image: 'nope', mediaType: 'image/jpeg' }) }), env, provider(good));
  ok('a bad photo is refused before any AI call', r.status === 400);
  ok('no login -> 401; no AI key -> not_configured', (await handle(new Request('http://x', { method: 'POST', body: '{}' }), env, provider(good))).status === 401 && (await (await handle(req({ action: 'plate', image: IMG, mediaType: 'image/jpeg' }), {}, provider(good))).json()).error === 'not_configured');
  ok('an unreadable AI reply becomes a clear error, not a crash', (await handle(req({ action: 'plate', image: IMG, mediaType: 'image/jpeg' }), env, provider('sorry, no JSON here'))).status === 502);
  ok('not food -> no foods (the app then says so)', parsePlate(JSON.stringify({ foods: [], notes: ['This looks like a cat.'], groups: {} }), false)!.foods.length === 0);
  ok('unknown group levels are shown as unsure, never invented', parsePlate(JSON.stringify({ foods: [{ name: 'Soup' }], groups: { protein: 'loads' } }), false)!.groups.protein === null);
  sent = null;
  r = await handle(req({ action: 'recipes', ingredients: 'eggs, rice', halal: true }), env, provider({ recipes: [{ title: 'Egg fried rice', minutes: 15, ingredients: ['Eggs', 'Rice'], steps: ['Cook.'] }, { title: 'Rice with wine sauce', minutes: 20, ingredients: ['Rice', 'Wine'], steps: ['Cook.'] }, { title: 'Healthy clean bowl', minutes: 5, ingredients: ['x'], steps: ['y'] }] }));
  const rj: any = await r.json();
  ok('recipe ideas: halal filter and banned wording applied server-side', r.status === 200 && rj.recipes.length === 1 && rj.recipes[0].title === 'Egg fried rice' && /eggs, rice/.test(sent.messages[0].content) && /eats halal/.test(sent.messages[0].content));
  const openaiFetch = (async (_u: any, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(good) } }] }), { status: 200 }); }) as typeof fetch;
  await handle(req({ action: 'plate', image: IMG, mediaType: 'image/png' }), { COACH_API_KEY: 'k', COACH_PROVIDER: 'openai', COACH_BASE_URL: 'http://ai', COACH_MODEL: 'm' }, openaiFetch);
  ok('OpenAI-compatible providers get the photo as an image_url data URL', sent.messages[1].content[0].type === 'image_url' && sent.messages[1].content[0].image_url.url.startsWith('data:image/png;base64,'));
  ok('the food rules forbid verdicts, calorie numbers and good/bad labels, and cover halal', /No calorie or kcal numbers/.test(FOOD_RULES) && /Never call foods good, bad, healthy/.test(FOOD_RULES) && /halal/.test(FOOD_RULES));
  ok('built-in recipes are halal-friendly (no pork, no alcohol) and complete', RECIPES.length >= 6 && RECIPES.every((x) => x.ingredients.length && x.steps.length && !/\b(pork|bacon|ham|lard|wine|beer|rum)\b/i.test(JSON.stringify(x))));
  ok('parseRecipes ignores garbage', parseRecipes('nothing', false) === null && parseRecipes(JSON.stringify({ recipes: 'x' }), false)!.length === 0);
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
