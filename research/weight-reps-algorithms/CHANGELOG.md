# CHANGELOG — Weight × Reps Engine

## v2.1.0 — 2026-07-07 (loading instructions: per-side barbell, per-dumbbell)

Presentation-only addition: turns a prescribed/logged weight into instructions
a lifter can actually load. Does not touch progression, e1RM math, stored
profiles, or `plans.enriched.v2.json` — no re-enrich needed.

### Added

- `engine-core.mjs`: `classifyImplement()` — finer implement typing
  (standardBarbell / ezBar / trapBar / smithMachine / tBar / kettlebell /
  dumbbellPair / machine / cable / bodyweight) than `classifyEquipment()`'s
  5-bucket `LoadCategory`, read from the same per-exercise `equipment` array
  already in `exerciseLibrary`.
- `engine-core.mjs`: `getLoadingInstructions(weightDisplay, implement, units,
  opts)` — pure. Barbell-family: `(total − barWeight) / 2` per side, snapped
  to the smallest real plate (1.25 kg / 2.5 lb), clamped at 0 with an "empty
  bar" message below bar weight (never a negative plate number). Dumbbell
  pairs: passthrough, labeled "per dumbbell" — **the number is already
  per-hand internally** (`resolveWorking`'s `ideal *= 0.5`), so this does not
  halve it again. Kettlebell/T-bar/machine/cable: passthrough, unmodified —
  T-bar is loaded on one end, not split symmetrically, and isn't standardized
  across landmine vs. lever machines, so it isn't guessed at.
- `IMPLEMENT_WEIGHT` (kg + lb, native values, not kg-converted — matches the
  F9 lb-loadable philosophy): standard bar 20 kg/45 lb (the one true
  standard), EZ bar ~7.5 kg/15 lb, trap bar ~25 kg/55 lb, Smith machine
  ~10 kg/25 lb (approximate — counterbalance varies 0–20 kg by manufacturer;
  override via `getLoadingInstructions`'s `opts.barWeight`).
- `prescription.mjs`: every `PrescribedSet` now also carries `implement`,
  resolved via the new `implementFor()` with the SAME precedence
  `categoryFor()` already uses for rounding (`ex.loadCategory` override wins;
  only exercises resolving to the coarse `"barbell"` bucket get the finer
  regex classification) — the UI can never disagree with the engine about
  what a set's number means.
- 12 new tests: implement classification per raw equipment string, per-side
  math, empty-bar clamp, full-range plate-buildability check, lb-native bar
  weight, `barWeight` override, dumbbell/kettlebell/T-bar/machine passthrough,
  `loadCategory`-override precedence.

### Not changed on purpose

`weightKg`/`weightDisplay` — still the canonical total (barbell) / per-hand
(dumbbell) number progression and logging use; loading instructions are
derived from it at render time (app-side: `record/[exIdx].tsx`) and never
written back. No settings UI for a custom bar weight yet — `opts.barWeight`
exists in the function signature for when that's wanted. Smith machine and
T-bar defaults are best-guesses, not standards.

## v2.1.1 — 2026-07-07 (loading-instructions bugfixes)

Two user-reported bugs in the v2.1.0 loading captions, plus 3 more of the same
shape found by auditing every one of the 113 exercises actually used across
the 16 plans (not just the 2 reported).

### Fixed

- **Pull-up/chin-up showed a barbell "Empty bar (20 kg)" caption.** The
  bodyweight regex in `classifyEquipment()` and `classifyImplement()` only
  allowed an optional hyphen between "pull" and "up" (`pull-?up bar`), but the
  real data tags these `["Pull Up Bar"]` — a space, not a hyphen. Both
  classifiers fell through to the barbell default. Fixed the regex to
  `pull[\s-]?up bar` in both functions (`engine-core.mjs`/`.js`).
- **Skull crusher showed "20 kg bar" for what's an EZ-bar exercise everywhere.**
  Not a code bug — `exerciseLibrary["skullcrusher"].equipment` is genuinely
  tagged `["Barbell", "Flat Bench"]` (the straight-bar variant,
  `incline-barbell-skull-crusher`, is correctly tagged Barbell on purpose).
  Since hand-editing the generated/frozen data files is off-limits, added a
  slug-keyed `IMPLEMENT_OVERRIDE` table in `implementFor()`
  (`prescription.mjs`/`.js`) — same pattern as `LIFT_PATTERN`/`referencePct`
  elsewhere in this engine.
- **Proactive audit found 3 more exercises with the same failure mode**, all
  fixed via the same `IMPLEMENT_OVERRIDE` table: `chest-dip` (equipment
  `["Dip (Parallel) Bar"]` — the "(Parallel)" broke the plain "dip bar"
  substring match), `tricep-push-up` (equipment `[]` — enricher defaulted to
  barbell on nothing to go on), `reverse-grip-pull-down` (equipment
  `["Lat Pulldown"]` fell through to the barbell default despite every
  sibling pulldown — `lat-pulldown`, `v-bar-pulldown`, `wide-grip-lat-pulldown`
  — correctly resolving machine/cable).
- Added a `weightDisplay <= 0` guard at the top of `getLoadingInstructions()`
  as defense in depth: a bodyweight/duration set's weight is always 0/null,
  so no undiscovered classification gap can produce a bogus loading caption
  again.
- 4 new regression tests in `engine.test.mjs`: the pull-up/chin-up regex fix
  (unit + `getPrescription` integration under a worst-case stale
  `loadCategory`), all 4 `IMPLEMENT_OVERRIDE` entries, and the
  `weightDisplay <= 0` guard.

### Considered, not changed

`hip-thrust` and `side-lunge` both have empty equipment tags and
`loadCategory: "barbell"`, same shape as the bugs above — left as barbell
since it's a common, plausible convention for both movements even without an
explicit equipment tag, and there's no sibling-exercise evidence pointing the
other way (unlike `reverse-grip-pull-down`). Revisit if a user reports it.

## v2.0.1 — 2026-07-06 (verification pass)

First real run of the pipeline (the v2.0.0 files were authored while the sandbox
VM was down, so the enricher had never generated its output and the suite had
never executed). Generated `plans.enriched.v2.json` (16 plans, 385 exercises,
0 unresolved slugs) and ran `node --test engine.test.mjs`: **3 of 36 tests
failed on first run.** All three were real engine bugs, now fixed → **36/36
green**, reproducible from a clean `enrich` + `test`.

### Fixed

| ID | Fix | Was |
|----|-----|-----|
| B1 | `calibration.knownLiftToE1RM` now rejects high-rep known-RM entries. The trust guard compared `effectiveReps(reps,rir) > TRUST_REPS_MAX`, but `effectiveReps()` **clamps** its result to `TRUST_REPS_MAX`, so the guard was unreachable and a "225 lb × 20" onboarding entry was accepted as a trustworthy 1RM. Now compares **raw** effective reps (`reps + min(rir,4)`). | every high-rep RM entry silently accepted → inflated seed |
| B2 | `buildProfile`/`applyKnownLifts` consequently reject the bad entry (fell out of B1). | high-rep known lifts polluted the profile |
| B3 | `prescription.mjs` pyramid branch floors each set to the category's lightest loadable weight. Isolation movements with no history/reference (e.g. Incline Dumbbell Flys in the 40+ plans) fell to the dumbbell floor (4 kg); feeding that tiny load through `estimate1RM`→`weightForReps` lands in the **non-monotonic k-floor regime** of the Fitbod curve, whose inversion returned a spurious sub-kg root that rounded to **0 kg**. | some 40+ pyramid isolation sets prescribed weight 0 (unloadable) |

B1/B2 matter most: the known-RM intake is the whole reason this folder exists,
and its input validation didn't actually validate. The INTEGRATION_GUIDE §3
promise ("rejected entries come back with a `reason`") is now true.

### Note for future sessions

`effectiveReps()` in `engine-core.mjs` intentionally clamps to `TRUST_REPS_MAX`
for the e1RM math. Do **not** use it for range/trust checks — compute raw
effective reps (see `knownLiftToE1RM`). The pyramid weight floor (B3) is a
guard against `weightForReps` degeneracy at very light loads; if the light-load
e1RM curve is ever revisited, that floor can be reconsidered.

## v2.0.0 — 2026-07-06 (this folder)

Full re-audit of all 16 live M&S plan pages (see `01-source-audit/`), then a
fine-tuned rewrite of the v1 engine from `temp-weight-reps-engine/`. The v1
folder stays untouched as reference; **v2 in `03-algorithms/` is the version
to integrate.**

### Fixed (engine behaviour vs the source pages)

| ID | Fix | Was (v1) |
|----|-----|----------|
| F1/P2 | Working weights keyed by **(exercise × rep band)** with automatic v1-profile migration | one `workingKg` per slug — Full Body's 5-rep and 20-rep squats shared a weight |
| P1 | e1RM updates credit reported **RIR** (`effReps = reps + min(rir,4)`, trust-capped at 15) | every non-failure set under-estimated the max |
| F3/P3 | **Bill Starr**: real Mon/Wed/Fri structures (ramp→top set, capped Wednesday squat, Friday +2.5 % PR triple + 1×8 back-off); progression = the Friday triple, gated to once per ISO week; majority-stall reset ≈ 3 weeks back | generic warm-up + N flat working sets; +2.5 % applied EVERY session (≈ +7.5 %/wk) |
| F4 | **Full Body "(Ramped)"**: listed sets include the 60 %/80 % ramp; generic warm-up suppressed | 5 working sets + 3 extra warm-up sets (over-volume) |
| P4 | **Pyramids progress** (ladder targets hit → +increment on the heaviest-set anchor; 3 misses → −10 %) | 40+ plans never progressed weight at all |
| F2/P6 | **M3 (SHUL)** state (`curReps`/`curSets`) feeds back into prescriptions; added sets cap at the page's `setsMax` | state was written but never read; sets could exceed the page |
| F5/P9 | **rampAcrossSets** (3-Day PPL, 12-Wk PPL W): 85 %/92.5 % lead-in sets, success judged on top-weight sets | all sets at one weight |
| F6/P5 | **Moving rep target** for double progression + bodyweight (`nextReps`: last achieved + 1 in range) | always prescribed the bottom of the range |
| F7/P7 | **loadOffsetPct** — ICF Workout-B row at 90 %, never drives the shared weight | the 10 %-lighter rule was lost |
| F8 | **40+ plans**: phase-based target RIR (foundation → overload → strength) via `programWeek`; pyramid `ascend`/`flat` modes per the page's two goals | single static RIR; ascend only |
| F9 | **Unit-aware loadable rounding** (lb: 5 lb bar/DB, 10 lb stacks) | kg-rounded weights displayed as unloadable lb numbers |
| — | `weightForReps` inverts the raw curve (no trust cap) so 20-rep work gets 20-rep weights | 20-rep sets got 15-rep weights |
| — | duration entries no-op in progression; AMQRAP wording; deload `restWeek` method (Conditioning) | — |

### Changed (data, `enrich-plans-v2.mjs` → `plans.enriched.v2.json`, schema 2)

- 12-Wk Fat Destroyer: **M1 → M2** ("when manageable, add weight").
- Whole Body Conditioning: **M1 → M2 + fixedTarget** (build reps first);
  deload = full **rest week**.
- SHUL: hypertrophy-day rest override (all lifts 45–60 s).
- ICF: Workout-B row `loadOffsetPct: 0.9`.
- Full Body: `rampScheme {includedRampSets: 2, pcts: [0.6, 0.8]}`.
- 3-Day PPL, 12-Wk PPL W: `rampAcrossSets: true`.
- Both 40+ plans: `phases[]`, `pyramidDefaultMode: "ascend"`.
- Bill Starr: `resetWeeks: 3`.
- `loadConfig.rounding` now has kg AND lb tables; documents RIR crediting.

### Added

- `calibration.mjs` — **onboarding known-RM intake** (`getCalibrationLifts`,
  `knownLiftToE1RM`, `applyKnownLifts`, `buildProfile`), explicit
  `recalibrateLift`, feedback-chip helpers (ported from the demo, now
  flag-preserving so Bill Starr progression works through chips).
- `index.d.ts` — full TypeScript surface for the strict-TS app.
- `engine.test.mjs` — 30+ unit tests pinning every fix above + 2 dataset
  acceptance tests (all 16 plans, cold & calibrated users, kg & lb).
- `progression.change.details.recalibrationSuggested` — logged reality ≥15 %
  below a user-entered max.

### Unchanged on purpose

Fitbod weight-dependent e1RM as primary (Epley/Brzycki fallbacks) · reps→%1RM
table · TM = 0.9 × e1RM · seed ratio table + age factor · M4/M5 mechanics
(verified faithful) · deload-as-flag philosophy (app owns the UX) · 5/3/1 TM
bump at end of wave C (documented rationale in `02-research-notes/`).

## v1 — temp-weight-reps-engine/ (reference)

Original brief, guides, dataset scrape pipeline, engine, demo, 15/15 tests.
Superseded by v2 for the algorithm files; still canonical for
`excercises.json` (the scraped plan+exercise dataset) and the scrape/append
workflow (`NEXT_SESSION_PROMPT.md`).
