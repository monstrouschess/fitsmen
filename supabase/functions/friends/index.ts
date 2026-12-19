// Friends Edge Function. Deploy: npx supabase functions deploy friends   (keep JWT verification ON)
// Needs the default secrets SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY (Supabase provides them).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handle, type Deps } from './handler.ts';

const env = Deno.env.toObject();
let deps: Deps | null = null;
if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_ANON_KEY) {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  deps = {
    userFromToken: async (token) => {
      const anon = createClient(env.SUPABASE_URL!, env.SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
      const { data, error } = await anon.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    rpc: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args);
      if (error) throw error;
      return data;
    },
  };
}
Deno.serve((req: Request) => handle(req, env, deps));
