// Deletes the CALLING user's account and everything they own. Runs on the server with the admin key (never in the app).
// Deploy: npx supabase functions deploy delete-account   (JWT verification stays ON, so only a signed-in user can call it)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' };
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json', ...cors } });
  const url = Deno.env.get('SUPABASE_URL'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !service || !anon) return json(500, { error: 'not_configured' });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
  if (!token) return json(401, { error: 'not_signed_in' });
  const caller = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data, error } = await caller.auth.getUser(token);
  if (error || !data.user) return json(401, { error: 'not_signed_in' });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { error: delErr } = await admin.auth.admin.deleteUser(data.user.id);   // rows with "on delete cascade" go with it
  return delErr ? json(500, { error: 'delete_failed' }) : json(200, { ok: true });
});
