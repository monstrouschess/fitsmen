import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { ymd } from './daily';

/** The current local date. Re-checked every 30 s and whenever the app returns to the foreground, so it rolls over at
 *  midnight and follows time-zone or clock changes. Saved history is keyed by date and is never rewritten by this. */
export function useToday(): string {
  const [t, setT] = useState(() => ymd(Date.now()));
  useEffect(() => {
    const check = () => setT((prev) => { const n = ymd(Date.now()); return n === prev ? prev : n; });
    const i = setInterval(check, 30000);
    const s = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { clearInterval(i); s.remove(); };
  }, []);
  return t;
}
