// Plate photos and recipe ideas on the server: image checks, provider request format, and output validation
// (healthy / less healthy verdict, no calorie numbers, no good/bad labels in free text, halal filter). The AI provider is mocked: no network.
import { handle } from '../supabase/functions/coach/handler';
import { parsePlate, parseRecipes, checkImage, FOOD_RULES, PLATE_FORMAT } from '../supabase/functions/coach/food';
import { RECIPES } from '../src/data/recipes';
let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const jwt = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`;
const IMG = 'A'.repeat(4000);
const req = (body: unknown, user = 'u-' + Math.random()) => new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${jwt(user)}` }, body: JSON.stringify(body) });
const env = { COACH_API_KEY: 'k' };
let sent: any = null;
const provider = (reply: unknown) => (async (_url: any, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ content: [{ type: 'text', text: typeof reply === 'string' ? reply : JSON.stringify(reply) }] }), { status: 200 }); }) as typeof fetch;

const good = { verdict: 'less_healthy', why: 'Mostly rice, with no veg on the plate.', foods: [{ name: 'Rice', portion: 'a fist' }, { name: 'Grilled chicken', portion: 'a palm' }, { name: 'Junk sauce', portion: '' }],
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
  ok('the food rules keep calorie numbers out of words (only the per-food estimate fields), forbid good/bad labels, and cover halal', /Never write calorie, kcal or gram numbers in why, notes, ideas or recipes/.test(FOOD_RULES) && /Never call foods good, bad, healthy/.test(FOOD_RULES) && /halal/.test(FOOD_RULES));
  const est = parsePlate(JSON.stringify({ verdict: 'healthy', why: 'Balanced.', foods: [{ name: 'Rice', portion: 'a bowl', kcal: 260, protein_g: 5 }, { name: 'Chicken', kcal: -5, protein_g: 999 }, { name: 'Soup', kcal: 'lots' }], groups: {}, notes: ['About 600 kcal in total'], ideas: [] }), false)!;
  ok('plate: kcal and protein estimates per food are kept when sensible and dropped when not; calorie talk in notes is still removed', est.foods[0].kcal === 260 && est.foods[0].protein === 5 && est.foods[1].kcal === undefined && est.foods[1].protein === undefined && est.foods[2].kcal === undefined && !est.notes.some((n: string) => /kcal/i.test(n)));
  ok('built-in recipes are halal-friendly (no pork, no alcohol) and complete', RECIPES.length >= 6 && RECIPES.every((x) => x.ingredients.length && x.steps.length && !/\b(pork|bacon|ham|lard|wine|beer|rum)\b/i.test(JSON.stringify(x))));
  ok('the plate verdict (healthy / less healthy) and its reason reach the app', j.plate.verdict === 'less_healthy' && j.plate.why === 'Mostly rice, with no veg on the plate.');
  const P = (o: object) => parsePlate(JSON.stringify({ foods: [{ name: 'Rice' }], ...o }), false)!;
  ok('an invalid verdict is never passed on; it is worked out from the food groups instead', P({ verdict: 'terrible', groups: { protein: 'some', veg_fruit: 'some' } }).verdict === 'healthy' && P({ groups: { protein: 'plenty', veg_fruit: 'none' } }).verdict === 'less_healthy' && P({ groups: { protein: 'none', veg_fruit: 'some' } }).verdict === 'less_healthy');
  ok('no verdict when the groups are unknown or there is no food', P({ groups: {} }).verdict === null && parsePlate(JSON.stringify({ foods: [], verdict: 'healthy' }), false)!.verdict === null);
  ok('a reason with calorie talk or "skip" is dropped, the verdict stays', P({ verdict: 'less_healthy', why: 'About 900 calories, skip it.' }).why === null && P({ verdict: 'less_healthy', why: 'x' }).verdict === 'less_healthy');
  ok('the rules keep the verdict about the meal, never the person, and never a reason to skip a meal', /never the person/.test(FOOD_RULES) && /never a reason to skip a meal/.test(FOOD_RULES) && /"verdict":"healthy\|less_healthy"/.test(PLATE_FORMAT));
  ok('parseRecipes ignores garbage', parseRecipes('nothing', false) === null && parseRecipes(JSON.stringify({ recipes: 'x' }), false)!.length === 0);
  // Deployed: the login token is checked with Supabase Auth, never just decoded.
  const authEnv = { COACH_API_KEY: 'k', SUPABASE_URL: 'https://p.supabase.co', SUPABASE_ANON_KEY: 'anon' };
  let authCalls = 0;
  const authFetch = (valid: boolean) => (async (url: any, init: any) => {
    if (String(url).endsWith('/auth/v1/user')) { authCalls++; return valid && init.headers.apikey === 'anon' ? new Response(JSON.stringify({ id: 'real-user' }), { status: 200 }) : new Response('{}', { status: 401 }); }
    return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(good) }] }), { status: 200 });
  }) as typeof fetch;
  ok('deployed: a forged or expired token is refused (401) before any AI call', (await handle(req({ action: 'plate', image: IMG, mediaType: 'image/jpeg' }), authEnv, authFetch(false))).status === 401 && authCalls === 1);
  ok('deployed: a token Supabase Auth accepts gets through', (await handle(req({ action: 'plate', image: IMG, mediaType: 'image/jpeg' }), authEnv, authFetch(true))).status === 200 && authCalls === 2);
  ok('deployed: no token -> 401 without calling Auth', (await handle(new Request('http://x', { method: 'POST', body: '{}' }), authEnv, authFetch(true))).status === 401 && authCalls === 2);
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
