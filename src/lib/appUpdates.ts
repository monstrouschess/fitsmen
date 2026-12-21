// Over-the-air updates: new app code downloads by itself (from the project's GitHub Pages, see tools/ota/publish.mjs)
// and is used after a restart. Only for this exact build (runtime version); changes to native code still need an install.
// Loaded lazily so tests and the web preview (no native module) still run.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const U = (): any => { try { const m = require('expo-updates'); return m?.isEnabled ? m : null; } catch { return null; } };
const CHECK_EVERY_MS = 30 * 60_000;

/** "0.5.0, update 21 Dec 21:30" or "0.5.0 (built in)". */
export function versionLine(appVersion: string): string {
  const u = U(); if (!u || u.isEmbeddedLaunch !== false || !u.createdAt) return `${appVersion} (built in)`;
  const d = new Date(u.createdAt);
  return `${appVersion}, update ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

/** True once a newer update has downloaded and is waiting for a restart. Also checks again when you come back to the app. */
export function useUpdateReady(): [boolean, () => void] {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const u = U(); if (!u) return;
    let last = 0, alive = true;
    const check = async () => {
      if (Date.now() - last < CHECK_EVERY_MS) return; last = Date.now();
      try { const r = await u.checkForUpdateAsync(); if (r.isAvailable) { const f = await u.fetchUpdateAsync(); if (f.isNew && alive) setReady(true); } } catch { /* offline or no update server: try later */ }
    };
    check();
    const s = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { alive = false; s.remove(); };
  }, []);
  return [ready, () => { try { U()?.reloadAsync(); } catch { /* nothing to restart into */ } }];
}
