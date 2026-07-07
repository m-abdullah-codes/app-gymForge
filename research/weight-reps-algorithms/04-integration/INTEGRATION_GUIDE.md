# Integration Guide — Weight × Reps Engine v2 → App

Audience: the app developers (and developer agents). This is the wiring manual
for `../03-algorithms/`. The engine is UI-agnostic, dependency-free ESM with
TypeScript types in `index.d.ts`. All math is kg internally; everything you
display comes out already unit-aware and loadable.

---

## 0. One-time setup

```bash
cd research/weight-reps-algorithms/03-algorithms
node enrich-plans-v2.mjs      # reads temp-weight-reps-engine/excercises.json
node --test engine.test.mjs   # unit tests + dataset acceptance (all must pass)
```

`enrich-plans-v2.mjs` regenerates `plans.enriched.v2.json` (schema 2). Re-run
it whenever `excercises.json` changes (new/edited plans). New plans it doesn't
recognise fall back to sensible M2 defaults automatically.

> Verified 2026-07-06: `enrich` + `node --test` run **36/36 green** (see
> CHANGELOG v2.0.1 — the first real run caught and fixed three bugs). The suite
> pins every audited behaviour, so a green run = engine matches the source
> pages. Re-run it after any change and treat any red as a blocker.

## 1. Files to ship in the app

Copy into `src/engine/` (they are plain ESM — Metro bundles them as-is; the
`.d.ts` gives you full types under `strict`):

| File | Ship? | Purpose |
|------|-------|---------|
| `engine-core.mjs` | ✅ | math primitives (e1RM, rounding, parsing, state helpers) |
| `prescription.mjs` | ✅ | `getPrescription()` — session generator |
| `progression.mjs` | ✅ | `applyProgression()` — post-session state update |
| `calibration.mjs` | ✅ | onboarding known-RMs, feedback chips, recalibration |
| `index.mjs`, `index.d.ts` | ✅ | entry point + types |
| `plans.enriched.v2.json` | ✅ (asset) | the 16 enriched plans + `exerciseLibrary` + `loadConfig` |
| `enrich-plans-v2.mjs` | ❌ build-time tool |
| `engine.test.mjs`, `package.json` | ❌ dev-time |

The `research/` folder itself is excluded from the app bundle (that's its
point); copy, don't import across it.

## 2. Data flow

```
onboarding quiz  ──►  plan picker (existing)  ──►  selected EnrichedPlan
onboarding answers ─► buildProfile({units, bodyweight, sex, age, experience,
                                    goal, knownLifts})   ──►  UserProfile
                                                              (persist this)

every workout day:
  getPrescription(plan, dayIndex, profile, { exerciseLibrary, loadConfig })
    ──► Session { sets[], messages[], deloadDue }        (render)

as the user trains:
  feedbackToLoggedSet / adjustWeightForFeedback           (in-session UX)
  applyProgression(plan, exercise, loggedSets, profile)   (per finished exercise)
    ──► mutated profile (persist) + ProgressionChange     (toast/undo UI)
```

Persist exactly one object per user: `UserProfile`. It is JSON-serialisable,
and v1 profiles (if any exist) migrate automatically on first touch.

**Contract that matters:** when logging, echo back each set's `targetReps`,
`isWarmup`, `isBackoff`, `isPR` from the `PrescribedSet` you rendered.
`feedbackToLoggedSet()` does this for you — build the logging UI on it.

## 3. ★ Onboarding addition — ask for known rep maxes (THE missing piece)

The current quiz asks gender/age-bracket/goal/days/level/split/cardio/stretch
and **never asks whether the user already knows what they lift**. A returning
lifter who benches 100 kg gets seeded like a stranger and spends 2–3 weeks
climbing out of deliberately-conservative seeds. Every strength source page
assumes a known max (5/3/1 *requires* one; Bill Starr: "know your… real 5 rep
max"; 6-Day starts from a 5–6RM; SHUL starts from %-of-max).

Add ONE onboarding step, after plan selection, before the first session:

1. **Also collect** (quiz currently doesn't): units (kg/lb), bodyweight, and
   exact age (the quiz only knows "40+ or not"; seeding and the 40+ phase
   logic want the number). Sex/experience you already have.
2. Call `getCalibrationLifts(plan, exerciseLibrary)` → up to 4 lifts, already
   ordered by how much of the plan hangs off them (mains + reference lifts).
3. For each, show an optional card:

   > **Do you know a recent Bench Press set?**
   > "I lifted [ weight ][kg/lb] for [ reps ] reps" · optional "and had
   > [0–4] reps left in me" · **[ Skip — not sure ]**

   Copy guidance: ask for *a recent hard set*, not a 1RM — never invite a
   beginner to test a max. Any set ≤ 10 reps works great; the RIR field makes
   it exact.
4. Feed answers to `applyKnownLifts(profile, entries)` (or pass as
   `knownLifts` to `buildProfile`). Validation is built in — rejected entries
   come back with a `reason` you can surface inline (e.g. a 20-rep set:
   "too high-rep to estimate a max — got a heavier set of 10 or fewer?").
5. Skipping everything is fine: the engine falls back to reference/seed/floor
   exactly as before, and every seeded lift carries a `calibration` message in
   its first sessions prompting the user to log one honest set.

Why this ordering: `getCalibrationLifts` needs the selected plan, and asking
about 3–4 relevant lifts beats a generic 10-lift questionnaire nobody
finishes. For 5/3/1 specifically, treat the questions as strongly encouraged
(TM-based program), but still skippable.

Also surface a **"Recalibrate" action** on every exercise screen →
`recalibrateLift(profile, slug, weightKg, reps, rir)`. It re-seeds the lift
from a fresh hard set and clears derived working weights (use it after
breaks, or when `change.details.recalibrationSuggested` comes back true).

## 4. Rendering a Session

- `weightDisplay` + `unit` are print-ready and already loadable in the user's
  system ("62.5 kg", "140 lb"). Never re-round.
- Flags: `isWarmup`/`isRamp` (grey, excluded from logging by default),
  `isLeadIn` (lighter lead-in sets), `isTopSet` (highlight — drives
  progression), `isPR` (Bill Starr Friday triple — celebrate it),
  `isBackoff` (post-top volume set).
- `repsText` handles AMRAP ("5+ (AMRAP)"), per-side ("10 /side"), durations
  ("60 min") — render it verbatim; `reps`/`targetReps` are for logic.
- `session.messages`: `calibration` (seeded lift — show a "calibrate" chip),
  `deload` (see §6), `phase` (40+ plans — show week/phase banner).
- Rest: `restSec` per set — wire to the rest timer.
- Supersets: exercise names keep the page's "A1/A2" prefixes where present;
  pair them in UI by that prefix (engine treats them as consecutive exercises
  with their own rest).

## 5. Logging & progression

Call `applyProgression(plan, exercise, loggedSets, profile, { exerciseLibrary,
date })` once per exercise when its sets are done (the demo's
`finishExercise` pattern). It:

- updates the lift's `e1rmKg`/`trainingMaxKg` (RIR-aware, never silently
  lowers a user-entered max),
- moves the band's working weight / rep target per the plan's model (M1–M5,
  pyramid, bodyweight),
- returns a `change` you can toast ("Squat: +2.5 kg next time" /
  "deload −10 %" / "TM-bump").

Don't call it for `duration` entries (it no-ops anyway). Pass `date` if you
backfill old workouts — weekly-cadence plans gate on ISO week.

`profile.weeksSinceDeload` and `profile.programWeek` are the app's to
maintain (increment weekly from program start; reset `weeksSinceDeload` when
the user takes a deload/rest week).

## 6. Deload UX (unchanged policy, one new case)

`session.deloadDue` + `deloadMethod`:
- `"percent"` → offer "apply deload" → re-call `getPrescription` with
  `{ applyDeload: true }` (weights scale by `deloadFactor`).
- `"restWeek"` (Whole Body Conditioning) → suggest a full week off — do NOT
  generate a lightened session.
- `"builtIn"` (5/3/1 wave D) → informational only.

## 7. Edge cases already handled (don't re-implement)

Bodyweight (rep-target progression, never weighted until top-of-range),
unilateral ("/side"), AMRAP/Failure, rest-pause rep goals (M4 totals),
pyramids (both 40+ modes: `profile.pyramidMode = 'ascend' | 'flat'` — map the
user's goal: strength/muscle → ascend, general fitness → flat), ICF's
10 %-lighter B-row (`loadOffsetPct`), Bill Starr's three day-structures,
Full-Body ramp-included sets, lb/kg users, alternates (same enrichment fields
apply on swap — re-resolve via the alternate's `exerciseLibrary` entry, state
is per-slug so each alternate keeps its own history).

## 8. Known follow-ups for future work (ordered)

1. **e1RM staleness**: if `lifts[slug].updatedAt` is >21 days old on session
   start, surface the recalibrate prompt (no silent decay).
2. **Equipment inventory**: per-gym dumbbell/stack steps → feed
   `roundLoadable` a custom step table (function signature already isolates
   this).
3. **5-Day PPL tempo cues** (3-s eccentric) and 12-Wk PPL Women's
   shrinking-rest fat-loss mode are TEXT guidance today — could become
   first-class fields if the UI wants timers.
4. **Quiz "adult" branch skips goal question** — the 40+ plans then default
   `pyramidMode` by goal; ask the goal question for 40+ users too so the
   ascend/flat choice is explicit.

## 9. Definition of done for the integration PR

- [ ] `node --test engine.test.mjs` green (incl. the two ACCEPTANCE tests).
- [ ] Onboarding collects units/bodyweight/age + known lifts (§3) and stores a
      `UserProfile` built via `buildProfile`.
- [ ] Every workout screen renders from `getPrescription` output only (no
      weight math in components).
- [ ] Logging echoes set flags & `targetReps`; `applyProgression` runs per
      finished exercise; profile persisted after each.
- [ ] Deload/`restWeek`/phase messages surfaced.
- [ ] A v1-shaped profile (if any user has one) opens without error
      (migration is automatic — please still test one).
