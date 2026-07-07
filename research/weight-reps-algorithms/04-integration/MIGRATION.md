# Migration — app's current engine (v1) → v2

Audience: the app developers. This is the **swap-in guide** for replacing the
engine currently shipping in `src/engines/` with the v2 engine in
`../03-algorithms/`. Read `INTEGRATION_GUIDE.md` first for the API surface; this
note is specifically *what in the app changes*, keyed to real files and lines
(as of the audit on 2026-07-06).

> **Why:** the app's `src/engines/prescription.js` header says it is "ported
> verbatim from temp-weight-rep-engine" — i.e. it **is** v1. Every "Was (v1)"
> row in `../CHANGELOG.md` describes code running in the app today. v2 makes the
> loads RIR-aware, rep-band-specific, unit-correct, faithful to each of the 16
> source pages, and adds the known-RM onboarding step.

Estimated effort: ~½ day. Most of the work is a mechanical file swap + one
profile-migration pass + deleting one now-obsolete block. The engine keeps the
same two entry points and (almost) the same signatures, so call sites barely
move.

---

## 1. What actually changes (the short version)

| Area | Today (v1, in `src/`) | After (v2) | App action |
|------|-----------------------|-----------|------------|
| Engine files | `weight-rep-engine.js` + `prescription.js` | `engine-core` + `prescription` + **`progression`** + **`calibration`** + `index` + `index.d.ts` | drop in, import from the `index` barrel |
| Plan data | `src/data/plans.enriched.json` (schema 1) | `plans.enriched.v2.json` (schema 2) | replace file, repoint `catalog.ts` |
| e1RM math | `estimate1RM(w, reps)` — RIR ignored | `estimate1RM(w, reps, rir)` | none — **RIR is already threaded** (see §6), it just starts counting |
| Working weight | one `exerciseState[slug].workingKg` | per rep-band `exerciseState[slug].working[band]` | migrate profiles (§5) + fix one block (§6) |
| Rounding | kg-rounded, converted at display | unit-aware loadable (`weightDisplay`+`unit`) | render `weightDisplay`/`unit` verbatim (§8) |
| Onboarding | seeds everyone from bodyweight/age | optional known-RM questions | add one step (§10) |
| Profile counters | — | `programWeek`, `pyramidMode` | app maintains them (§9) |

Nothing in the plan-picker, catalog helpers, meal/body/streak engines, or
navigation is affected. This is contained to the weight-rep engine, the store's
three call sites, the profile shape, and set rendering.

## 2. File & data swap

Put the seven v2 files in a dedicated folder so they stay together and keep
their `.mjs` extensions (Metro bundles plain ESM as-is; `index.d.ts` gives TS
consumers full types):

```
src/engines/wre/            ← new home for the v2 engine
  engine-core.mjs
  prescription.mjs
  progression.mjs
  calibration.mjs
  index.mjs
  index.d.ts
src/data/plans.enriched.v2.json   ← replaces plans.enriched.json (as an asset)
```

Do **not** ship `enrich-plans-v2.mjs`, `engine.test.mjs`, or `package.json` —
those are build/dev-time only. Regenerate the JSON with
`node enrich-plans-v2.mjs` whenever `excercises.json` changes; never hand-edit
the generated file.

Repoint the data loader — `src/engines/catalog.ts:10`:

```diff
- const raw = require("../data/plans.enriched.json");
+ const raw = require("../data/plans.enriched.v2.json");
```

`catalog.ts` already re-exports `raw.plans` / `raw.exerciseLibrary` /
`raw.loadConfig` as `PLANS` / `EXERCISE_LIBRARY` / `LOAD_CONFIG`, and all three
`getPrescription` call sites already pass `{ exerciseLibrary: EXERCISE_LIBRARY,
loadConfig: LOAD_CONFIG }`, so the data plumbing needs no other change. (Unit-
aware rounding is driven by `profile.units`, not `loadConfig` — the loadable-step
tables live inside `engine-core`; `loadConfig` still just supplies the optional
`warmupRamp`, so passing it stays harmless and correct.)

## 3. Imports

v2 splits progression into its own module, but the `index` barrel re-exports
everything, so consumers import from one place. Update the two store imports and
the projection import:

```diff
- import { getPrescription, applyProgression } from "@/engines/prescription";
+ import { getPrescription, applyProgression } from "@/engines/wre";
```

`roundToEquipment` (used in `src/store/index.ts` for the rating nudge) is still
exported for back-compat, but that block is being removed anyway (§6). New
helpers the app will want: `buildProfile`, `getCalibrationLifts`,
`applyKnownLifts`, `feedbackToLoggedSet` — all from `@/engines/wre`.

Call signatures are unchanged:
`getPrescription(plan, dayIndex, profile, { exerciseLibrary, loadConfig })` and
`applyProgression(plan, exercise, loggedSets, profile, { exerciseLibrary, date })`.
The three getPrescription sites (`store/index.ts:191`, `store/index.ts:508`,
`demo-seed.ts:65`, `projection.ts:49`) and the applyProgression sites
(`store/index.ts:330`, `demo-seed.ts:92`, `projection.ts:78`) keep working as-is.

## 4. Building the profile

Replace the hand-rolled `engineProfileFrom` (`src/store/index.ts:35`) with the
engine's `buildProfile`, which also sets the fields v2 needs (`programWeek`,
`pyramidMode`, `weeksSinceDeload`, `equipment`) and validates any known lifts:

```ts
import { buildProfile } from "@/engines/wre";

function engineProfileFrom(a: OnboardingAnswers, units: "kg" | "lb"): EngineUserProfile {
  const { profile } = buildProfile({
    units,
    bodyweightKg: a.weightKg,
    sex: a.gender,
    ageYears: a.age,               // exact age — the 40+ phase logic wants the number
    experience: a.level,
    goal: a.goal,                  // maps pyramidMode: fitness → 'flat', else 'ascend'
    knownLifts: a.knownLifts ?? [], // from the new onboarding step (§10); [] is fine
  });
  return profile as EngineUserProfile;
}
```

`buildProfile` returns `{ profile, applied, rejected }` — surface `rejected`
inline in onboarding if you collect known lifts (each has a human `reason`).

## 5. Migrating existing persisted profiles (workingKg → per-band)

Persisted profiles (`progress.engineProfile`, stored per plan) currently hold
`exerciseState[slug].workingKg` — a single number. v2 stores weights per rep
band under `exerciseState[slug].working[band]`. The engine migrates **lazily and
idempotently**: `migrateExerciseState` runs inside `getPrescription` /
`applyProgression`, and a legacy `workingKg` is preserved as `working._any` and
adopted by the first band that reads it, then rewritten under that band. So a v1
profile *opens and prescribes correctly with no migration code*.

Two things the lazy path does **not** backfill, so add a one-time pass when you
load a stored profile (bump a `profileSchema` marker so it runs once):

```ts
import { migrateExerciseState } from "@/engines/wre";

function upgradeProfileToV2(p: EngineUserProfile): EngineUserProfile {
  p.programWeek     ??= 1;                                  // 40+ phase driver (§9)
  p.weeksSinceDeload ??= 0;
  p.pyramidMode     ??= (storedGoal === "fitness" ? "flat" : "ascend");
  for (const slug of Object.keys(p.exerciseState ?? {})) {
    migrateExerciseState(p.exerciseState[slug]);            // {workingKg} → {working:{_any}, nextReps:{}, stallCount}
  }
  return p;
}
```

`migrateExerciseState` is safe to call on already-migrated state (no-op), so it
is fine to run on every load if you prefer not to track a schema marker.
`lifts[slug]` (`{ e1rmKg, trainingMaxKg, source, updatedAt }`) is unchanged
between v1 and v2 — no migration needed there.

## 6. Call-site fixes in the store

**(a) Delete the direct `workingKg` mutation — `src/store/index.ts:337–348`.**
After `applyProgression`, the store reaches into `st.workingKg` to nudge weight
at rating extremes:

```ts
const st = engineProfile.exerciseState[ex.slug];
if (st && st.workingKg > 0 && rating) { … st.workingKg = roundToEquipment(…) }
```

`st.workingKg` no longer exists in v2, so this block silently stops working
(`undefined > 0` is false). **Remove it.** It is now redundant: the 1–5 rating
is already mapped to RIR and fed to the engine (see (b)), and v2 credits that RIR
straight into the e1RM and the progression move — the autoregulation the block
was faking now happens natively. If product still wants an *extra* kick at the
extremes, do it through the engine instead of the raw field:

```ts
import { bandKey, readWorking, writeWorking } from "@/engines/wre";
// rating === 5 (too hard): shave the band the user just trained
const band = bandKey(exSets[0].reps);
const cur = readWorking(st, band);
if (cur) writeWorking(st, band, roundLoadable(cur * 0.95, ex.loadCategory, profile.units).kg);
```

**(b) RIR is already wired — just confirm it flows.** `src/store/index.ts:310`
maps `RATING_RIR = {1:4,2:3,3:2,4:1,5:0}` and passes `rir` on each logged set
(line 326). v1 threw it away; v2 uses it. **No change needed** — but expect a
behavior shift (§11). For a truer signal you can later replace the coarse rating
with an explicit per-set RIR chip via `feedbackToLoggedSet`.

**(c) `projection.ts` needs no change.** It reads `st.stallCount` (line 80),
which v2 preserves, and simulates with `rir: s.targetRIR` — both still valid.

## 7. Types to extend (`src/engines/types.ts`)

v2 emits a few more fields than the app's `PrescribedSet` declares. Either import
the engine's `index.d.ts` types or widen the app types:

```ts
export interface PrescribedSet {
  // …existing…
  unit: "kg" | "lb";              // NEW — render with weightDisplay
  band: string;                    // NEW — rep-band key
  targetReps: number | null;       // NEW
  isRamp?: boolean; isLeadIn?: boolean; isTopSet?: boolean; // NEW flags
  isPR?: boolean; isBackoff?: boolean;                       // NEW flags
}

export interface LoggedSet { /* …existing… */ rir?: number; } // NEW — carry RIR

export interface EngineUserProfile {
  // …existing…
  programWeek?: number;            // NEW (§9)
  pyramidMode?: "ascend" | "flat"; // NEW
}
```

`exerciseState` is already `Record<string, any>`, so the per-band shape change is
invisible to the type-checker (runtime migration in §5 handles it).

## 8. Rendering changes

- **Use `set.weightDisplay` + `set.unit` verbatim; never re-round.** They are
  already loadable in the user's system ("62.5 kg", "140 lb"). `ExerciseRow.tsx`
  (lines 38–41) already reads `weightDisplay` — good. The record screen
  (`src/app/record/[exIdx].tsx:23`) has its own kg-centric `weightDisplay()` and
  bumps weight by a hard-coded ±2.5 (lines 112–113, 165); switch it to the set's
  `weightDisplay`/`unit` and unit-aware steps (±2.5 kg / ±5 lb).
- **New flags → badges:** `isPR` (Bill Starr Friday triple — celebrate),
  `isTopSet` (highlight; drives progression), `isLeadIn`/`isRamp` (grey, exclude
  from logging by default), `isBackoff`.
- **`repsText`** already carries AMRAP / "/side" / durations — render it as-is.
- **`session.messages`:** now includes `phase` (40+ week/phase banner) alongside
  the existing `calibration` and `deload` types — surface all three.

## 9. Counters the app now owns

Two profile fields drive v2 behavior and are the app's to maintain:

- `programWeek` (1-based) — increment once per program week from start. Drives
  the 40+ plans' foundation → overload → strength phase RIR. Without it they sit
  in week-1 forever.
- `weeksSinceDeload` — increment weekly; reset to 0 when the user takes a
  deload/rest week. Drives scheduled-deload detection.

(These already existed only partially — `weeksSinceDeload` was optional and
`programWeek` is new. Set both in the §5 upgrade.)

## 10. Onboarding — the known-RM step

This is the feature the whole folder exists to add, and it is **not** in the app
today (no calibration module in `src/engines/`). Full UX in
`INTEGRATION_GUIDE.md §3`. In brief, after plan selection:

1. Also collect **units, bodyweight, exact age** (the quiz only knows "40+ or
   not"; seeding + phases want the number).
2. `getCalibrationLifts(plan, EXERCISE_LIBRARY)` → up to 4 lifts to ask about.
3. Optional card per lift: "I lifted [weight][kg/lb] for [reps]" (+ optional RIR),
   with a **Skip**.
4. Pass answers as `knownLifts` to `buildProfile` (§4); show any `rejected`
   reasons inline. Skipping everything falls back to the old seed behavior.

## 11. Behavior changes to expect (so QA isn't surprised)

- **Weights track truer maxes.** Because RIR now counts, sets logged with reps in
  reserve raise the e1RM they used to under-credit — expect slightly higher, more
  honest working weights for anyone who wasn't training to failure.
- **Same movement at different rep targets diverges.** Full Body's 5-rep and
  20-rep squats no longer share one weight.
- **lb users get loadable numbers** (multiples of 5 lb / 10 lb), not converted
  kg values.
- **40+ pyramid isolation sets show a real load**, not 0 (v1 had a light-load
  degeneracy; fixed in v2 — see CHANGELOG v2.0.1 B3).
- **40+ plans progress and shift RIR by phase** across weeks; SHUL's
  reps→sets→weight ladder now actually appears in the prescription.

## 12. Rollout & verification

Engine baseline (in the research folder): `cd ../03-algorithms && node
enrich-plans-v2.mjs && node --test engine.test.mjs` → **36/36 green**.

In-app smoke checks:

- [ ] A **v1-shaped stored profile** (has `exerciseState[slug].workingKg`) opens,
      prescribes, and progresses without error (migration §5).
- [ ] A fresh onboarding with **known lifts** seeds those lifts (source `"user"`);
      skipping them falls back to seeds.
- [ ] An **lb user** sees only loadable numbers on every plan.
- [ ] An **8-Week 40+** push day shows non-zero dumbbell-fly weights.
- [ ] Rating **1** and **5** still visibly autoregulate next session (via RIR now,
      not the deleted block).
- [ ] Deload / rest-week / phase messages render.
- [ ] Projection screen (`projection.ts`) still runs a clean multi-week forecast.

Keep all weight math in the engine — no component should compute or re-round a
load. If a screen needs a number, it comes from a `PrescribedSet`.
