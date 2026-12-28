// When a failed AI call is worth another try. Pure, so it can be tested.
/** Codes worth another try. Everything else (no key, not food, too many messages) is a real answer. */
export const RETRY_CODES = new Set(['offline', 'server', 'network', 'provider_error']);
/** What to do after a failed try: again after a pause, renew the login first, or stop. */
export function nextStep(code: string, tries: number, renewed: boolean, max = 3): 'retry' | 'renew' | 'stop' {
  if (code === 'not_signed_in') return renewed ? 'stop' : 'renew';
  return RETRY_CODES.has(code) && tries < max ? 'retry' : 'stop';
}
