# Weight & Rep Assignment Engine — Developer Handoff

This folder contains a **complete, tested engine** that turns workout-plan exercises (sets/reps only) into concrete **weight × reps per set, per user**, and progresses load over time. It is pure JavaScript with no UI dependencies — integrate it into your app backend or frontend as needed.

---

## What to send your developer

### Bundle A — Code (required)

| File | Role |
|------|------|
| `weight-rep-engine.js` | Math primitives: 1RM estimation, cold-start seeding, reps↔%1RM, equipment rounding, range parsing |
| `weight-rep-prescription.mjs` | Main engine: `getPrescription()` + `applyProgression()` |
| `weight-rep-prescription.test.mjs` | 15 unit + acceptance tests |
| `package.json` | ES modules config; `npm test` / `npm run enrich` |
| `scripts/enrich-plans.mjs` | Offline script that enriches raw plans → `plans.enriched.json` (run when plans change) |

### Bundle B — Data (required at runtime)

| File | Role |
|------|------|
| **`plans.enriched.json`** | **Primary runtime file.** All 16 plans with load/progression metadata, global `loadConfig`, `userProfileTemplate`, and full `exerciseLibrary` |
| `excercises.json` | Raw source plans (sets/reps only). Needed only if you add or edit plans and want to regenerate `plans.enriched.json` |

> **Minimum viable handoff:** Bundle A + `plans.enriched.json`.  
> Include `excercises.json` if the developer will maintain or extend the plan catalog.

### Bundle C — Documentation (strongly recommended)

| File | Read when |
|------|-----------|
| `README-WEIGHT-REP-ENGINE.md` | **Start here** (this file) |
| `weight-assignment-guide.md` | Understanding how rep targets become weights for a specific user |
| `plan-load-rules.md` | The 5 progression models (M1–M5) and which plan uses which |
| `phul-extended.json` | Fully worked schema example for one plan (PHUL) |
| `DEV_BRIEF_weights_reps.md` | Original product spec, edge cases, acceptance criteria |
| `ENGINE_README.md` | Implementation notes, defaults, and test coverage summary |

### Do not send

- `demo/` — local demo UI only (optional reference, not required for integration)
- `node_modules/` — not needed (zero npm dependencies)
- Fitbod scraping scripts, meal planner, quiz HTML — unrelated to this engine

---

## Quick start

```bash
# Verify everything works (requires plans.enriched.json in the same folder)
npm test
# → 15/15 tests pass

# After editing excercises.json, regenerate enriched plans
npm run enrich
```

**Requirements:** Node.js 18+ (uses native ES modules and `node:test`).

---

## How it fits in your app

```
Quiz selects plan
       ↓
Load plan object from plans.enriched.json
       ↓
getPrescription(plan, dayIndex, userProfile)  →  show user today's sets
       ↓
User completes workout, logs sets + RIR
       ↓
applyProgression(plan, exercise, loggedSets, userProfile)  →  save updated userProfile
```

Your app owns:
- Persisting `userProfile` per user (DB / local storage)
- UI for displaying prescriptions and logging results
- Plan selection (quiz output → plan name → lookup in `plans.enriched.json`)

The engine owns:
- Resolving weight for every set (cold start → autoregulated)
- Warm-up ramp generation for main lifts
- All five progression models
- Equipment rounding, unit conversion, edge cases

---

## API

```js
import { getPrescription, applyProgression } from "./weight-rep-prescription.mjs";

const { plans, exerciseLibrary, loadConfig } = enrichedData; // from plans.enriched.json
const plan = plans.find(p => p.plan.includes("PHUL"));
const userProfile = {
  units: "kg",           // or "lb" (math always runs in kg)
  bodyweightKg: 80,
  sex: "male",
  ageYears: 30,
  experience: "beginner",
  lifts: {},             // slug → { e1rmKg, trainingMaxKg, source, updatedAt }
  exerciseState: {},     // slug → { workingKg, stallCount, cycleWeek, … }
};

// Before a session
const session = getPrescription(plan, 0, userProfile, {
  exerciseLibrary,
  loadConfig,
  applyDeload: false,    // set true to return a lighter deload session
});

// session.sets[] — each set:
// { slug, name, role, loadMode, isWarmup, setIndex,
//   weightKg, weightDisplay, reps, repsText, targetRIR, restSec, note? }
// session.messages[] — e.g. calibration recommended, deload due
// session.deloadDue — boolean

// After the user logs working sets (warm-ups ignored)
const { userProfile: nextProfile, change } = applyProgression(
  plan,
  exercise,              // the enriched exercise object from the plan
  loggedSets,            // [{ weightKg, reps, rir?, isWarmup? }]
  userProfile,
  { exerciseLibrary }
);
// Persist nextProfile; change describes what moved (weight/reps/TM bump/etc.)
```

---

## Data shapes

### `plans.enriched.json` (top level)

```jsonc
{
  "loadConfig": { /* global: repToPercent, rounding, seed ratios, warmup ramp, … */ },
  "userProfileTemplate": { /* empty template for new users */ },
  "plans": [ /* 16 enriched plan objects */ ],
  "exerciseLibrary": { /* slug → name, equipment, muscles, instructions */ }
}
```

Each enriched plan adds:
- `progressionModel` — `"M1"` … `"M5"`
- `progressionParams`, `deload`, `restByRole`, `defaultRIR`
- Per exercise: `role`, `loadMode`, `loadCategory`, `setScheme`, `targetRIR`, `increment`, `referenceLift`, `referencePct`, `repsPerSet` (pyramids), etc.

See `phul-extended.json` for a fully annotated single-plan example.

### `userProfile` (persist per user)

| Field | Purpose |
|-------|---------|
| `units` | `"kg"` or `"lb"` — display only; all math is kg |
| `bodyweightKg`, `sex`, `ageYears`, `experience` | Cold-start seeding |
| `lifts[slug]` | Main-barbell e1RM + Training Max (for M5 / percent-based work) |
| `exerciseState[slug]` | Working weight + stall/cycle state (for RIR / double-progression work) |

---

## The 5 progression models

| Model | Used by | Behaviour |
|-------|---------|-----------|
| **M1** Linear | ICF 5×5, M&S Full Body, Bill Starr, conditioning | +increment when reps hit; −10% reset after stall |
| **M2** Double progression | PHUL, PPL plans, fat-loss, 40+ pyramids | Hold weight until top of rep range hit on all sets, then +increment |
| **M3** Reps→Sets→Weight | SHUL | Add reps, then a set, then weight at plateau |
| **M4** Rep-goal / volume | 6-Day Powerbuilding | Total rep goal across sets; margin-based jumps |
| **M5** % Training Max wave | Jim Wendler 5/3/1 | Weekly % wave; AMRAP last set; TM bump each cycle |

Full plan→model mapping and parameters: `plan-load-rules.md`.

---

## How weights are resolved

1. **Stored state** — `exerciseState[slug].workingKg` or `lifts[slug].e1rmKg` / `trainingMaxKg`
2. **Reference lift** — accessories seed from a parent lift via `referenceLift` + `referencePct`
3. **Bodyweight standard** — `seedE1RM()` for never-trained users (low confidence; engine flags `calibration recommended`)
4. **Category floor** — empty bar / lightest stack for pure isolation with no reference

All weights pass through `roundToEquipment()` so prescriptions are always loadable (2.5 kg barbell steps, 5 kg machines, etc.).

---

## Edge cases handled

- Bodyweight exercises (track reps, no load)
- Unilateral / per-side (`"10 Each"`)
- Pyramids (`reps: "12, 10, 8, 6"`)
- AMRAP / Failure sets (result feeds e1RM)
- Duration / distance / cardio (passed through, no weight)
- Supersets (each move prescribed independently)
- Exercise alternates (re-resolve equipment + reference)
- lb/kg users (math in kg, convert at display boundary)
- Warm-up ramps for main lifts (`isWarmup: true` — exclude from progression logging)

---

## Maintaining plans

When new plans are added to `excercises.json`:

```bash
node scripts/enrich-plans.mjs   # or: npm run enrich
```

This regenerates `plans.enriched.json` without modifying the source file. Re-run tests after regeneration:

```bash
npm test
```

The enrichment script derives `role`, `loadMode`, `referenceLift`, etc. heuristically. Plans with special structures (`loadScheme` on Bill Starr, 5/3/1, 6-Day Powerbuilding, 40+ pyramids) are handled explicitly — see `DEV_BRIEF_weights_reps.md` § "Plan-data fidelity".

---

## Test coverage (15 tests)

| Test | What it verifies |
|------|------------------|
| e1RM round-trip | `weightForReps(estimate1RM(w,r), r) ≈ w` |
| Acceptance (cold + populated) | Every working set of all 16 plans → concrete loadable prescription |
| Alternate swap | Any alternate slug still valid |
| Cold start | Sensible first session + calibration flag |
| M1–M5 | Each progression model behaves correctly |
| Bodyweight / unilateral / pyramid / AMRAP / superset / lb | Edge cases |

---

## Integration checklist

- [ ] Load `plans.enriched.json` at app startup (or per request)
- [ ] Store and hydrate `userProfile` per user from your DB
- [ ] Call `getPrescription()` when user opens a workout day
- [ ] Display `weightDisplay` + `repsText` + `targetRIR` + `restSec`
- [ ] Show `session.messages` (calibration recommended, deload due)
- [ ] On set completion, call `applyProgression()` with logged reps + RIR
- [ ] Persist updated `userProfile` after each exercise (or end of session)
- [ ] Do **not** log warm-up sets (`isWarmup: true`) into progression
- [ ] Handle `loadMode: "duration"` / cardio entries without expecting weight

---

## Questions?

Read in this order:
1. This README
2. `weight-assignment-guide.md` — the "why" of weight assignment
3. `plan-load-rules.md` — the "why" of progression
4. `phul-extended.json` — the "what" of enriched schema
5. `weight-rep-prescription.mjs` — the "how" (implementation)

The engine is dependency-free and framework-agnostic. Port to TypeScript, wrap in an API route, or call directly from React Native — the functions are pure and side-effect free except for mutating the returned `userProfile` copy.
