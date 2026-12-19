// fitsmen://invite/CODE links open Friends > Add a friend with the code filled in.
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { parseInvite } from './friendsLogic';

let pending: string | null = null;
const listeners = new Set<(c: string | null) => void>();
const set = (c: string | null) => { pending = c; listeners.forEach((l) => l(c)); };
const take = (url: string | null) => { if (!url || !/^fitsmen:\/\/invite\//i.test(url)) return; const c = parseInvite(url); if (c) set(c); };

/** Call once while the app is running; returns a cleanup function. */
export function startInviteLinks() {
  Linking.getInitialURL().then(take).catch(() => undefined);
  const sub = Linking.addEventListener('url', (e) => take(e.url));
  return () => sub.remove();
}
export function useInvite(): [string | null, () => void] {
  const [c, setC] = useState(pending);
  useEffect(() => { listeners.add(setC); return () => { listeners.delete(setC); }; }, []);
  return [c, () => set(null)];
}
