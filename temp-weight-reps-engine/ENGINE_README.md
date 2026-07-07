# Weight & Rep Assignment Engine

Implements the brief in `DEV_BRIEF_weights_reps.md`: turn each plan's `sets`/`reps`
into an exact **weight × reps per set, per user**, and progress it over time.
Pure, testable functions — no UI. Built on the provided primitives in
`weight-rep-engine.js` (1RM math, seeding, equipment rounding, range parsing).

## Files

| File | What it is |
|------|------------|
| `scripts/enrich-plans.mjs` | One-time enrichment pass. Reads `excercises.json`, derives the load/progression fields, writes `plans.enriched.json`. |
| `plans.enriched.json` | **Generated.** All 16 plans enriched + a global `loadConfig` + a `userProfileTemplate`. The engine consumes this. |
| `weight-rep-prescription.mjs` | The engine: `getPrescription()` and `applyProgression()`. |
| `weight-rep-prescription.test.mjs` | 15 unit + acceptance tests (`node --test`). |
| `weight-rep-engine.js` | Provided primitives (unchanged). |
| `package.json` | `"type":"module"`; `npm run enrich`, `npm test`. |

## Run

```bash
node scripts/enrich-plans.mjs          # regenerate plans.enriched.json
node --test weight-rep-prescription.test.mjs   # 15/15 pass
```

## API

```js
import { getPrescription, applyProgression } from "./weight-rep-prescription.mjs";

// Per-session prescription (working sets + warm-up ramp sets)
const session = getPrescription(plan, dayIndex, userProfile, { exerciseLibrary, loadConfig });
// session.sets = [{ slug, name, role, loadMode, isWarmup, setIndex,
//                   weightKg, weightDisplay, reps, repsText, targetRIR, restSec, note? }, …]
// session.messages = [{ type:"calibration"|"deload", … }]   session.deloadDue = bool

// After the user logs the working sets, update their state
const { userProfile: next, change } = applyProgression(plan, exercise, loggedSets, userProfile, { exerciseLibrary });
// loggedSets = [{ weightKg, reps, rir?, isWarmup? }]   (warm-ups ignored)
```

`userProfile` (per the template): `{ units, bodyweightKg, sex, ageYears, experience,
equipment[], lifts{slug→{e1rmKg,trainingMaxKg,source}}, exerciseState{slug→{workingKg,stallCount,cycleWeek,…}} }`.

## The 5 progression models

Each plan is tagged `progressionModel` M1–M5; the engine handles the rest.

- **M1 Linear** (ICF 5×5, M&S Full Body, Bill Starr, conditioning) — +increment every session reps are hit; −10 % reset after the stall. Bill Starr progresses **weekly** (+2.5 %).
- **M2 Double progression** (PHUL, both PPLs, fat-loss plans, 40+ pyramids) — hold weight until the **top** of the range is hit on all sets, then +increment and reset to the bottom.
- **M3 Reps→Sets→Weight** (SHUL) — at a plateau add reps, then a set, then weight.
- **M4 Rep-goal / total volume** (6-Day Powerbuilding) — beat the total-rep goal by a little → small jump, by a lot → big jump; AMRAP back-off at −20 %.
- **M5 % of Training Max wave** (5/3/1) — loads are % of TM (=90 % of e1RM); 4-week wave; last set AMRAP; +TM each cycle; −10 % TM on a missed AMRAP.

## How a weight is resolved (cold start → autoregulated)

1. **Stored** `exerciseState[slug].workingKg` (or `lifts[slug]` e1RM/TM) if the user has history.
2. **Reference seed** — accessories/isolation derive from a main lift via `referenceLift` + `referencePct` (e.g. incline DB ≈ 0.45 × bench working, per dumbbell). A per-session cache means the reference is resolved/seeded once and shared, so cold-start accessories stay consistent with their parent lift.
3. **Bodyweight-standard seed** (`seedE1RM`) scaled by sex/age — flagged `confidence:'low'`, `recommendTest:true` (the session surfaces a "calibration recommended" message; never forced).
4. **Category floor** for pure isolation with no reference (empty bar / lightest stack).

All math runs in **kg** (Fitbod coefficients are kg-calibrated); display converts to lb at the boundary. Every weight is passed through `roundToEquipment` so it is always loadable.

## Edge cases handled

Bodyweight (track max reps, no load) · unilateral (per-side, `/side`) · pyramids
(ascending load / descending reps, heaviest set drives progression, RIR 2–3) ·
AMRAP/Failure (no fixed reps; result feeds e1RM) · duration/distance/cardio
(passed through, no weight) · supersets (each move prescribed with its own rest) ·
alternates (swap re-resolves equipment + reference) · lb/kg users.

## Decisions defaulted (from the brief's "confirm with product" list)

- **Units:** kg default, configurable per `userProfile.units` (math always kg).
- **Deload:** policy stored per plan; engine **flags** `deloadDue` and the app decides UX. Pass `{ applyDeload:true }` to have `getPrescription` return the lighter session.
- **Warm-up ramp:** main lifts only, 50 % ×5 / 70 % ×3 / 85 % ×2 (in `loadConfig.warmupRamp`); emitted as `isWarmup:true` sets so they never pollute progression logging.
- **Cardio / stretching modules:** passed through as `loadMode:"duration"` (not load-bearing); scheduling of quiz add-ons is left to the app, not this engine.

## Enrichment notes

Role/loadMode/reference/increment are **derived heuristically** and validated against the
hand-authored `phul-extended.json` (PHUL roles match 24/24). The three plans with a
`loadScheme` (Bill Starr, 6-Day, 5/3/1) carry it through and override literal sets/reps;
the 40+ comma-ladder reps become `setScheme:"pyramid"` with `repsPerSet`. The script is
schema-driven, so plans appended later inherit sensible defaults (generic M2) automatically.

## Test coverage (15/15)

e1RM round-trip · **acceptance**: every working set of all 16 plans resolves to a concrete,
loadable `{weightKg, reps}` (cold + populated users) · alternate-swap validity ·
cold-start calibration flag · M1 · M2 (monotonic) · M3 · M4 · M5 · bodyweight ·
unilateral · pyramid · AMRAP · superset · lb vs kg.
