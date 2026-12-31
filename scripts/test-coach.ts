import { handle, PERSONALITIES, setRetryMs } from '../supabase/functions/coach/handler';
import { buildContext, proposalIsApplicable, changedDays } from '../src/lib/coachLogic';
import { generate } from '../src/lib/plan';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); };
const jwt = (sub: string) => 'h.' + Buffer.from(JSON.stringify({ sub })).toString('base64url') + '.s';
let n = 0;
const call = async (body: any, env: any, f: any, user = `u${n++}`) =>
  handle(new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${jwt(user)}` }, body: JSON.stringify(body) }), env, f);
const base: any = { days: 5, restDays: [5, 6], duration: 40, equipment: ['Dumbbells'], experience: 'beginner', limitations: 'sore left knee', goals: ['Build strength'], customGoal: '', env: 'home', age: '25', heightCm: '', preferences: '', coach: 0, reminders: [null, null, null, null, null, null, null], programme: null, workouts: [], achievements: {} };
const data: any = { ...base, programme: generate(base) };
const ctx = buildContext(data);
const msgs = [{ role: 'user', content: 'Explain my programme' }];
const env = { COACH_API_KEY: 'secret-key-123' };
const reply = (text: string) => async () => new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: 200 });

(async () => {
  setRetryMs(0);
  // Missing credentials / auth
  let r = await call({ messages: msgs, context: ctx, personality: 0 }, {}, reply('x'));
  ok('missing key -> 503 not_configured, no fake reply', r.status === 503 && (await r.json()).error === 'not_configured');
  r = await call({ action: 'status' }, {}, reply('x')); ok('status reports configured=false', (await r.json()).configured === false);
  r = await call({ action: 'status' }, env, reply('x')); ok('status reports configured=true', (await r.json()).configured === true);
  r = await handle(new Request('http://x', { method: 'POST', body: '{}' }), env, reply('x')); ok('no login -> 401', r.status === 401);
  r = await call({ action: 'status' }, { COACH_PROVIDER: 'openai', COACH_API_KEY: 'k' }, reply('x')); ok('openai provider without base url/model -> not configured', (await r.json()).configured === false);

  // Normal chat + all four personalities change the system prompt
  const systems: string[] = [];
  for (let p = 0; p < 4; p++) {
    let captured = '';
    r = await call({ messages: msgs, context: ctx, personality: p }, env, async (_u: any, init: any) => { captured = JSON.parse(init.body).system; return reply('Hello there')(); });
    const j = await r.json(); systems.push(captured);
    ok(`personality ${p} (${PERSONALITIES[p].name}): reply ok and style in prompt`, r.status === 200 && j.reply === 'Hello there' && captured.includes(PERSONALITIES[p].style));
  }
  ok('all four system prompts are different', new Set(systems).size === 4);
  ok('prompt carries safety rules and saved limitations', systems[0].includes('Never encourage training through pain') && systems[0].includes('sore left knee') && systems[0].includes('not recorded yet'));
  ok('API key never appears in a response', !JSON.stringify(await (await call({ messages: msgs, context: ctx, personality: 0 }, env, reply('hi'))).json()).includes('secret-key'));

  // Message handling
  r = await call({ messages: [{ role: 'assistant', content: 'hi' }], context: ctx, personality: 0 }, env, reply('x')); ok('conversation ending with assistant rejected', r.status === 400);
  let sent: any[] = [];
  await call({ messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }], context: ctx, personality: 0 }, env, async (_u: any, i: any) => { sent = JSON.parse(i.body).messages; return reply('x')(); });
  ok('consecutive user messages are merged', sent.length === 1 && sent[0].content === 'a\nb');
  r = await call({ messages: msgs, context: { big: 'x'.repeat(31000) }, personality: 0 }, env, reply('x')); ok('oversized context rejected', r.status === 400);

  // Errors
  r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => { throw new TypeError('network down'); }); ok('network failure -> 502 network', r.status === 502 && (await r.json()).error === 'network');
  r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => new Response('{}', { status: 429 })); ok('provider 429 -> rate_limit', r.status === 429 && (await r.json()).error === 'rate_limit');
  r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => new Response('{}', { status: 500 })); ok('provider 500 -> provider_error', r.status === 502 && (await r.json()).error === 'provider_error');
  r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => new Response('{"content":[]}', { status: 200 })); ok('empty provider reply -> error, not blank message', r.status === 502);
  let last = 200; for (let i = 0; i < 41; i++) last = (await call({ messages: msgs, context: ctx, personality: 0 }, env, reply('x'), 'spammer')).status;
  ok('41st message in 10 min is rate limited', last === 429);
  r = await call({ messages: msgs, context: ctx, personality: 2 }, { COACH_PROVIDER: 'openai', COACH_API_KEY: 'k', COACH_BASE_URL: 'http://p/v1', COACH_MODEL: 'm' },
    async (u: any, i: any) => new Response(JSON.stringify({ choices: [{ message: { content: `via ${u}` } }] }), { status: 200 })); ok('openai-compatible provider works', (await r.json()).reply === 'via http://p/v1/chat/completions');

  // Gemini (Google free tier): only the key is needed
  const gem = { COACH_PROVIDER: 'gemini', COACH_API_KEY: 'gem-key' };
  r = await call({ action: 'status' }, gem, reply('x')); ok('gemini with only a key -> configured', (await r.json()).configured === true);
  r = await call({ action: 'status' }, { COACH_PROVIDER: 'gemini' }, reply('x')); ok('gemini without a key -> not configured', (await r.json()).configured === false);
  let gUrl = '', gInit: any = null;
  const gFetch = async (u: any, i: any) => { gUrl = u; gInit = i; return new Response(JSON.stringify({ choices: [{ message: { content: 'Good question.' } }] }), { status: 200 }); };
  r = await call({ messages: msgs, context: ctx, personality: 0 }, gem, gFetch);
  const gBody = JSON.parse(gInit.body);
  ok('gemini calls Google OpenAI-compatible endpoint', gUrl === 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' && (await r.json()).reply === 'Good question.');
  ok('gemini sends key as Bearer and default free model', gInit.headers.Authorization === 'Bearer gem-key' && gBody.model === 'gemini-helium');
  ok('gemini keeps thinking low with room for the reply', gBody.reasoning_effort === 'low' && gBody.max_tokens >= 2000);
  ok('gemini gets the system prompt as first message', gBody.messages[0].role === 'system' && gBody.messages[0].content.includes('Never encourage training through pain'));
  await call({ messages: msgs, context: ctx, personality: 0 }, { ...gem, COACH_MODEL: 'gemini-4-hydrogen' }, gFetch);
  ok('COACH_MODEL overrides the gemini model', JSON.parse(gInit.body).model === 'gemini-4-hydrogen');
  ok('plain openai provider sends no reasoning_effort', await (async () => { let b: any; await call({ messages: msgs, context: ctx, personality: 0 }, { COACH_PROVIDER: 'openai', COACH_API_KEY: 'k', COACH_BASE_URL: 'http://p/v1', COACH_MODEL: 'm' }, async (_u: any, i: any) => { b = JSON.parse(i.body); return gFetch('', i); }); return !('reasoning_effort' in b) && b.max_tokens === 900; })());
  // Free tiers are often "busy" (503 high demand, 429): the lighter fallback models are asked straight away; the main model gets up to 3 tries. Never for client errors.
  let calls = 0;
  r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => (++calls === 1 ? new Response('{"error":"overloaded"}', { status: 503 }) : reply('Back again')()));
  ok('a 503 from the AI is retried once and the reply gets through', r.status === 200 && (await r.json()).reply === 'Back again' && calls === 2);
  calls = 0; r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => { calls++; return new Response('{}', { status: 503 }); });
  ok('busy every time -> 3 tries, then one clear "busy" message', r.status === 502 && (await r.json()).message === 'The AI is busy right now. Try again in a moment.' && calls === 3);
  calls = 0; await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => { calls++; return new Response('{}', { status: 400 }); });
  ok('a bad request is not retried', calls === 1);
  calls = 0; await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => { calls++; return new Response('{}', { status: 429 }); });
  ok('a free-tier rate limit is retried like "busy"', calls === 3);
  { // Gemini: main model overloaded, the lighter fallback is asked straight away
    const models: string[] = [];
    const gr = await call({ messages: msgs, context: ctx, personality: 0 }, { COACH_PROVIDER: 'gemini', COACH_API_KEY: 'k' }, async (_u: any, i: any) => {
      const m = JSON.parse(i.body).model; models.push(m);
      return m === 'gemini-flash-latest' ? new Response(JSON.stringify({ choices: [{ message: { content: 'From the lighter model' } }] }), { status: 200 }) : new Response('{"error":{"code":503,"message":"high demand"}}', { status: 503 });
    });
    ok('Gemini overloaded: falls back to a lighter model and the reply gets through', gr.status === 200 && (await gr.json()).reply === 'From the lighter model' && models.length === 2 && models[1] === 'gemini-flash-latest');
  }
  calls = 0; r = await call({ messages: msgs, context: ctx, personality: 0 }, env, async () => (++calls === 1 ? new Response('{"content":[]}', { status: 200 }) : reply('Second try')()));
  ok('an empty AI reply is retried once', (await r.json()).reply === 'Second try' && calls === 2);
  ok('every personality is told: professional, no slang or emojis', systems.every((s) => s.includes('no slang') && s.includes('no emojis')));

  // Programme-change proposals
  const days = data.programme.days.map((d: any) => d && { title: d.title, items: [{ id: 'squat', sets: 2, reps: 10 }] });
  const good = 'Lighter week.\n```proposal\n' + JSON.stringify({ summary: 'Lighter week', reason: 'You said you are tired', days }) + '\n```';
  let j: any = await (await call({ messages: msgs, context: ctx, personality: 0 }, env, reply(good))).json();
  ok('valid proposal parsed and stripped from text', !!j.proposal && !j.reply.includes('proposal') && j.proposalInvalid === false);
  const bad = (mut: (d: any[]) => void, text = 'x') => { const d = JSON.parse(JSON.stringify(days)); mut(d); return `${text}\n\`\`\`proposal\n${JSON.stringify({ summary: 's', reason: 'r', days: d })}\n\`\`\``; };
  for (const [name, mut] of [['unknown exercise id', (d: any[]) => { d[0].items[0].id = 'hack'; }], ['rest day given a workout', (d: any[]) => { d[5] = d[0]; }], ['workout day made rest', (d: any[]) => { d[0] = null; }],
    ['absurd reps', (d: any[]) => { d[0].items[0].reps = 500; }], ['reps on timed exercise', (d: any[]) => { d[0].items[0] = { id: 'plank', sets: 2, reps: 10 }; }]] as any) {
    j = await (await call({ messages: msgs, context: ctx, personality: 0 }, env, reply(bad(mut)))).json();
    ok(`invalid proposal dropped: ${name}`, j.proposal === null && j.proposalInvalid === true);
  }

  // Client: context honesty and approval safety
  ok('context marks workouts/PRs as not recorded', ctx.history.completedWorkouts === 'not recorded yet' && ctx.history.personalRecords === 'not recorded yet');
  ok('context has no secrets and respects equipment', !JSON.stringify(ctx).includes('key') && !ctx.allowedExercises.some((e: any) => e.id === 'pullup') && ctx.allowedExercises.some((e: any) => e.id === 'dbpress'));
  ok('empty profile -> "no approved programme yet"', buildContext({ ...base, programme: null }).programme === 'no approved programme yet');
  const prop: any = { summary: 's', reason: 'r', days, status: 'pending' };
  ok('proposal applicable to matching schedule', proposalIsApplicable(prop, data));
  ok('proposal rejected after schedule changed', !proposalIsApplicable(prop, { ...data, restDays: [0, 1] }));
  ok('changedDays lists only changed days, applying nothing', changedDays(prop, data).length === 5 && data.programme.days[0].items.length > 1);
  console.log(`\n${pass} passed, ${fail} failed`); if (fail) throw new Error('tests failed');
})();
