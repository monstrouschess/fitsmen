import { requireOptionalNativeModule } from 'expo';

/**
 * Distraction Lock bridge. Restricting OTHER apps is impossible from JavaScript, so it needs a native module.
 * NO native module is included in this project. If one named "FitsmenFocusLock" is ever added (see README),
 * it is used. Until then this reports "unavailable" and never pretends to restrict anything.
 */
type Native = { requestAuthorization(): Promise<boolean>; activate(appIds: string[], endsAtMs: number): Promise<boolean>; release(): Promise<void> };
const native = requireOptionalNativeModule<Native>('FitsmenFocusLock');

export function capability(): { available: boolean; headline: string; detail: string } {
  if (native) return { available: true, headline: 'Native lock module found', detail: 'App restrictions are available on this build.' };
  return { available: false, headline: 'App restriction needs Android setup', detail: 'Android has no simple switch for blocking other apps. It needs a native module, Usage Access and overlay permissions. None of that is in this build, so no apps are restricted.' };
}
export async function activate(appIds: string[], endsAtMs: number): Promise<{ ok: boolean; reason?: string }> {
  if (!native) return { ok: false, reason: 'unavailable' };
  try {
    if (!(await native.requestAuthorization())) return { ok: false, reason: 'permission_denied' };
    return (await native.activate(appIds, endsAtMs)) ? { ok: true } : { ok: false, reason: 'failed' };
  } catch { return { ok: false, reason: 'failed' }; }
}
export async function release(): Promise<void> { try { await native?.release(); } catch {} }
