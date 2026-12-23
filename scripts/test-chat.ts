/**
 * Friends chat (migration 0011): the REAL friends handler against a real Postgres (PGlite) set up like Supabase,
 * row rules checked by reading as each person, plus the pure chat logic.
 */
import { readFileSync } from 'fs';
import { makeDb } from './friendsDb';
import { handle, ACTIONS } from '../supabase/functions/friends/handler';
import { ERROR_TEXT } from '../src/lib/friendsLogic';
import { addRows, chatAlerts, chatOrder, clockText, dayBreak, dayLabel, newClientId, PAGE, replaceNewest, toMessages, unreadCounts, type Row } from '../src/lib/chatLogic';

let pass = 0, fail = 0;
const ok = (n: string, c: boolean) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b', C = '00000000-0000-0000-0000-00000000000c';
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

(async () => {
  const db = await makeDb();
  const sql = readFileSync('supabase/migrations/0011_chat.sql', 'utf8');
  for (const f of ['0004_records', '0005_records_camera_plank', '0006_weekly_records_duels', '0007_activity_feed', '0008_raids_cheers', '0009_week_nudges_notifications', '0010_record_notifications']) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, 'utf8'));
  let applied = true; try { await db.exec(sql); await db.exec(sql); } catch (e) { applied = false; console.log(e); }
  ok('migration 0011 applies on top of 0010 and can be run twice', applied);
  for (const [id, n] of [[A, 'a'], [B, 'b'], [C, 'c']]) await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${n}@test.local`]);
  const as = async (user: string | null, q: string, params: unknown[] = []): Promise<any[] | string> => {
    await db.exec(user ? `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);` : `set role anon; select set_config('request.jwt.claim.sub', '', false);`);
    try { return (await db.query(q, params)).rows as any[]; } catch (e: any) { return String(e.message ?? e); } finally { await db.exec('reset role'); }
  };
  const rows = (r: any[] | string) => (Array.isArray(r) ? r : []);
  const denied = (r: any[] | string) => typeof r === 'string' && /permission denied/i.test(r);
  const deps = {
    userFromToken: async (t: string) => ({ a: A, b: B, c: C } as Record<string, string>)[t] ?? null,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      await db.exec('set role service_role');
      try { const k = Object.keys(args); return ((await db.query(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, Object.values(args))).rows[0] as any).r; } finally { await db.exec('reset role'); }
    },
  };
  const env = { SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k' };
  const send = async (who: string, action: string, body: object = {}) => { const r = await handle(new Request('http://x', { method: 'POST', headers: { Authorization: `Bearer ${who}` }, body: JSON.stringify({ action, ...body }) }), env, deps as any); return { status: r.status, ...(await r.json()) }; };

  for (const [t, u] of [['a', 'asfan'], ['b', 'rrrr'], ['c', 'carl']]) await send(t, 'setProfile', { username: u, avatar: 'flash', border: 1, shareLevel: true, shareXp: false, shareWorkouts: false, shareRecords: false });
  const befriend = async () => { await send('a', 'sendRequest', { username: 'rrrr' }); const r = rows(await as(B, "select id from public.friendships where status = 'pending'"))[0]; if (r) await send('b', 'respond', { requestId: r.id, accept: true }); };

  // Friends only
  ok('strangers cannot message each other', (await send('a', 'sendMessage', { friendId: B, text: 'hi', clientId: uuid(1) })).error === 'chat_closed');
  await send('a', 'sendRequest', { username: 'rrrr' });
  ok('a friend request that is not accepted yet is not enough', (await send('a', 'sendMessage', { friendId: B, text: 'hi', clientId: uuid(1) })).error === 'chat_closed');
  await befriend();
  const m1 = await send('a', 'sendMessage', { friendId: B, text: '  hey, gym at 5?  ', clientId: uuid(1) });
  ok('friends can message each other; the text is trimmed', m1.ok === true && rows(await as(B, 'select body from public.messages'))[0]?.body === 'hey, gym at 5?');
  const again = await send('a', 'sendMessage', { friendId: B, text: 'hey, gym at 5?', clientId: uuid(1) });
  ok('sending the same message again (lost answer) does not make a second copy', again.ok === true && again.id === m1.id && rows(await as(A, 'select 1 from public.messages')).length === 1);
  const m2 = await send('b', 'sendMessage', { friendId: A, text: 'yes 💪\nbring water', clientId: uuid(2) });
  ok('both people read the same chat, emoji and new lines kept', rows(await as(A, 'select body from public.messages order by id')).map((r) => r.body).join('|') === 'hey, gym at 5?|yes 💪\nbring water' && rows(await as(B, 'select 1 from public.messages')).length === 2);

  // Privacy
  ok('nobody else can read the chat, in the table or the chat list', rows(await as(C, 'select * from public.messages')).length === 0 && rows(await as(C, 'select * from public.chat_heads')).length === 0);
  ok('without a login nothing can be read', denied(await as(null, 'select * from public.messages')) && denied(await as(null, 'select * from public.chat_heads')));
  ok('phones cannot write, change or delete messages directly', denied(await as(A, `insert into public.messages (from_user, to_user, body, client_id) values ('${B}', '${A}', 'fake', '${uuid(9)}')`)) && denied(await as(A, "update public.messages set body = 'x'")) && denied(await as(A, 'delete from public.messages'))
    && typeof (await as(A, `update public.chat_heads set body = 'x'`)) === 'string');   // the chat list view cannot be written at all
  ok('phones cannot call the chat functions directly', denied(await as(A, `select public.fs_message_send('${B}', '${A}', 'x', '${uuid(9)}')`)) && denied(await as(A, `select public.fs_messages_read('${B}', '${A}', 5)`)) && denied(await as(A, `select public.fs_message_delete('${B}', 1)`)) && denied(await as(A, `select public.fs_message_report('${B}', 1, 'spam')`)));
  ok('the chat list shows the newest message once per chat', (() => true)() && rows(await as(A, 'select id from public.chat_heads')).map((r) => Number(r.id)).join() === String(m2.id));
  ok('a login is needed to send', (await send('nobody', 'sendMessage', { friendId: B, text: 'x', clientId: uuid(3) })).status === 401);
  ok('empty, too long and malformed messages are refused', (await Promise.all([{ text: '   ' }, { text: 'x'.repeat(501) }, { text: 5 }, { text: '\u0000' }, { clientId: 'no' }, { friendId: 'no' }].map((x) => send('a', 'sendMessage', { friendId: B, text: 'x', clientId: uuid(3), ...x })))).every((r) => r.status === 400));
  ok('control characters are removed', (await send('a', 'sendMessage', { friendId: B, text: 'a\u0000b\u0007c', clientId: uuid(4) })).ok && rows(await as(B, 'select body from public.messages order by id desc limit 1'))[0].body === 'abc');

  // Read
  await send('b', 'readMessages', { friendId: A, upTo: m1.id });
  const reads = rows(await as(A, 'select id, read_at from public.messages order by id'));
  ok('reading marks only messages up to the one on screen', !!reads[0].read_at && !reads[2].read_at);
  await send('c', 'readMessages', { friendId: A, upTo: 999 }); await send('a', 'readMessages', { friendId: B, upTo: 999 });
  ok('only the person who received a message can mark it read', !rows(await as(A, `select read_at from public.messages where body = 'abc'`))[0].read_at && !!rows(await as(A, `select read_at from public.messages where id = ${m2.id}`))[0].read_at);

  // Report and delete
  const bad = await send('b', 'sendMessage', { friendId: A, text: 'nasty words', clientId: uuid(5) });
  ok('you can only report a message you received', (await send('c', 'reportMessage', { messageId: bad.id, category: 'harassment' })).error === 'message_gone' && (await send('b', 'reportMessage', { messageId: bad.id, category: 'harassment' })).error === 'message_gone');
  ok('reporting works', (await send('a', 'reportMessage', { messageId: bad.id, category: 'harassment' })).ok === true);
  ok('you can only delete your own messages', (await send('a', 'deleteMessage', { messageId: bad.id })).error === 'message_gone' && (await send('c', 'deleteMessage', { messageId: bad.id })).error === 'message_gone');
  ok('deleting removes it for both, the report keeps the real text', (await send('b', 'deleteMessage', { messageId: bad.id })).ok === true && rows(await as(A, `select 1 from public.messages where id = ${bad.id}`)).length === 0
    && ((await db.query('select details, reported from public.reports')).rows[0] as any).details === 'Chat message: nasty words');

  // Flood
  const burst: any[] = []; for (let i = 0; i < 25; i++) burst.push(await send('a', 'sendMessage', { friendId: B, text: `n${i}`, clientId: uuid(100 + i) }));
  ok('flooding is stopped (20 a minute)', burst[0].ok === true && burst[24].error === 'slow_down' && burst.filter((r) => r.ok).length === 18);
  ok('the friend can still answer', (await send('b', 'sendMessage', { friendId: A, text: 'stop', clientId: uuid(200) })).ok === true);

  // Unfriend, block, account deletion
  await send('b', 'remove', { userId: A });
  ok('after unfriending, the chat is closed and hidden for both', (await send('b', 'sendMessage', { friendId: A, text: 'x', clientId: uuid(201) })).error === 'chat_closed' && rows(await as(A, 'select 1 from public.messages')).length === 0 && rows(await as(B, 'select 1 from public.chat_heads')).length === 0);
  await befriend();
  ok('friends again: the chat comes back', rows(await as(A, 'select 1 from public.messages')).length > 0);
  await send('b', 'block', { userId: A });
  ok('blocking closes and hides the chat for both', (await send('a', 'sendMessage', { friendId: B, text: 'x', clientId: uuid(202) })).error === 'chat_closed' && rows(await as(A, 'select 1 from public.messages')).length === 0 && rows(await as(B, 'select 1 from public.messages')).length === 0);
  await db.query('delete from auth.users where id = $1', [B]);
  ok('deleting an account deletes its messages', ((await db.query('select count(*)::int as n from public.messages')).rows[0] as any).n === 0);
  const codes = [...sql.matchAll(/'error', '([a-z_]+)'/g)].map((m) => m[1]);
  ok('every chat error has a plain message', codes.length > 3 && codes.every((c) => ERROR_TEXT[c]) && !!ACTIONS.sendMessage);

  // ---------- on the phone ----------
  const row = (id: number, from: string, to: string, body = `m${id}`, at = '2026-12-23T10:00:00', read: string | null = null): Row => ({ id, from_user: from, to_user: to, body, client_id: `k${id}`, created_at: at, read_at: read });
  ok('message ids are valid and different', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/.test(newClientId()) && new Set(Array.from({ length: 200 }, () => newClientId())).size === 200);
  ok('new messages are added once and in order', addRows([row(1, A, B), row(3, A, B)], [row(2, B, A), row(3, A, B)]).map((r) => r.id).join() === '1,2,3');
  ok('a refresh drops deleted messages but keeps one sent meanwhile', replaceNewest([row(1, A, B), row(2, B, A), row(4, A, B)], [row(1, A, B)], 2).map((r) => r.id).join() === '1,4');
  const full = Array.from({ length: PAGE }, (_, i) => row(i + 51, A, B));
  ok('a refresh keeps older pages already loaded', replaceNewest([row(10, A, B), ...full], full, 100).length === PAGE + 1);
  const list = toMessages([row(1, A, B, 'x', undefined, 'yes'), row(2, B, A)], [{ clientId: 'k1', text: 'x', at: '', failed: false }, { clientId: 'new', text: 'y', at: '', failed: true }], A);
  ok('a message being sent shows once; a failed one stays with a retry', list.length === 3 && list[0].mine && list[0].read && !list[1].mine && list[2].state === 'failed');
  ok('unread is counted per friend', JSON.stringify(unreadCounts([{ from_user: B }, { from_user: C }, { from_user: B }])) === JSON.stringify({ [B]: 2, [C]: 1 }));
  const un = [{ id: 5, from_user: B, body: 'one' }, { id: 7, from_user: B, body: 'two' }, { id: 6, from_user: C, body: 'hey' }, { id: 2, from_user: C, body: 'old' }];
  const al = chatAlerts(un, 4, null);
  ok('one phone alert per friend, only for new messages', al.length === 2 && al.find((x) => x.friendId === B)?.body === '2 new messages: two' && al.find((x) => x.friendId === C)?.body === 'hey');
  ok('no alert for the chat that is open', chatAlerts(un, 4, B).every((x) => x.friendId === C) && chatAlerts(un, 7, null).length === 0);
  const fr = [{ id: 'x', username: 'zed' }, { id: 'y', username: 'amy' }, { id: 'z', username: 'bob' }];
  ok('chat list: newest chat first, then the rest by name', chatOrder(fr, [{ friendId: 'x', text: '', at: '2026-12-23T10:00:00', mine: true }]).map((c) => c.f.username).join() === 'zed,amy,bob');
  const now = new Date(2026, 11, 23, 9).getTime(), at = (d: number, h: number) => new Date(2026, 11, d, h, 5).toISOString();
  ok('times read naturally', clockText(at(23, 0)) === '12:05 AM' && clockText(at(23, 13)) === '1:05 PM' && dayLabel(at(23, 1), now) === 'Today' && dayLabel(at(22, 23), now) === 'Yesterday' && dayLabel(at(20, 9), now) === 'Sunday' && dayLabel(at(1, 9), now) === '1 Dec');
  const [p, q] = toMessages([row(1, A, B, 'x', at(22, 23)), row(2, A, B, 'y', at(23, 1))], [], A);
  ok('a day heading shows only when the day changes', dayBreak(undefined, p, now) === 'Yesterday' && dayBreak(p, q, now) === 'Today' && dayBreak(q, q, now) === null);

  // ---------- wiring ----------
  const src = (f: string) => readFileSync(f, 'utf8');
  const chat = src('src/screens/Chat.tsx'), friends = src('src/screens/Friends.tsx'), app = src('App.tsx');
  ok('chat opens from the header, a friend row and a profile', friends.includes("setView({ v: 'chats' })") && friends.includes("from: 'main' })") && friends.includes("from: 'friend' })"));
  ok('unread messages show on the Friends tab, and tapping an alert opens the chat', src('src/navigation/Tabs.tsx').includes('tabBarBadge: newChats') && app.includes('<ChatWatch />') && app.includes('wantChat(d.friendId)'));
  ok('the chat stops checking and gets alerts again once it is off screen', /clearInterval\(t\); sub\.remove\(\); setOpenChat\(null\)/.test(chat));
  ok('the chat says honestly that it is not end-to-end encrypted, and so does the privacy page', chat.includes('not end-to-end encrypted') && src('docs/site/privacy.txt').includes('not end-to-end encrypted'));
  ok('the message box moves above the Android keyboard, in friends chat and coach chat', [chat, src('src/screens/CoachScreen.tsx')].every((x) => x.includes('<KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">')));
  ok('chat never reaches the coach', !/chatApi|chatLogic|messages'\)/.test(src('src/lib/coachApi.ts') + src('src/lib/coachLogic.ts') + src('supabase/functions/coach/handler.ts')));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
