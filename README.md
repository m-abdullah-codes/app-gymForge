# Contour — Gym App (Expo / React Native)

Pitch-ready, frontend-only build. No backend, no login: all engines run on-device
and state persists locally. See `BACKEND_PLAN.md` for the Cloudflare Workers design
that makes it real later.

## Run

```bash
npm install
npx expo start          # scan the QR with Expo Go (Android/iOS)
```

## What's inside

- **Engines** (`src/engines/`) — ported from the original temp folders, logic
  unchanged and test-verified (15/15 workout tests, 61/61 meal assertions):
  - `weight-rep-engine.js` + `prescription.js` — weights/reps per set, 5
    progression models (M1–M5), warm-up ramps, cold-start seeding.
  - `meal-engine.js` — BMR/TDEE targets, Pakistani-food day plans, swaps,
    logging, Roman-Urdu search.
  - `plan-picker.ts` — the 16-plan quiz scoring, keyed to enriched plan names.
  - `streak.ts`, `body-metrics.ts`, `session-stats.ts` — streak weekly close +
    shields, 7-day fractional-volume heat map, recovery model, MET calories.
- **Data** (`src/data/`) — `plans.enriched.json` (16 plans + 180-exercise library
  with video URLs), `food-db.json` (138 foods), extracted silhouette path JSON
  (via `scripts/extract-silhouettes.mjs`), mock leaderboard/community.
- **State** (`src/store/`) — zustand + AsyncStorage. Demo progress persists
  between launches; Settings → *Reset demo data* replays fresh or re-seeded.
  Onboarding can seed 4 weeks of engine-consistent history so every screen has
  life in a pitch.
- **Media** (`src/media/thumbnails.ts`) — first-frame thumbnails generated
  on-device from exercise videos, cached to disk, pre-warmed for the active plan;
  rows fall back to a neutral skeleton, never an empty box.
- **Screens** (`src/app/`) — Membership hub → onboarding → 4 tabs
  (Workouts / Body / Meals / Leaderboard) + record flow, exercise detail with
  video, 16-plan switcher with per-plan progress, settings, all-exercises,
  all-foods.

## Notes

- Light theme, black & white with a single red accent (`src/theme/`).
- Web (`npx expo start --web`) runs for quick checks; thumbnails and silhouette
  region taps are native-only.
# app-gymForge
