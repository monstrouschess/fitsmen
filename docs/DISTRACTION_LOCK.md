# Distraction Lock: what Android really allows

**Decision (2026-12-20):** FITSMEN keeps the honest, labelled **focus countdown** (snooze timer with a clear "this does not block apps" note). No real app blocking was built. This page explains why and what it would take.

`src/lib/focusLock.ts` already detects a native module called `FitsmenFocusLock` (`requestAuthorization()`, `activate(appIds, endsAtMs)`, `release()`). If one is added later, the app will use it automatically; until then it says plainly that nothing is blocked.

## The options

| Approach | Can it block other apps? | What it needs | Why not now |
|---|---|---|---|
| **UsageStatsManager + overlay** | Partly: detects which app is in front (polling) and draws a full-screen cover over it | `PACKAGE_USAGE_STATS` (user grants it in Settings > Usage access) **and** `SYSTEM_ALERT_WINDOW` (draw over other apps) | FITSMEN deliberately blocks `SYSTEM_ALERT_WINDOW` today. Detection lags (polling), the overlay can be dismissed with Back/Home on some phones, and Android kills background services, so the lock would silently stop. Not reliable enough to call a "lock". |
| **AccessibilityService** | Yes, most reliably: sees app switches instantly and can send the user Home | User enables it in Settings > Accessibility; a very powerful permission (can read the screen) | Google Play forbids using it for this outside real accessibility needs. FITSMEN is sideloaded, so policy is less of a barrier, but asking teenagers to grant a screen-reading permission to a fitness app is a privacy step we should not take lightly. |
| **Digital Wellbeing / Focus mode** | Yes, it is Android's own app timer and focus mode | Nothing for the user | There is **no public API**. Apps cannot start Focus mode or set app timers. The best we can do is a button that opens the Digital Wellbeing settings page. |
| **Device owner / lock task (kiosk mode)** | Yes, completely | The phone must be provisioned with FITSMEN as device owner (factory reset or `adb dpm set-device-owner`) | Wipes or takes over the phone. Not appropriate for a personal fitness app. |
| **Do Not Disturb** (`NotificationManager.setInterruptionFilter`) | No, but it silences notifications during the countdown | `ACCESS_NOTIFICATION_POLICY` (user grants it once) | Possible and honest ("silences notifications", not "blocks apps"). Needs a small native module and a dev build to test, so it is the most realistic next step. |

## If a real lock is built later

It would have to:
1. Ask for explicit confirmation every time, showing which apps and until when.
2. Never block the phone dialer, emergency calls, Settings, or the launcher.
3. Release itself at `endsAtMs` even if FITSMEN is closed (an exact alarm or a foreground service with its own timer).
4. Always offer an emergency release that works immediately.
5. Explain clearly what is and is not blocked.

The most realistic path is **UsageStats + overlay** with a foreground service, or **Do Not Disturb** as a gentler alternative. Either needs native Android code, a development build and testing on real phones. None of that was possible in the authoring environment (no Android SDK).
