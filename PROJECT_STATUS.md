# PROJECT_STATUS.md — FITSMEN (read this first)

Last updated at the end of the "master build" session. Everything below was verified by reading the code and by the test counts shown.
**Nothing here has been run on a real Android phone, with a real Supabase project, or with a real AI key.** Every "works" below means "automated tests pass and it type-checks".

## Checks at this point
- `npx tsc --noEmit`: clean.
- `npm test`: 8 suites, 483 tests, all passing (coach 33, progress 35, reminders 44, camera 41, library 51, daily 108, import 89, wellbeing 82).
- `expo prebuild --platform android`: succeeds (CAMERA permission only, after blocking mic/storage/overlay). The Gradle build itself has NEVER been run (no Android SDK in the authoring environment).
- Tests are plain `tsx` scripts in `scripts/` (no Jest). Many are "static checks" that read source files, which is weaker than running the screens.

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
| Reminders, snooze flow (countdown, recovery after restart) | The "Distraction Lock" does NOT block apps. It is a labelled countdown only |
| **Journal** (CRUD, prompts, mood optional, search, calendar, privacy card, sync toggle) | `src/lib/journal.ts`, `src/screens/Journal.tsx`. Journal is never sent to the coach |
| **Breathing** (4-6 / 4-4 / 5-5, no breath holds, pause/stop, gentle finish) | `src/lib/breathing.ts`, `src/screens/Breathing.tsx` |
| **PR Zone** (records from saved sets only, camera vs hand labels, history, detail) | `src/lib/records.ts`, `src/screens/PRZone.tsx` |
| **Coach voice** (expo-speech: on/off, auto-speak, workout lines, voice pick, preview, stop) | `src/lib/voice.ts`, `src/lib/speak.ts`, `src/screens/SettingsPanels.tsx` |
| **Data & privacy** (export JSON, delete local data, delete cloud row, delete account function, cloud sync switch) | `src/lib/privacy.ts`, `src/lib/dataControl.ts`, `supabase/functions/delete-account` (NOT deployed/tested) |

## NOT done (still to build)
1. **Friends and social** (requests, accept/reject, friend list/profiles, compare level/XP/workouts/PRs, weekly challenges, privacy controls, remove, block/report). Needs new Supabase tables + RLS + server functions + screens. See the handoff prompt for the design. Nothing exists yet.
2. **Food scanner / nutrition education** (food search, barcode via Open Food Facts, meal notes, optional logging, macro education, NO calorie targets/diets/good-bad labels). Nothing exists yet.
3. **App icon, splash, adaptive icon**, `app.json` metadata polish, production EAS profile (`aab`), release guide.
4. **Whole-app UX pass**: Android back button inside every Modal, keyboard overlap, safe areas, loading/error states, `FlatList` vs `ScrollView` performance, dead ends, design consistency review of every screen.
5. **Database migrations** as proper numbered files (currently one `supabase/schema.sql`) + RLS tests against a real Postgres.
6. **Real-device testing of everything** (see list in README).
7. Possible lint config (none is set up).
8. Home dashboard final prioritisation pass (currently functional but not reviewed visually).
9. Habit/journal/etc. data are all inside the single `profiles.data` jsonb blob (last-write-wins sync). Consider proper tables if friends/challenges need server-side reads of stats.

## Known weaknesses / honesty notes
- Cloud sync is whole-profile, last-write-wins, and restore only happens when the phone has no onboarded profile. Multi-device conflicts will lose data.
- Camera counting accuracy is unknown on real people. Thresholds are my guesses.
- OCR for screenshot import uses `@react-native-ml-kit/text-recognition` (lazy-loaded; needs the dev build; never run).
- PDF/Word import is NOT supported (text files, paste and screenshots only).
- XP: a habit ticked by mistake keeps its XP (by design: no removal, no double award).
- Imported plans may have 1-7 training days (the 5-7 rule applies to onboarding choices and generated programmes).
- The AI coach prompt lives in `supabase/functions/coach/handler.ts`; the app must redeploy it after prompt changes.
