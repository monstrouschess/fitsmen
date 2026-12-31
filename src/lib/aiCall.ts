// One way to call the coach server function, used by the chat, plate scans, recipes and food estimates.
// Short dropouts are retried here, so "not reachable" only shows when it really is: a failed connection or a server hiccup
// gets a second and third try, and an expired login is renewed once.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { nextStep } from './aiRetry';

export type AiFail = { code: 'offline' | 'timeout' | 'server' | string; message: string };
export class AiCallError extends Error { constructor(public fail: AiFail) { super(fail.message || fail.code); } }
/** No new try after this long. */
export const LONG_MS = 25_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function once(body: Record<string, unknown>, timeoutMs: number): Promise<any> {
  let r: { data: any; error: any }; let timer: any;
  try { r = await Promise.race([supabase!.functions.invoke('coach', { body }), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('timeout')), timeoutMs); })]); }
  catch (e: any) { throw new AiCallError({ code: e?.message === 'timeout' ? 'timeout' : 'offline', message: '' }); }
  finally { clearTimeout(timer); }
  if (!r.error) return r.data;
  if (r.error instanceof FunctionsHttpError) {
    let j: any = null; try { j = await (r.error as any).context.json(); } catch { /* not JSON */ }
    throw new AiCallError({ code: typeof j?.error === 'string' ? j.error : 'server', message: typeof j?.message === 'string' ? j.message : '' });
  }
  throw new AiCallError({ code: r.error.name === 'FunctionsFetchError' ? 'offline' : 'server', message: '' });
}

export async function callAi(body: Record<string, unknown>, opts: { timeoutMs?: number; tries?: number } = {}): Promise<any> {
  if (!supabase) throw new AiCallError({ code: 'not_configured', message: '' });
  let renewed = false; const started = Date.now();
  for (let tries = 1; ; tries++) {
    try { return await once(body, opts.timeoutMs ?? 60_000); }
    catch (e) {
      if (!(e instanceof AiCallError)) throw e;
      const step = nextStep(e.fail.code, tries, renewed, opts.tries ?? 3);
      // The server already asked every AI it has. After a long wait an answer is owed, not another silent try.
      if (step === 'stop' || (step === 'retry' && Date.now() - started > LONG_MS)) throw e;
      if (step === 'renew') { renewed = true; try { await supabase.auth.refreshSession(); } catch { /* the next try says so */ } } else await wait(900 * tries);
    }
  }
}
