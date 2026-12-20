# PROJECT_STATUS.md — FITSMEN (read this first)

Last updated 2026-12-20, after the first local Android build and emulator test (session started as the "redesign" session; branch `redesign/slick-ui`, while `main` holds the code as received). Everything below was verified by reading the code and by the test counts shown.
**Nothing here has been run on a real Android phone, with a real Supabase project, or with a real AI key.** A release APK has been built and parts of it run on an Android **emulator** (listed under "Emulator test"). Everything else that "works" means "automated tests pass and it type-checks".

## Checks at this point
- `npx tsc --noEmit`: clean.
- `npm test`: 16 suites, 758 tests, all passing (coach 42, progress 35, reminders 44, camera 56, library 56, daily 109, import 89, wellbeing 82, design 26, friends-db 58, friends 36, sync 23, nutrition 56, ranks 11, plate 23, lock 12).
- `npm run lint` (ESLint, expo config): 0 errors, 49 warnings (unused imports and hook-dependency hints).
- `friends-db` runs the real migrations on a real Postgres (PGlite, Postgres compiled to WebAssembly, in-process) set up like Supabase (anon/authenticated/service_role, auth.uid() from JWT claims, Supabase's default grants), and checks RLS by acting as each user. Mutation-checked: removing the function revokes or the block clause in a policy makes tests fail.
- `expo prebuild --platform android --clean`: succeeds (re-run 2026-12-20 with the new icon/splash config). Microphone and storage permissions are marked `tools:node="remove"`; adaptive icon has background, foreground and monochrome layers. **Gradle release build: succeeds** (2026-12-20, JDK 17 + Android SDK installed locally; steps and Windows workarounds in README). Output `release/FITSMEN-0.1.0-test.apk` (git-ignored, ~115 MB, arm64-v8a + x86_64, signed with the debug key, so not for the Play Store). The final manifest has no microphone or storage permission; it adds Usage access, overlay and foreground-service permissions for the Distraction Lock.
- **Emulator test** (release APK, Android 15 emulator, Pixel profile; done by hand through adb, not automated):
  - Local mode, all 8 onboarding steps, quick draft review and "Approve and activate", Home with rank card. This run **found a real bug**: "Approve and activate" did nothing because `set()` left the store's live copy stale and the plan activation overwrote it (answers and the onboarded flag were lost). Fixed in `src/store/index.tsx`, regression check in test-daily.
  - Distraction Lock: permission buttons open the right Settings pages and the screen updates on return; real installed-app list; a lock on Chrome shows the native block screen; Back and "Go to home screen" go home; an app that is not chosen opens normally; "Emergency unlock" (with confirm) and the in-app "Emergency release" both end the lock; the lock keeps working after FITSMEN is swiped away from Recents.
  - Second run (same day): a full workout with manual counting (11 sets, +105 XP, rank 0 Dog to rank 1 Alley Cat, achievement), Progress charts, Food (Learn, Look up, Recipes), a real barcode lookup against Open Food Facts (Nutella: halal guide, nutrition, allergens), Coach and Friends "not connected" states, Profile, and the lock ending by itself at its end time (tested by moving the emulator clock forward 16 minutes, not by waiting). Screenshots in `docs/screenshots/`.
  - Bugs this run found and fixed: (1) "End workout?" stopped the countdown and "Keep going" never restarted it, so a rest or plank hold could freeze with the button disabled; (2) a double tap on the last rep could finish a set twice; (3) the pose library drops empty frames and only logs a detector that fails to start, so the camera screen could sit on "I will count with you" forever; now a watchdog shows "Can't see you", retries on the CPU, then says to count by hand, and a missing camera gets a clear message instead of a bare "Loading..."; (4) the big camera rep number was clipped; (5) Workout complete, Profile, Friends, Home and Habits said "Level 2" next to rank 1; they now use ranks; (6) the coach page opened scrolled, hiding its "not connected" notice; (7) tier names were cut off on Progress.
  - Camera counting cannot run on this emulator: MediaPipe ships its native library for arm64 phones only (it is in the APK for arm64), and the emulator is x86_64 with no front camera.
  - Not checked on the emulator: the notification's release button, reboots, camera counting (see above), barcode scanning with the camera (typed barcode works), notifications firing at a set time, speech.
- Screens were checked visually in a **browser render** (`npm run preview:web`, react-native-web) at 412x892 with a seeded local profile. That is not an Android device: fonts, shadows, keyboard and Back behaviour can differ on a phone.
- Tests are plain `tsx` scripts in `scripts/` (no Jest). Many are "static checks" that read source files, which is weaker than running the screens.

## Supabase project (set up 2026-12-20, through the dashboard)
- Free organization "FITSMEN", project `fitsmen` (ref `wqkauswvqjlidaffjplz`). Database password generated by Supabase and never seen or stored here.
- Migrations 0001–0003 ran in the SQL editor ("Success"); all 9 public tables exist with row-level security on.
- Functions `coach`, `friends`, `delete-account` deployed from the dashboard editor. From outside, all three refuse calls with only the anon key or a forged token (401), and the anon key reads no profile rows.
- `.env` (git-ignored) holds the project URL and the public anon key; the APK in `release/` is built with them and the app now detects the server ("Friends needs an account" instead of "not connected").
- The project signs logins with an ECC key, which the gateway's legacy "Verify JWT" switch cannot check, so that switch is **off** on all three functions (owner approved, 2026-12-20). Each function checks the login with Supabase Auth itself. Re-tested after the change: no login, the anon key alone and a forged token all get 401 "not_signed_in" from the functions' own code.
- Coach supports Google Gemini (2026-12-20): `COACH_PROVIDER=gemini` plus `COACH_API_KEY` is all it needs (default model `gemini-helium`, free tier, `reasoning_effort: low`, 2500-token limit so thinking can't cut replies short). Deployed to the `coach` function and checked after reload; from outside it still answers 401 without a login. Tested with a fake server only: no real Gemini call has been made.
- Free-tier Gemini: Google may use coach messages to improve its products. Noted in the README. The journal is never sent.
- **Open:** no AI key yet (`COACH_API_KEY` and `COACH_PROVIDER=gemini` secrets), so the coach, plate scan and recipe ideas answer "not configured".
- **Open:** Supabase's built-in email sender is heavily rate-limited, and email templates can only be edited with your own SMTP. Fine for a few testers; for more sign-ups set up custom SMTP.
- First real phone (2026-12-20): the test APK installed over USB on an OPPO CPH2333 (Android 13, arm64) and opened to the login screen without crashing. Nothing else has been tried on it yet.
- Not tested yet: signing up, sync, Friends or the coach with a real account.

## Done (code + tests) — not phone-tested
| Area | Notes |
|---|---|
| Accounts (Supabase email/password, reset by emailed code, persistent session), local mode | `src/screens/AuthScreen.tsx`, `src/lib/supabase.ts` |
| Onboarding (8 steps), profile, avatars, level-locked borders, coach personality | |
| Schedule rules (5/6/7 days, rest days, reminders per day) | `src/lib/plan.ts`, `src/lib/reminderFlow.ts`, `src/lib/notify.ts` |
| Programmes: quick draft (rule-based), manual builder, **import my own plan** | `src/lib/importPlan.ts`, `src/screens/ImportPlan.tsx`, `src/lib/importSources.ts` |
| **Programme ownership** | `src/lib/programmeGuard.ts`: only `applyActivation/applyRestore` can change the programme; needs a user approval token; replacing an imported/manual plan needs confirmation; one-step backup + restore; `set()` strips programme keys; coach/generator/server cannot write it. Enforced by types + tests |
| Workout player: sets, reps, holds, rest, skip, undo, partial save, history, XP, levels, achievements | `src/screens/TrainScreen.tsx`, `src/lib/progress.ts` |
| Camera rep counting (MediaPipe pose, push-up/squat/sit-up) | engine tested with SYNTHETIC poses only. Thresholds untuned |
| AI coach (server function, 4 personalities, proposals need approval), chat history | mock-AI tests only. Supabase function `coach` |
| Exercise library + 11 original animated demo videos + detail screens | videos are generated stick-figure animations (`tools/make_demo_videos.py`) |
| Habits and routines, history calendar, modest once-only XP, daily cap | `src/lib/daily.ts`, `src/screens/HabitsHub.tsx` |
| Reminders, snooze flow (countdown, recovery after restart) | |
| **Distraction Lock** (native module `modules/fitsmen-focus-lock`, Kotlin: UsageStats + overlay + foreground service, block screen, emergency release, never locks the dialer, launcher or FITSMEN, 12-hour maximum) | `src/lib/focusLock.ts`, `src/lib/lockLogic.ts`, `src/screens/FocusSettings.tsx`. Works on the emulator (see above). Not tried on a physical phone; some phone makers kill background services |
| **Journal** (CRUD, prompts, mood optional, search, calendar, privacy card, sync toggle) | `src/lib/journal.ts`, `src/screens/Journal.tsx`. Journal is never sent to the coach |
| **Breathing** (4-6 / 4-4 / 5-5, no breath holds, pause/stop, gentle finish) | `src/lib/breathing.ts`, `src/screens/Breathing.tsx` |
| **PR Zone** (records from saved sets only, camera vs hand labels, history, detail) | `src/lib/records.ts`, `src/screens/PRZone.tsx` |
| **Coach voice** (expo-speech: on/off, auto-speak, workout lines, voice pick, preview, stop) | `src/lib/voice.ts`, `src/lib/speak.ts`, `src/screens/SettingsPanels.tsx` |
| **Data & privacy** (export JSON, delete local data, delete cloud row, delete account function, cloud sync switch) | `src/lib/privacy.ts`, `src/lib/dataControl.ts`, `supabase/functions/delete-account` (NOT deployed/tested) |

## Game layer, coach character, food AI (2026-12-20, third pass)
- **Ranks 0 to 20**, Dog to GOAT (`LADDER` in `src/lib/progress.ts`), one per level, grouped into colour tiers Iron to GOAT (`src/lib/ranks.ts`). Rank emblem, tier XP bar, dark rank card on Home and Progress, tier ladder, badge tiles, level-up card.
- **Friends is a main tab** (Coach opens from Home/Profile as a hidden route). Leaderboard: weekly XP and all-time level, podium, opt-in (`0003_leaderboard.sql`: week_xp stored only when XP sharing is on). Never says "last"; XP is never removed.
- **Coach character** (`src/components/CoachAvatar.tsx`, SVG robot, blinking, mouth light while speaking, face per personality) on Coach, workout player and camera counting. **Coach talks during camera counting** (rep counts, halfway, three to go, position hints) when voice is on.
- **Camera counting robustness**: glitch rejection (stops double counts), person's own lockout learned while arming, both-side averaging, front-facing squat depth from hip drop. Still synthetic-pose tested only; real accuracy on people is unverified.
- **Halal guide** on barcode/search results (label, non-halal ingredients, unclear sources, honest wording).
- **Plate photo scan + recipes** through the coach function (`supabase/functions/coach/food.ts`): rates the plate green "Healthy" or red "Less healthy" with a one-line reason (about the meal, never the person; validated server-side, falling back to the food groups), describes foods, rough balance, neutral notes, ideas, recipes; never says whether to eat or skip; output filtered server-side; halal preference respected. Built-in halal-friendly recipes work offline. Needs the AI key; never run against a real provider.
- **ESLint** set up (`eslint.config.js`); **Distraction Lock research** in `docs/DISTRACTION_LOCK.md`. The owner then approved the permissions and a real lock was built (see the table above).

## Light redesign (2026-12-20, second pass)
- Switched to a light theme after feedback that the dark/purple look felt generated: canvas #F4F4F6, white surfaces, near-black ink for text and primary buttons, violet only for progress/selection/charts. One typeface: Geist (4 weights). Tab bar hides while a workout runs. Splash is a black mark on the light canvas.

## Redesign (2026-12-20)
- New design system in `src/theme` + `src/components/ui.tsx`: true-black base, neutral charcoal surfaces, violet the only accent (semantic green/amber/red only for meaning), Barlow Condensed + Barlow fonts (bundled), Button variants with double-tap guard, grouped list rows, Meter, Segmented, Notice, Empty, SubHeader with hardware Back, icon avatars (old emoji avatars mapped).
- Every screen moved onto it. Home rebuilt as the dashboard (level, today's workout, tools, habits, this week, next reminder, latest record, recent activity). Profile rebuilt as grouped settings incl. training preferences/equipment, coach personality, sync status, permissions, version.
- Fixes found while redesigning: dead "Open" link on Home; floating tab bar covered content (now a safe-area bar); Log in looked active with accounts off; stale "voice not built" line; no hardware Back in onboarding, a running workout, the exercise library, journal entries or habit edit forms; rest timer drifted when the phone slept (now deadline-based); equipment shown in warning colours; button text contrast 4.2:1 (now 5.1:1); 40px touch targets (now 44px); workout history rendered every record (now 20 + Show all).
- Identity/release: generated icon, adaptive + themed icon, splash (`tools/make-icons.js`), name FITSMEN, versionCode 1, notification icon, `expo-dev-client`, `expo-splash-screen`, EAS development/preview/production(AAB) profiles. Publishing guide in README.

## NOT done (still to build)
1. ~~Friends and social~~ built 2026-12-20: migrations `0001`/`0002`, RLS on every table, `friends` Edge Function (JWT-verified, input-validated, calls service_role-only `fs_*` functions), client (`src/lib/friendsLogic.ts`, `friendsApi.ts`, `inviteLink.ts`), screens (`src/screens/Friends.tsx`: list, requests, add by username or invite code/link, friend profile, compare, remove, block, report, privacy, weekly cooperative challenges), Home challenge card, Profile entry. Handles no backend, local mode, offline, timeout, expired session (cached state shown with its age). **Not done:** never run against a real Supabase project or deployed; the Edge Function's Deno entry (`index.ts`) is untested (the handler is tested); screens checked only in the web preview with demo data; numbers are self-reported by the app (server caps them); no moderation UI for reports; challenge week uses the server's UTC week, so progress posted late Sunday night local time may be refused as 'challenge_ended'.
2. ~~Food and nutrition~~ built 2026-12-20: `src/lib/food.ts` (Open Food Facts search + barcode, parsing, missing/estimated data named, allergens/traces/ingredients, timeouts and offline errors), `src/screens/BarcodeScanner.tsx` (vision-camera code scanner, lazy-loaded; typed barcode as fallback), `src/lib/meals.ts` + store `meals` (optional meal notes, no totals or targets, synced with deletion tombstones), `src/data/nutrition.ts` (protein, carbohydrates, fats, fibre, hydration), `src/screens/Nutrition.tsx` (Learn / Look up / My meals), entries on Home and Profile. Plate photo scan was added later through the coach function (see "Game layer" above). Tests use fixture files only; one live search was checked in the web preview. **Not done:** barcode scanning never run on a phone camera; UPC-E barcodes not scanned on purpose.
3. ~~App icon, splash, adaptive icon, production EAS profile, release guide~~ done 2026-12-20. A local release APK is built (see Checks). Not done: `npx eas-cli init` (needs the owner's Expo account), a release signing key, any EAS build.
4. **Whole-app UX pass**: partly done (design consistency, Back in every Modal and sub-view, safe-area tab bar, touch targets, contrast, dead links). Still to do: keyboard overlap check on every input on a real phone, loading states for slow storage/network, `FlatList` for journal/habit history lists, reduced-motion handling, ProgrammeBuilder/ImportPlan/SettingsPanels/FocusSettings/CameraCounter got the new kit but no hand-tuned layout pass.
5. ~~Numbered migrations + RLS tests against real Postgres~~ done (see item 1).
6. **Real-device testing of everything** (see list in README).
7. ~~Lint config~~ done (0 errors).
8. ~~Home dashboard prioritisation~~ done (reviewed in the browser preview only). Active challenge card waits for Friends (item 1).
9. ~~Last-write-wins sync~~ fixed 2026-12-20 (`src/lib/sync.ts`): per-section change times, download-merge-upload with compare-and-swap on `updated_at` (retries on conflicts), workouts/achievements/habits/journal merged (journal and meal deletions kept as tombstones), active programme never replaced by a merge, journal-sync-off phones no longer wipe the cloud journal, failures never change local data, status only says Synced after a confirmed write. 23 tests with simulated phones, mutation-checked. Still a single jsonb row (fine for one person's data); never run against a real Supabase project.

## Known weaknesses / honesty notes
- Cloud sync merges per section (see item 9). Profile settings use newest-edit-wins as a whole section, so two phones editing different profile fields at the same time keep only the newer phone's profile settings. Deleting local data signs out so the cloud copy is not pulled straight back.
- Camera counting accuracy is unknown on real people. Thresholds are my guesses.
- OCR for screenshot import uses `@react-native-ml-kit/text-recognition` (lazy-loaded; needs the dev build; never run).
- PDF/Word import is NOT supported (text files, paste and screenshots only).
- XP: a habit ticked by mistake keeps its XP (by design: no removal, no double award).
- Imported plans may have 1-7 training days (the 5-7 rule applies to onboarding choices and generated programmes).
- The AI coach prompt lives in `supabase/functions/coach/handler.ts`; the app must redeploy it after prompt changes.
