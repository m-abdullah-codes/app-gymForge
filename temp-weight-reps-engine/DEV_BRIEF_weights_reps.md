# Developer Brief — Weight & Rep Assignment Engine

## Mission

The plan-picking is done (the quiz selects a finalized plan). Each plan's exercises live in `excercises.json`. **Your job: build the engine that assigns an exact weight × reps for every set of the selected plan, per user, and progresses it over time.** Everything you need is in this folder. Read the four reference files below before writing code.

This folder contains the *algorithms only* — the frontend/app is built later. Deliver pure, testable functions (no UI).

## Read these first (in order)

1. **`weight-assignment-guide.md`** — how to turn a rep target into a weight for a specific user: the primary 1RM equation (Fitbod, weight-dependent), reps→%1RM table, RIR anchoring, cold-start seeding, equipment rounding, and the per-set algorithm.
2. **`plan-load-rules.md`** — the 5 progression models (M1–M5), which model each of the 15 plans uses (with the page's real numbers), and the schema fields to add per plan.
3. **`phul-extended.json`** — a fully worked schema example for ONE plan (PHUL): `loadConfig` (global), `userProfile` (per-user state), and the per-exercise fields. **Replicate this enrichment for every plan.**
4. **`weight-rep-engine.js`** — ready-to-use primitives (already written and tested for math). Build on top; don't reimplement these.

## Data you already have

### `excercises.json`

Two top-level sections:

```jsonc
{
  "plans": [
    {
      "plan": "PHUL — Power Hypertrophy Upper Lower",
      "level": "Intermediate", "daysPerWeek": 4, "split": "Upper/Lower",
      "goals": ["Build muscle","Get stronger"], "planSource": "…",
      "days": [
        { "day": "Day 1 — Upper Power",
          "exercises": [
            { "name":"Barbell Bench Press", "slug":"barbell-bench-press",
              "sets":"3-4", "reps":"3-5",
              "alternates":["dumbbell-bench-press", …] }, …
          ] }, …
      ]
    }, …
  ],
  "exerciseLibrary": {
    "barbell-bench-press": {
      "name":"Barbell Bench Press",
      "primaryMuscles":["Chest"], "secondaryMuscles":["Triceps","Shoulders"],
      "equipment":["Barbell","Flat Bench"],
      "instructions":[ … ]
    }, …
  }
}
```

Key points:
- Plan exercises carry only `name, slug, sets, reps, alternates`. **No load metadata** — you add it (see Enrichment task).
- `exerciseLibrary[slug]` is your source of truth for `equipment` (→ load category via `classifyEquipment`), `primaryMuscles`/`secondaryMuscles` (→ role + cold-start pattern), and `instructions` (→ form cues for user guidance).
- `equipment` is an **array** and the loaded implement is not always first (e.g. `["Preacher Curl Bench","EZ Bar"]`). Use `classifyEquipment()` from the engine — it scans all tokens by priority.
- Some `slug`s are non-resistance: `"cardio"`, and `reps` like `"60 min"`, `"40-80 Yards"`, `"Failure"`, `"AMRAP"`, `"10 Each"` (per-side). Handle these (see Edge cases).
- The developers are still appending plans; your code must work for any plan that follows this shape, not just the ones present today.

### The quiz / plan picker
`workout-quiz.html` outputs the selected plan name + add-on modules (cardio/stretching). `build_workout_mapping.py` / `workout_plan_mapping.xlsx` enumerate every quiz-answer combination → plan. Your engine receives the **already-selected plan object**; you don't redo selection.

## Plan-data fidelity — read before coding (audited against the source pages)

Most plans store **per-set** reps and you can read `sets`/`reps` literally. **Four plans do not** — their top-level `loadScheme` object overrides the literal `sets`/`reps`. Always check for `loadScheme` first.

| Plan | `loadScheme.repsAre` | What the literal `reps` actually means |
|------|----------------------|----------------------------------------|
| **6 Day Powerbuilding** | `TOTAL_across_all_sets` | `reps` is the **total** rep goal across all sets — per-set ≈ `round(reps/sets)`. `reps:15` over 5 sets = 5×3 (heavy), **not** 5×15. Plus an AMRAP back-off set at −20%. Reading it literally inverts the whole intent. |
| **Jim Wendler 5/3/1** | `weeklyWave` | `reps:"5/3/1"` is the **weekly wave**, loads are % of Training Max (TM = 90% of 1RM); waves A→B→C→D across weeks, last set AMRAP. See `loadScheme.waves`. |
| **Bill Starr 5x5** | `topSetTarget` | Main lifts are **ramped** to one top set (not straight sets); Friday is `4×5 + 1×3 (PR, +2.5%) + 1×8 (back-off)`. See `loadScheme.weekly`. |
| **8 Wk 40+ / Women 40+** | comma ladders | `reps:"12, 10, 8, 6"` is an **ascending-load pyramid** — one weight per set, heavier as reps drop. `parseRange()` returns these as `repsPerSet`. Never to failure (RIR 2–3). |

Other audit notes:
- **Ramps live in the exercise *name*, not a field.** M&S Full Body and Bill Starr mark ramped lifts as `"Squats (Ramped)"` etc. Detect "(Ramped)" or honor the plan's `loadScheme`, and generate the warm-up ramp (60/80/100%); don't treat the listed sets as identical working sets.
- **Exercise substitutions are intentional — do NOT "fix" them.** Several plans deliberately swap a page's bodyweight move for a machine/equipment version (or vice-versa) to fit the app's exercise catalog. These are by design. The audit only validates *loading* (sets/reps/structure), never exercise selection. If a plan's exercise differs from the source page, that's a product choice, not a data bug.
- **Minor lossy details** (acceptable, flag only): ICF's "Bent Row on B is 10% lighter than A" isn't stored; a few assistance rep counts were filled in where the page left them open. These don't affect the engine materially.
- **Straight-set plans verified faithful:** PHUL, M&S Full Body (incl. the 1×20 squat), ICF 5×5 (incl. deadlift 1×5), 3-Day PPL, SHUL, 5-Day PPL, Fat Loss Inferno, 8-Wk Fat Loss Beginner, 12-Wk Fat Destroyer, Conditioning (Women), 12-Wk PPL (Women). Read `sets`/`reps` literally for these.

## What to build

Two pure functions plus the enrichment pass.

### A. Enrichment pass (one-time, offline)
Walk every plan in `excercises.json` and attach the per-exercise + per-plan fields shown in `phul-extended.json`. Derive them:
- `loadCategory` ← `classifyEquipment(exerciseLibrary[slug].equipment)`.
- `role` (`main` | `accessory` | `isolation`) ← compound vs isolation. Heuristic: `main` = the plan's primary barbell/compound lifts (often the first 1–2 per day, low rep target); `isolation` = single primary muscle + small equipment; else `accessory`. Use `primaryMuscles`/`secondaryMuscles` count as a signal.
- `loadMode` ← from the plan's progression model (see `plan-load-rules.md`): M5 main lifts = `percent1RM`; everything else = `rir`; linear/rep-goal/pyramid carry their own mode.
- `referenceLift` + `referencePct` for accessories/isolation that should seed off a main lift (see PHUL example).
- `restSec`, `increment{kg}`, `targetRIR`, `setScheme` (`straight` | `pyramid` | `ramped`), and for pyramids `repsPerSet: [...]`.
- At the plan level: `progressionModel` (M1–M5) + `progressionParams`, `deload`, `restByRole`, `defaultRIR` — values are in `plan-load-rules.md`.

Persist the enriched plans (extend `excercises.json` or emit a parallel `plans.enriched.json`).

### B. `getPrescription(plan, dayIndex, userProfile)` → per-session plan
For each exercise in the day, return the exact working sets:
```
[{ slug, isWarmup:false, weightKg, reps, targetRIR, restSec }, … ]
```
plus any warm-up ramp sets (`isWarmup:true`) generated separately so they never pollute progression logging. Algorithm per set:
1. Resolve the strength reference: M5 → `userProfile.lifts[refLift].trainingMaxKg`; RIR/double-progression → `userProfile.exerciseState[slug].workingKg`. If absent → cold start (step in guide §4 / `seedE1RM`).
2. Target reps = **bottom** of the parsed rep range (`parseRange`).
3. Ideal load: M5 → `TM × repsToPercent(targetReps)`; RIR modes → the stored `workingKg`; pyramids → per-set from `repsPerSet`.
4. `roundToEquipment(ideal, exerciseLibrary[slug].equipment, micro?)`.
5. Generate warm-up ramp (e.g. 60% ×5, 80% ×3) for `main` lifts.

### C. `applyProgression(plan, exercise, loggedSets, userProfile)` → updated state
After a session, read logged reps + RIR and update `userProfile`:
- Recompute `e1RM` from the top set via `estimate1RM` (use AMRAP/last set when available).
- Apply the plan's model: M1 add increment / −10% reset after `stallSessions`; M2 double-progression (top of range hit on all sets → +increment, reset to bottom); M3 reps→sets→weight; M4 rep-goal margins; M5 wave + TM bump per cycle, reset TM −10% on a missed AMRAP.
- Track `stallCount`; insert a deload per the plan's `deload` policy.

## Data model (extend as in `phul-extended.json`)

- **`loadConfig`** (global): `e1rmFormula: "fitbod_weight_dependent"` + `fitbodParams`, `repToPercent`, `rounding`, `seedRatiosByBodyweight`, `defaultTargetRIR`, `trainingMaxFactor`.
- **`userProfile`** (per user): `units`, `bodyweightKg`, `sex`, `ageYears`, `experience`, `equipment[]`/plate inventory, `lifts{slug→{e1rmKg,trainingMaxKg,source,updatedAt}}`, `exerciseState{slug→{workingKg,lastSession,stallCount}}`.

## Cold start (never-trained user) — required behaviour

If the user says they've never trained, **do not ask for a 1RM**. Call `seedE1RM({sex, ageYears, bodyweightKg, liftSlug})` (in the engine) to get a low-confidence estimate from untrained bodyweight-strength standards scaled by sex and age. Rules:
- It returns `{ e1rmKg, confidence:'low', recommendTest:true, note }`. **Surface a message that doing a calibration set (or entering a known lift) is recommended** for accuracy — but never force it.
- It returns `e1rmKg: null` for isolation/unknown movements (e.g. curls): seed those from a main lift via `referenceLift`/`referencePct` instead.
- Heed the `note` for minors/older beginners (start with the empty bar, extend warm-ups).
- The seed is provisional: the first 1–2 logged sets should overwrite it via `estimate1RM`.

## Edge cases (handle explicitly)

- **Bodyweight exercises** (`loadCategory: 'bodyweight'`): no external load; track progress as max reps; "Estimated Strength" = max reps in a set. Add load only if the user has a belt/vest.
- **Unilateral** (`reps` contains "Each"): prescribe per-side; double for volume math.
- **Pyramids** (40+ plans, e.g. reps `12,10,8,6`): `setScheme:'pyramid'`, `repsPerSet`; load increases each set; the heaviest set drives progression. Never to failure (RIR 2–3).
- **AMRAP / Failure** sets: don't assign a fixed rep count; record the result and feed it into `estimate1RM`.
- **Supersets** (`A1/A2/B1…` labels): keep pairing; rest applies after the pair.
- **Duration/distance** entries (`"60 min"`, `"40-80 Yards"`, slug `"cardio"`): not load-bearing — pass through as-is, no weight.
- **Alternates**: when a user swaps to an alternate slug, carry the same role/loadMode and re-resolve equipment + reference from `exerciseLibrary`.
- **Missing equipment in user inventory** → round to the nearest available; if a machine stack is unknown, fall back to 5 kg steps.
- **Units**: store/display per `userProfile.units`, but **run all math in kg** (Fitbod coefficients are kg-calibrated). Convert at the boundary with `lbToKg`/`kgToLb`.

## Engine API already provided (`weight-rep-engine.js`)

`estimate1RM(weightKg, reps)` · `weightForReps(e1rmKg, reps)` · `seedE1RM({sex,ageYears,bodyweightKg,liftSlug,experience})` · `ageFactor(age)` · `repsToPercent(reps)` · `classifyEquipment(equipmentArr)` · `roundToEquipment(weightKg, equipmentOrCategory, micro?)` · `parseRange(str)` · `lbToKg`/`kgToLb` · `epley1RM`/`brzycki1RM` (fallbacks only).

## Acceptance criteria

- Every set of every plan resolves to a concrete `{weightKg, reps}` (or a valid bodyweight/duration prescription) — no nulls, no unloadable weights.
- Progression is monotonic under "all target reps hit": weight (or reps) goes up; a documented reset fires after the configured stall.
- e1RM round-trips: `weightForReps(estimate1RM(w, r), r) ≈ w`.
- Switching to any `alternate` slug still yields a valid prescription.
- Cold-start users get a sensible first session and a "calibration recommended" flag.
- Unit tests cover each model (M1–M5), bodyweight, unilateral, pyramid, AMRAP, superset, and lb/kg users.

## Decisions to confirm with product before building

- Default units (kg vs lb) and whether to ask the user.
- Warm-up ramp scheme (sets/percentages) and whether to show it in-app.
- Whether cardio/stretching modules from the quiz are scheduled by this engine or handled separately.
- Deload UX: auto-insert vs prompt the user.
