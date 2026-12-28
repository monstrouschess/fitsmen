// WEB DESIGN PREVIEW ONLY (FITSMEN_PREVIEW_FRIENDS=1). Never bundled for Android.
// A fake signed-in session so account-only screens (Friends) can be looked at. Every server call fails politely.
const session: any = { user: { id: '00000000-0000-0000-0000-0000000000a1', email: 'preview@example.invalid' }, access_token: 'preview' };
const fail = { data: null, error: { message: 'preview: no server' } };
const chain: any = new Proxy(() => chain, { get: (_t, k) => (k === 'then' ? (r: any) => r(fail) : chain), apply: () => chain });
export const supabase: any = {
  auth: {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  },
  from: () => chain,
  functions: { invoke: async () => ({ data: null, error: { name: 'FunctionsFetchError', message: 'preview' } }) },
};
export const savedSession = async () => session;
export const nextSession = (_e: string, a: any, b: any) => a ?? b;
