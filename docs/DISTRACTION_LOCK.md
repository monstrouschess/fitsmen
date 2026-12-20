# Distraction Lock: what Android really allows

**Update (2026-12-20, later):** the owner approved the permissions, so a real lock is now built: `modules/fitsmen-focus-lock` (Kotlin, **UsageStats + overlay** approach below). It needs Usage access and Display over other apps, which the user switches on in Android Settings from the Distraction Lock screen. It has been compiled into the release APK and tested on an Android emulator (results under "Testing" at the end). It has not yet been tried on a physical phone.

How it works: a foreground service (with a permanent notification) checks the app in front every 0.7 s. If it is one you chose, a full-screen lock screen covers it. Back goes to the home screen. The notification and the lock screen both offer an emergency release. At the end time the service stops itself, even if FITSMEN is closed. If Android kills the service, nothing stays locked (it fails open). Calls, emergency, contacts, Settings, the home screen and FITSMEN are never locked.

The original research follows.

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

The most realistic path is **UsageStats + overlay** with a foreground service, or **Do Not Disturb** as a gentler alternative. Either needs native Android code, a development build and testing on real phones. None of that was possible when this research was written (no Android SDK then; see the update at the top).

## Emulator test (2026-12-20)
Release APK on an Android 15 emulator (Pixel profile, x86_64), steps done by hand through adb:
- Both "Turn on" buttons open the right Android Settings page; after switching each on and coming back, the screen shows a green tick by itself.
- The app list shows the apps really installed on the phone.
- A 15-minute lock with Chrome chosen: the foreground service starts, and opening Chrome shows "Chrome is locked until ..." instead.
- Back and "Go to home screen" both go to the home screen. Opening Chrome again is blocked again.
- Calendar (not chosen) opens normally.
- "Emergency unlock" asks first, then ends the lock: the service stops and Chrome opens.
- The in-app "Emergency release" ends the lock straight away.
- With FITSMEN swiped away from Recents, the service keeps running and Chrome is still blocked.

- Second run: a 15-minute lock on the rebuilt APK ended by itself once its end time passed (the service stopped and Chrome opened normally). Tested by moving the emulator clock forward 16 minutes, since the lock compares against the wall clock; not by waiting.

Not checked on the emulator: the notification's Emergency release button and reboots.

## Testing (still to do on a phone)
1. Install the APK, open Profile > Distraction Lock, switch on both permissions.
2. Pick an app, start a 15-minute lock, open that app: the lock screen should appear within about a second.
3. Check: Back goes home; Emergency unlock works; the notification's Emergency release works; the phone app and Settings are never locked.
4. Close FITSMEN from recents: the lock should keep working and end by itself at the time shown.
5. Some phones (Xiaomi, Huawei, some Samsung battery modes) stop background services aggressively; if the lock stops early there, allow FITSMEN to run in the background in the phone's battery settings.
