# FITSMEN

Personal fitness app (React Native + Expo + TypeScript). No ads, subscriptions, paywalls or paid features, ever.

## Install FITSMEN on your phone (Android)
1. On your Android phone, open **https://github.com/monstrouschess/fitsmen/releases/latest/download/FITSMEN.apk** in Chrome. The download starts straight away (about 120 MB, so Wi-Fi is best).
2. When it finishes, tap **Open** (or find FITSMEN.apk in Downloads).
3. If Android says it can't install apps from Chrome: tap **Settings**, switch on **Allow from this source**, go back, and tap **Install**.
4. If Play Protect warns about an unknown app, tap **More details**, then **Install anyway**. This is a test build shared between friends, not a Play Store app.
5. Open FITSMEN, tap **Continue with Google** (or sign up with email), and go through the short setup.
6. For the bedtime lock and Distraction Lock, the app asks you to switch on **Usage access** and **Display over other apps** for FITSMEN. Without them nothing gets locked.

To update later, open the same link again and install over the top. Your account and data stay.
iPhones are not supported.

## Platform: Android only
FITSMEN targets Android phones only. iOS code, Apple entitlements and TestFlight are no longer part of the plan.

## Run it on your Android phone
Camera counting uses native code, so Expo Go can run everything EXCEPT camera counting (Train shows "not in this build" and manual counting still works). For camera counting you need a **development build**:
1. `npm install`, then `npm run model` (downloads the 5 MB pose model into `assets/models/`; needs internet).
2. Option A, build on your computer: install Android Studio (gives you the Android SDK and Java 17), turn on USB debugging on the phone, plug it in, then `npx expo run:android --device`. The first build takes a while.
3. Option B, build in the cloud: `npx eas-cli login`, then `npx eas-cli build --profile development --platform android`. Download and install the APK on the phone (free EAS accounts have a monthly build limit and a queue). Then run `npx expo start --dev-client` and open the app.
4. Later runs: `npx expo start --dev-client`.
Without Supabase the app runs in **local mode** ("Continue without an account"). Data stays on the phone.

## Publishing (first time): APK on GitHub first, Play Store later
Nothing has been published. These are the steps; the ones that need your accounts are yours to run.

**Recommended path:** build an APK in the cloud with EAS, share it as a GitHub Release, let friends install it. Move to Google Play once it has been used on real phones.

### 1. Build an installable APK (cloud, no Android Studio needed)
1. `npm install`, then `npm run model` (pose model for camera counting; without it the app still works, camera counting does not).
2. Make a free Expo account at expo.dev, then `npx eas-cli login`.
3. `npx eas-cli init` once. It links this folder to an EAS project and writes the project id into `app.json`. Commit that change.
4. **Supabase values for cloud builds.** `.env` is git-ignored, so EAS never sees it. Without this step the APK runs in local mode only. Set them once per environment (the anon key is public by design; never the service_role key):
   `npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value https://YOUR-PROJECT.supabase.co --visibility plaintext`
   `npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value YOUR-ANON-KEY --visibility plaintext`
   Repeat with `--environment production` for store builds.
5. `npx eas-cli build --profile preview --platform android`. When it finishes, EAS prints a link and a QR code for the `.apk`.
   EAS creates and stores the signing key on the first build. **Keep it.** Updates only install over the old app if they are signed with the same key (`npx eas-cli credentials` lets you download a backup).

### 2. Put it on a phone
- **Direct:** open the EAS link on the phone, download, tap the file. Android asks once to allow installs from that app (Chrome or Files): allow it, install, then you can switch it off again.
- **USB:** enable Developer options and USB debugging on the phone, then `adb install fitsmen.apk` (adb comes with Android Studio or the Android platform-tools).
- Play Protect may warn that the app is from an unknown developer. That is normal for apps outside the Play Store.

### 3. Share with friends (GitHub Releases)
1. Push this repo to GitHub (it can stay private; releases on a private repo are only visible to people you add, so use a public repo or a separate public "releases" repo if friends should download freely).
2. GitHub > Releases > Draft a new release > tag `v0.1.0` > attach the `.apk` > Publish.
3. Send friends the release link. For each update: raise `version` in `app.json` (versionCode is raised automatically by the production profile; for preview builds raise `android.versionCode` by hand), build again, publish a new release. Friends install the new APK over the old one and keep their data.

### 4. Google Play (later)
- One-time $25 developer registration. New personal accounts must run a **closed test with at least 12 testers for 14 days** before they can publish to production. Check the current rules in Play Console before you pay; they change.
- You need a privacy policy URL, the Data safety form, a content rating, and the target audience. Because FITSMEN is meant for teenagers too, Google applies stricter policies to apps whose audience includes under-18s.
- Build the store bundle: `npx eas-cli build --profile production --platform android` (makes an `.aab`), then upload it in Play Console or use `npx eas-cli submit --platform android`.

### Building on your own computer instead (this is how the test APK was made)
A test APK built this way is in `release/FITSMEN-0.1.0-test.apk` (git-ignored). It is signed with the debug key, so it is fine for testing and for friends, but a Play Store build needs your own release key (EAS makes one for you, see above).

Needs Java 17 and the Android SDK (Android Studio installs both; the command-line tools are enough).
1. `npx expo prebuild --platform android` once (creates the git-ignored `android/` folder).
2. **The SDK path must not contain spaces.** The C++ build fails with link errors if it does (for example under `C:\Users\Your Name\...`). Make a junction such as `mklink /J D:\fitsmen-build\sdk "C:\Users\<you>\Android\sdk"`, put `sdk.dir=D:/fitsmen-build/sdk` in `android/local.properties`, and set `ANDROID_HOME` to the same path.
3. If Gradle says "Unable to establish loopback connection", point the temp folder at a short path without spaces: set `TMP` and `TEMP` to `D:\fitsmen-build\tmp`, and `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=D:/fitsmen-build/tmp -Djava.io.tmpdir=D:/fitsmen-build/tmp`.
4. In `android/`: `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64` (arm64 for phones, x86_64 for the emulator). The first build takes a long time; after a JS-only change it takes about two minutes.
5. The APK lands in `android/app/build/outputs/apk/release/app-release.apk`. Install it with `adb install -r <file>`.
`patches/` holds one small CMake patch for react-native-worklets-core, applied by `patch-package` after `npm install`.

### Design preview in a browser (development only)
`npm run preview:web` renders the screens in a browser so layout can be checked quickly. It is a design tool, not a supported platform: camera counting, notifications and speech do nothing there. `app.config.js`, `metro.config.js` and `tools/web-preview/` exist only for this.

### App icon and splash
`node tools/make-icons.js` regenerates `assets/icon.png`, the adaptive icon layers and `assets/splash-icon.png`.

## Supabase (needed for real accounts, cloud sync, the coach and Friends)
1. Make a free project at supabase.com.
2. SQL Editor > New query > paste each file in `supabase/migrations/` **in order** (`0001_profiles.sql`, `0002_social.sql`, then `0003_leaderboard.sql`) > Run. They are safe to run again. (`supabase/schema.sql` is the old single file and equals 0001.)
3. Project Settings > API: copy the Project URL and the `anon public` key.
4. Copy `.env.example` to `.env`, paste both values, then restart `npx expo start`.
5. Password reset uses a 6-digit code: Authentication > Email Templates > "Reset Password", and add `{{ .Token }}` to the email body.
Never put the `service_role` key in the app. Only the anon key is used.

## Status key
DONE = works. UNTESTED = written, type-checked, not yet run on a phone. DEMO = sample data. CREDS = needs accounts/keys. NATIVE = needs permissions or a dev build. TODO = not built.

| Feature | Status |
|---|---|
| Install and type check | DONE |
| Theme, tabs | DONE |
| Home (real name, level, today's workout, recent activity) and Progress (real data only) | Logic TESTED, screens UNTESTED on a phone. No sample data remains in the app |
| Train: workout player (manual counting), plays today's programme | Works. Now saves every finished or ended-early workout (UI UNTESTED on a phone) |
| Sign up, log in, log out, forgot/reset password, session persistence | UNTESTED, CREDS (shows a warning and stays disabled until Supabase is set up) |
| Local mode (no account) | Works on an Android emulator (release APK) |
| 8-step onboarding with progress bar | Works on an Android emulator. The emulator run found and fixed a bug where "Approve and activate" did nothing |
| Training days 5/6/7 + up to 2 preferred rest days (logic) | DONE (logic tested; 7 days = Sunday recovery session) |
| Quick draft programme (rule-based, NOT AI) with review and approve | Logic TESTED; review and approve work on an Android emulator |
| Manual programme builder (exercises, sets, reps, seconds) | UNTESTED |
| AI programme builder | TODO (CREDS). Shown as "Not connected" |
| Per-day reminder times, rest days excluded, at least one workout day | UNTESTED |
| Scheduling real notifications | UNTESTED, NATIVE (may need a development build; Expo Go can limit notifications) |
| Workout notifications: one weekly reminder per workout day at its own time, none on rest days, no duplicates, permission handling, time-zone resync | Logic TESTED (44 tests with a fake notification system). Real delivery UNTESTED on a phone |
| Full-screen reminder (rotating messages, glow), Start Workout, Snooze 5/10, confirmation, cancel | Logic TESTED. Screens UNTESTED on a phone |
| Snooze countdown that survives closing the app/restart (recovers from saved end time, return notification) | Logic TESTED. Real behaviour UNTESTED on a phone |
| Start Workout from the reminder opens Train and begins the session, never touches the lock | Logic TESTED, UI UNTESTED |
| Distraction Lock app selection, on/off, emergency release | Works on an Android emulator (installed-app list, permissions, countdown, release) |
| **Actually restricting other apps** | **Built (native Kotlin module, needs Usage access + Display over other apps). Works on an Android emulator: chosen apps show the lock screen, other apps open normally, survives swiping FITSMEN away. NOT yet tried on a physical phone.** See `docs/DISTRACTION_LOCK.md` |
| Persistence: username, avatar, border, coach, answers, schedule, reminders, programme | UNTESTED (AsyncStorage) |
| Cloud sync of that data | UNTESTED, CREDS |
| Coach chat screen (history, new chat, typing indicator, starter questions, errors, retry) | UNTESTED on a phone, type-checked |
| Coach server function (key stays on server, rate limit, validation, provider-independent) | Logic TESTED (33 automated tests with a mock AI). NOT tested against a real AI provider |
| Four personalities change the system prompt | TESTED (prompt differs per personality). Reply tone not yet judged with a real AI |
| Coach sees saved profile, programme, schedule | TESTED (context builder). Completed workouts and PRs are sent as "not recorded yet" because they are not saved anywhere yet |
| Programme-change proposals: validated on server and again on the phone, applied only on "Approve change" | TESTED (logic). Approve button UI UNTESTED |
| Coach with no key / not logged in / no Supabase | Shows "Not connected" with the reason. No fake replies |
| Save completed/partial workouts (date, name, exercises, sets, reps/seconds, duration, XP), no duplicates | TESTED (logic) |
| XP, levels, ranks, level-up and achievement popups after a workout | XP/level/achievement logic TESTED. Animation and popups UNTESTED on a phone |
| Progress: level bar, weekly bars, stats, 8-week consistency, calendar, best sets, achievements, history list and detail, empty states | Calculations TESTED. Layout UNTESTED on a phone |
| Coach sees real workout history, XP, level, achievements | TESTED (context + server prompt with a mock AI). Not tried with a real AI |
| Camera rep counting: push-ups, squats, sit-ups (engine, permission flow, pause/exit/manual, Train integration, saved source) | Engine and flow logic TESTED (41 tests with synthetic poses). Camera, model and Gradle build UNTESTED on a phone |
| Exercise library (search, category + equipment filters, cards) reachable from Train | Search/filter/navigation logic TESTED (51 tests). Screens UNTESTED on a phone |
| Exercise detail screens (description, equipment, steps, muscles, mistakes, tips, safety note, video) for all 11 exercises | Content and consistency TESTED. Screens UNTESTED on a phone |
| Demonstration videos: 11 original animated guides (silent, looping, play/pause/replay, loading + error + placeholder states) | Video FILES verified (H.264, silent, small). PLAYBACK UNTESTED on an Android phone |
| Help button in the workout player opens the guide over the workout without losing progress | Wiring checked statically. UNTESTED on a phone |
| Habits (add, edit, delete, days, done/skip, starter ideas) | Logic TESTED (108 tests). Screens UNTESTED on a phone |
| Routines (custom checklists, add/edit/delete/reorder steps, per-day reset, morning/evening/any-time) | Logic TESTED. Screens UNTESTED on a phone |
| Home "Habits & routines" section (progress, today's items, empty state) | Logic TESTED. Layout UNTESTED on a phone |
| Habit history (calendar, per-day detail: completed / skipped / not marked / not scheduled) | Logic TESTED. Screen UNTESTED on a phone |
| Habit XP and achievements (modest, once only, separate from workout XP) | TESTED (logic) |
| Coach voice, food lookup and plate scan, Friends and leaderboards, PR Zone, journaling and breathing | Built, logic TESTED (see PROJECT_STATUS.md). Screens UNTESTED on a phone. Plate scan, recipes and Friends need Supabase and the AI key |

## Google sign-in setup (optional)
1. Google Cloud console (needs 2-step verification on your Google account): create a project, set up the OAuth consent screen (External), then Credentials → Create OAuth client ID → **Web application**, with authorized redirect URI `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
2. Supabase → Authentication → Sign In / Providers → Google: turn it on and paste the client ID and client secret.
3. Supabase → Authentication → URL Configuration: Site URL `fitsmen://auth-callback`, and add `fitsmen://auth-callback` to Redirect URLs.
4. To let anyone sign in (not just test users): upload `docs/site/index.txt` and `docs/site/privacy.txt` to a public Storage bucket called `site`, put their public links in Google Auth Platform → Branding (home page and privacy policy), then Audience → Publish app. Keep `privacy.txt` up to date when the app starts sending anything new.
No app change is needed; the button is already there.

## AI coach setup (needed before the coach works)
The AI key never goes in the app. It lives in a Supabase server function.
1. Finish the Supabase setup above (the coach needs a logged-in account).
2. Get an API key. **Free option: Google Gemini.** Sign in at aistudio.google.com, choose "Get API key" and create one. The free tier costs nothing (it has daily limits), but on the free tier **Google may use what is sent to the coach to improve its products**, so do not put private details in coach chats. The journal is never sent to the coach. Paid options (Gemini paid tier, Anthropic, OpenAI) are not used for training but charge per message; set a spending limit if you use one.
3. In the project folder run these (replace the values):
   - `npx supabase login`
   - `npx supabase link --project-ref YOUR_PROJECT_REF` (the ref is in your Supabase URL)
   - `npx supabase secrets set COACH_API_KEY=your-key COACH_PROVIDER=gemini` (or `COACH_PROVIDER=anthropic` for a Claude key)
   - `npx supabase functions deploy coach`
   Without the command line: Supabase dashboard → Edge Functions → Secrets → add `COACH_API_KEY` and `COACH_PROVIDER` there. The coach code already in the project picks them up; no redeploy needed.
4. Open the app, log in, open Coach. The status under the title says "Online" when the server has a key.

Server settings (secrets, never in the app): `COACH_API_KEY` (required), `COACH_PROVIDER` (`anthropic` default; `gemini` for Google, which needs nothing else and uses the free-tier model `gemini-helium` with low thinking; or `openai` for any OpenAI-compatible service), `COACH_MODEL` (optional for anthropic and gemini; required for openai), `COACH_BASE_URL` (openai only, e.g. https://api.openai.com/v1).
Every coach personality is told to write clear, professional English: no slang, text-speak or emojis.
To switch AI provider later, change these secrets and redeploy. No app update needed.

Privacy: to personalise replies, the saved profile (age, goals, equipment, physical limitations, programme) is sent through your server to the AI provider. Chats are stored only on the phone and are cleared if you delete them or the app.

Run the automated tests: `npm run test:coach`.

## Friends setup (accounts only)
Friends needs the Supabase setup above, including migration `0002_social.sql`. No extra secrets: the function uses the `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` values Supabase already gives every function.
- Deploy: `npx supabase functions deploy friends`.
- Login checks: all three functions (coach, friends, delete-account) check the caller's login with Supabase Auth inside the function, so they stay safe with the gateway's "Verify JWT" setting off. Newer Supabase projects sign logins with an ECC key that the gateway setting ("legacy secret") cannot check, so on those projects that setting must be **off** or every real login is refused (deploy with `--no-verify-jwt`).
- Deploy all three server functions at once after a change: `npx supabase functions deploy coach`, `npx supabase functions deploy friends`, `npx supabase functions deploy delete-account`.
- How it is protected: the app can only read, and row-level security limits every read (strangers see nothing; friends see your username, avatar and only the numbers you switched on; nobody but you can read your profile data, journal, habits or workouts; blocked people are invisible to each other). Every change goes through the `friends` function, which takes your user id from your login token, never from the request. Tested against a real Postgres: `npm run test:friends-db` (RLS) and `npm run test:friends` (function + client logic).
- Honest limits: shared numbers are computed on your phone and sent by the app, so a modified app could send made-up numbers. The server caps them to sensible ranges. Reports are stored in the `reports` table for whoever runs the Supabase project to read; there is no moderation dashboard.
- Design preview with demo friends (no server): `npm run preview:web:friends`.

## Food and nutrition
- **Learn:** protein, carbohydrates, fats, fibre, hydration. Education only: no targets, no "good" or "bad" foods, no diets (checked by tests).
- **Look up:** search Open Food Facts by name, scan a barcode (camera, full build only) or type the digits. Values show only when the product lists them; anything missing says "Not listed", and kcal worked out from kJ is labelled. Ingredients, allergens and "may contain" are shown when available. Needs internet; nothing about you is sent.
- **My meals:** optional notes of what you ate. No counting, no totals. Stored on the phone and in your own cloud copy if sync is on; deletable.
- **Scan my plate:** take or choose a photo; the AI coach (your server and AI key) shows a green **Healthy** or red **Less healthy** verdict with a one-line reason, then what it sees, a rough balance, ideas to round it out and recipe ideas. It rates the meal, never the person, never says to skip food and gives no calorie numbers. Needs an account and the coach to be set up.
- **Recipes:** six built-in halal-friendly recipes (offline, free) plus AI ideas from ingredients you have. A Halal switch applies to AI recipes and plate scans.
- **Halal guide:** every looked-up product shows whether it is labelled halal, contains non-halal ingredients, or has ingredients to check. It is a guide from the ingredients, not a ruling or certificate.

## Ranks, leaderboard, coach character
- 21 ranks numbered 0 to 20, from Dog to GOAT, in colour tiers. Ranks never go down.
- Friends tab: weekly XP and all-time leaderboards (opt-in: only friends who share XP appear), friends, inbox, weekly challenges.
- The coach is an animated robot character; with Coach voice on it counts reps out loud during camera counting.
- Distraction Lock research and decision: `docs/DISTRACTION_LOCK.md`.
- Supabase: also run `supabase/migrations/0003_leaderboard.sql`, and redeploy the coach and friends functions.

## Known limits
- Never tested with a real AI key or on a phone yet. Please test and report what looks wrong.
- Rate limiting (20 messages per 10 minutes per user) is per server instance, so it is a safety net, not exact.
- Chats are not synced between devices.
- The coach cannot yet see completed workouts or PRs because the app does not record them yet.

## Workouts, XP and achievements: exactly how they work
- **XP:** 5 per completed set, +50 only when the whole workout is finished, +25 per personal record. Ending early saves a *partial* workout with set XP and no bonus. Opening or skipping earns nothing.
- **Levels:** level N to N+1 needs 100 + 50x(N-1) XP (100, 150, 200...). Ranks: Couch Gremlin, Gym Rookie (lvl 3), Rep Goblin (5), Iron Enjoyer (8), Gym Menace (12), Certified Unit (16), Final Boss (20). Rewards are cosmetic only (profile borders unlock by level).
- **Personal record:** beating your earlier saved best on an exercise. The first time you do an exercise is a baseline, not a PR. With manual counting the set ends at the target, so PRs mostly happen when the target goes up. Real PR attempts come with PR Zone and camera counting.
- **Achievements:** First Workout (1 completed), First Week Completed (3 completed in one Monday-Sunday week), Five Workouts, First Personal Record, Consistency Milestone (completed workouts in 4 different weeks, gaps allowed), Programme Completed (every scheduled session done in one week).
- **No penalties:** there are no streaks that break, no losses of XP for rest days or missed days.
- **Duplicates:** each workout has one id from when it starts, and saving the same id twice is ignored.
- **Storage:** workouts and achievements are saved on the phone with your profile, and sync to your Supabase account when logged in (same sync as the rest of your data, untested).
- **Not built yet (so no XP is given for them):** weekly challenges, healthy-routine activities, PR Zone.

Run all automated tests: `npm test` (68 tests: coach server and coach context, saving, XP, levels, achievements, history stats, empty states).

## Needs phone testing
Everything visual: finishing a workout and the result screen, ending early, Progress screen layout and calendar, Home, achievements in Profile, and whether data survives closing the app.

## Reminders and Distraction Lock: what is real
**Reminders (no custom native code needed):** each workout day has a weekly local notification at its own time (Profile > Reminder times). Rest days get none. Editing times, the programme or the phone's time zone reschedules automatically when the app opens, using fixed ids so nothing duplicates. Tapping a notification (or receiving it while the app is open) shows the full-screen reminder.
- Limits: a phone will not let an app draw its own screen over the lock screen from a notification. You get the notification, and tapping it opens the full-screen reminder. Android may delay notifications a few minutes under battery saver. If notifications are blocked, Profile > Distraction Lock shows the status and a button to your phone settings. In Expo Go, notifications can be limited. If reminders do not arrive, use a development build.
- Profile > Distraction Lock has "Preview reminder screen" so you can try the whole flow without waiting.

**Snooze:** Snooze 5 or 10 minutes always goes through a confirmation screen first. Cancel returns to the reminder. Confirm starts one countdown and schedules a "snooze is over" notification, so it still returns if the app is closed. The end time is saved, so reopening the app (or restarting the phone) resumes the correct time left, or shows the reminder if it already ended. Start Workout never activates the lock. You can always end the snooze early, release the lock, or close everything, and you never have to finish a workout to do so.

**Distraction Lock: current honest status.** In this build the confirmation screen says "Nothing will be restricted" and the countdown is only a countdown. There is no native module in this project. Restricting other apps cannot be done from JavaScript.

### Android (what it takes)
This is the only platform now. Android has no official switch for blocking other apps. Real app blockers use one of:
1. **Usage Access + overlay:** a foreground service polls `UsageStatsManager` (special permission "Usage access") to see the foreground app, then draws a blocking screen over it (`SYSTEM_ALERT_WINDOW`, "Display over other apps"). Needs a foreground service with a declared type.
2. **AccessibilityService:** faster, but very sensitive. Google Play requires a policy declaration, a prominent in-app disclosure and approval, and pushes apps to use the narrower option above if it can do the job.
- Both need native Kotlin code and a development build. They can be killed by phone battery managers, so they are not 100% reliable. If you only install the APK on friends' phones (no Play Store), there is no Play review, but the same permissions are still needed.

### If you want the real lock later
Add a native Expo module named `FitsmenFocusLock` exposing `requestAuthorization(): Promise<boolean>`, `activate(appIds: string[], endsAtMs: number): Promise<boolean>` and `release(): Promise<void>`. `src/lib/focusLock.ts` detects it automatically, and the confirmation screen then shows "Confirm & Activate". The module must release on its own at `endsAtMs` (Android foreground service) so a closed app can never leave a lock stuck, and must never touch phone, emergency or settings apps. **No such module is included, and I have not been able to build or test one here.**

## Still needs a real device
Notification delivery at the scheduled times, tapping a notification (cold start and while open), the reminder/confirm/countdown screens, snooze recovery after force-closing the app and after a restart, the permission-denied path, and Start Workout beginning the session.

## Camera rep counting
**How it works:** Google's MediaPipe Pose Landmarker (lite model) runs on the phone through `react-native-mediapipe-posedetection` and `react-native-vision-camera` v4 (pinned; v5 is not compatible with the pose library). It gives 33 body points per frame at about 15 frames per second. `src/lib/repCounter.ts` turns those into reps. No video is saved or uploaded, and the camera component is only mounted while a session is active (it turns off on pause, exit, manual mode or when the app leaves the foreground).
**What counts as a rep:** the app first waits until you hold the start position for about a third of a second ("Ready"). A rep is counted only after a full cycle: start position, then the full depth, then back to the start. Angles are smoothed, the bottom position must be held for 2 frames, and a rep must take at least 0.7 s (0.8 s for sit-ups). Half reps, wobble and fast flutter are not counted. If the body is lost for more than 1.5 s mid-rep, that rep is dropped. Counting stops at your target, and you tap **Finish set** (the normal rest timer then starts). Camera reps never change XP rules: XP is per completed set, identical to manual counting, and each workout is saved once.
**Depth required:** push-up elbow bent to about 105° or less, back to 150° or more. Squat knee bent to about 110° or less, back to 160° or more. Sit-up torso raised about 60° from the floor, back down below 30°.
**Camera placement:** push-ups and sit-ups side-on to the phone; squats side-on or facing it; whole body in view, phone about 2 m away on a stable surface, decent light, plain clothes, nobody else in view. Plank keeps the timer. The app tells you when it cannot see you, the view is unclear, or you are out of position. Switching to manual keeps the reps counted so far.
**Known limits (be sceptical):** it is an estimate and will sometimes miss or add a rep. Dim light, baggy clothes, a low or wrong angle, objects hiding limbs, two people in view and very fast or very slow movement all hurt accuracy. Squats viewed from the front can under-read depth. The thresholds are my best starting values and have NOT been tuned on real people.

## Test status for the camera work
**Automated (`npm test`, 41 camera tests):** full reps counted exactly for all three exercises; half reps, partial crunches and never-returning movement not counted; wobble and too-fast flutter not counted; noisy real reps still counted; slow and brisk tempo; starting in the wrong position; standing instead of in push-up position; no person; low visibility; body out of frame; body lost for 3 s (rep dropped) and 0.4 s (rep kept); target cap; exit and restart continuing from the saved count; portrait and landscape frames; permission denied, retry, manual switch, pause, background and exit all turning the camera off; camera-counted workouts earn the same XP as manual and cannot be saved twice. The Android native config was generated successfully with `expo prebuild` (CAMERA permission, new architecture, model folder copy).
**These use synthetic body poses, not a real camera.** Not tested at all: the real model, real people, lighting, camera angles, front vs back camera, speed on your phone, battery use, and the Gradle build itself (there is no Android SDK in my environment). The model file also could not be downloaded here, so `npm run model` has never been run by me.

## Exercise library and video demonstrations
**Where:** Train tab > "Exercise library" (also on the rest-day screen). In the workout player the "?" button opens the same guide as a full-screen sheet over your workout, so your sets, reps, timers, camera session and progress are untouched. Tap any exercise in the Train list to read its guide before starting.
**Library:** search by name (ignores case, spaces and hyphens, and knows nicknames such as "crunches" or "press-ups"), category chips (Upper body, Lower body, Core, Full body, Recovery), and equipment chips (Bodyweight, Dumbbells, Exercise mat, Pull-up bar). Equipment chips combine with OR, so picking two shows anything doable with either. A "My equipment" chip applies what you said you own in onboarding. Going back from a guide keeps your search and filters. All 11 exercises the app supports are included.
**Guide screen:** name, category and equipment, video, short description, equipment (required and optional), numbered steps, main and secondary muscles, common mistakes, technique tips and a safety note (sharp or joint pain, dizziness or feeling unwell means stop; general information, not medical advice).
**Single source of truth:** all explanation text lives in `src/data/library.ts`. The workout player's text is generated from it, and tests check that the library, the workout player and the programme generator agree on names, ids and equipment.
**Videos (important to understand):** there was no way to get real footage with a clear licence here, and using someone else's videos without permission is not allowed. So the 11 videos are **original animated stick-figure guides** that I generated with `tools/make_demo_videos.py` (my own code and artwork, no third-party footage, nothing to license or pay for). They are 480x480, 24 fps, H.264 (Main), have **no audio track**, and total about 560 KB. They loop and play silently. Pause, Play and Replay buttons are always available. While loading you see a poster image, a failed load shows a message with "Try again", and an exercise with no video shows a clear "No video for this exercise yet" placeholder rather than a fake one. They are diagrams, not recordings of a real person, and the screen says so.
**Please review the movements yourself.** I checked the poses visually and fixed several errors (for example knee direction), but I am not a coach and the figures are simple. If something looks wrong tell me, or fix `tools/make_demo_videos.py` and run `npm run videos` (needs `pip install pillow numpy imageio imageio-ffmpeg`).
**Using real videos instead:** film your own (or get written permission), export short silent H.264 .mp4 files, put them in `assets/videos/`, and update `src/data/videos.ts` (and the `video` / `videoNote` fields in `src/data/library.ts`). The tests check that every file is wired up.
**Dependency added:** `expo-video` (included in Expo Go and in development builds, no extra setup, no cost). No ads, subscriptions or paid services were added.
**Not tested on a real phone:** that the videos play on your Android model, their smoothness and battery use, scrolling and layout of the new screens, the keyboard with the search box, the Android back button inside the guide sheet, and how the guide sheet behaves while a plank hold timer or rest timer is running (the timer keeps running behind the sheet).

## Habits and routines
**Where:** Home > "Habits & routines" (tick things off right there, or tap Open for the full screen with Today, Habits, Routines and History tabs). Progress > "Habit history" opens the history tab.
**Habits:** a name (up to 40 characters), an optional description, and the days you want it (any days you like). Start from gentle ideas (Read, Journal, Stretch, Tidy a space, Take a break from screens, Drink some water, Step outside) that have no targets or numbers. Edit or delete any time. Tick done or untick, or "Skip". Skipping is always okay.
**Routines:** custom ordered checklists (for example a morning or evening routine) with their own days and a "when it appears" choice: Morning (shown before 3 pm), Evening (from 3 pm) or Any time. Add, edit, delete and reorder steps. The checklist resets itself each day because ticks are saved per calendar date, so the next scheduled day starts empty. "Reset checklist" clears today's ticks by hand. You can have several routines.
**Home progress:** "x of y done" counts only items scheduled for today (and only the routines relevant at this hour). Skipped items are not counted as remaining and do not lower the bar. Nothing scheduled gives a friendly message, and no habits gives a starter empty state.
**History:** a calendar where filled = everything scheduled was completed (skips allowed), tinted = partly done, dashed = skipped, thin ring = scheduled but nothing marked, plain = nothing scheduled. Tapping a day lists items as Completed, Partly done, Skipped, Not marked and Not scheduled. Unmarked days are simply "Not marked": nothing calls them missed or failed, and there are no streaks.
**XP rules:** habit tick = 5 XP, finishing every step of a routine = 10 XP, with a small cap of 30 habit/routine XP per day. XP is only for the first time you complete something **today**. It is never given again for the same completion (unticking and re-ticking gives nothing), never given for past days you tick off later (you can fill in up to 7 days back, without XP), never created by creating, editing or deleting, and never removed for missed days, rest days, unticking or deleting. Habit and routine XP are stored separately from workout XP, and Progress shows both and the history shows both for each day. Level and rank use the combined total. Honest limit: because XP stays once earned, ticking something by mistake today keeps its 5 XP.
**Achievements added:** First Habit Check-in, Habit Builder (20 check-ins in total, any pace) and Routine Complete. No streak achievements.
**Deleting:** a deleted habit or routine disappears from your lists but stays in history for the days it existed, marked "(removed)", and its earned XP stays. Changing a habit's days also changes how past unmarked days are shown, but anything you already ticked or skipped stays exactly as it was.
**Dates and time zones:** everything is keyed by your local calendar date ("2026-01-05"), never by a time stamp, so saved history does not shift if you travel. "Today" is re-checked every 30 seconds and when you return to the app, so it rolls over at local midnight and follows a time-zone change. Tests run the date logic under Adelaide, Los Angeles and a +14 zone, including midnight and daylight-saving days. If you cross the date line you may briefly see two different "todays" within 24 hours, and the per-day XP cap still applies to each date.
**Storage and sync:** habits, routines, ticks, skips and the XP ledger live in the same saved profile as everything else, so they survive closing the app. With Supabase set up they sync with the rest of your profile (whole profile, last write wins, the same untested sync as before). An older save with no habits loads fine.
**Coach:** the coach now also sees a short summary of your habits and routines (names, schedules, check-ins in the last 7 days) and is told to be gentle and never to shame or set rigid targets. Redeploy the coach function to pick up the prompt change: `npx supabase functions deploy coach`.
**Not tested on a real phone:** the screens and their layout, the keyboard with the text fields, the Android Back button inside the hub, scrolling long lists, the calendar's dashed rings, and whether the date really rolls over while the app stays open overnight. The sync across devices has never been run.

## Plan import, journal, breathing, records, voice, data controls (added in the master build)
See `PROJECT_STATUS.md` for the authoritative list of what exists and what does not. Short version:
- **Import my own plan**: paste text, upload a .txt/.csv/.md file, or choose a screenshot (on-device text recognition, dev build only). You review and edit everything, then approve. An approved imported plan is yours: the quick draft and the AI coach cannot replace it without your explicit confirmation, and a backup is kept (Profile > Restore previous plan). PDF and Word files are not supported yet.
- **Journal** (Home/Profile): private entries with prompts, optional mood, search and calendar. Never sent to the AI coach. Journal cloud sync can be switched off.
- **Breathing**: slow in/out sessions (no breath holds), pause or stop any time.
- **Personal records**: from saved workout sets only; camera-counted and hand-counted results are labelled.
- **Coach voice** (Profile): free on-device text-to-speech, off by default.
- **Data & privacy** (Profile): export, delete local data, delete cloud copy, delete account (needs `npx supabase functions deploy delete-account`).
- Android permissions: CAMERA only. Microphone, storage and overlay permissions are blocked in `app.json`.
- Tests: `npm test` (8 suites). Not phone-tested. Friends and food scanner are NOT built.
