# Methodology Notes — Why the Algorithms Work This Way (v2)

Compact record of the science + design decisions behind `03-algorithms/`. The
long-form background lives in the temp folder's `weight-assignment-guide.md`
and `plan-load-rules.md`; this file covers what v2 KEEPS, what it CHANGES, and
why.

## 1. e1RM estimation — Fitbod weight-dependent equation (kept, extended)

`1RM = w × (1 + (r−1)^0.85 / k(w))`, `k(w) = max(0.5, −2.55 + 4.58·ln w)`, w in kg.

Kept as primary: fit on 303,494 near-failure sets across 388 exercises
(arXiv:2603.17495), 17–22 % more internally consistent than Epley/Brzycki/
Wathen/Mayhew, and it models the fact that light-implement lifts "earn" more
%1RM per rep than heavy barbell lifts. Epley/Brzycki stay as cross-checks only.

**v2 extension — RIR crediting.** The equation expects near-failure sets, but
almost every prescribed set in the app targets RIR 1–3 by design. v1 fed
`estimate1RM(w, reps)` regardless, systematically low-balling the e1RM of a
user who obediently stopped 2 short of failure. v2 uses
`effectiveReps = reps + min(RIR, 4)` (capped at 15 total):

- a logged 8 @ RIR 2 is treated as a 10RM — consistent with the RIR/RPE
  validation literature (Zourdos et al. 2016, *JSCR*; Helms et al. on
  autoregulation);
- RIR credit caps at 4 because self-reported reserve beyond ~4 is unreliable;
- sets whose effective reps exceed 15 don't update the e1RM at all (the curve
  isn't trusted there), but `weightForReps` inverts the raw curve uncapped so
  20-rep prescriptions still get 20-rep weights.

## 2. Two load models (kept)

- **Model A — % of Training Max** (TM = 0.9 × e1RM) for low-rep main-lift work
  (5/3/1's waves). Reps→%1RM table is Epley-consistent, reliable to ~12 reps.
- **Model B — RIR-anchored working weight + double progression** for
  everything else. More reliable than %1RM at 8–15+ reps.

Rule of thumb (unchanged): reps ≤ 6 on a main barbell lift → A; otherwise → B.

## 3. Working-weight state — now keyed by (exercise × rep band)  ← v2

A "working weight" only means something *at a rep target*. The audit surfaced
real collisions in v1's single `workingKg` per slug: M&S Full Body prescribes
back-squat ×5 AND ×20 in the same workout; A/B-intensity days reuse movements
at different rep targets. v2 stores `working: { b5: 100, b20: 55 }` per slug
and migrates v1 profiles automatically (`migrateExerciseState`). All bands
stay mutually consistent because they derive from the same per-lift e1RM when
no band-specific history exists.

## 4. Cold start (kept) + known-RM onboarding (new, the priority fix)

Priority order for a starting weight remains: ① user-entered rep max →
② reference-lift fraction → ③ bodyweight/sex/age/experience seed table →
④ category floor. v1 implemented ②–④ but the app never ASKED for ①, even
though it dominates all other sources in accuracy and the source pages assume
it exists (Bill Starr: *"know your… real 5 rep max"*; 5/3/1 needs a 1RM;
6-Day starts from a 5–6RM). `calibration.mjs` supplies the whole flow:
`getCalibrationLifts(plan)` picks WHICH lifts to ask about (the plan's main +
reference lifts, ≤4 questions), `applyKnownLifts` validates and stores them as
`source: "user"`, and progression never silently lowers a user-entered max —
it flags `recalibrationSuggested` when logged reality is ≥15 % below it.

Seed table & age factor unchanged (untrained bodyweight-strength ratios by
sex, smooth age multiplier 0.9→1.0→0.6 across 18→25→80, ACSM/NSCA-consistent
conservative bias — autoregulation corrects upward fast, which is safer than
correcting downward after a failed heavy set).

## 5. Progression models M1–M5 (kept, 4 behavioural fixes)

The 16 plans still collapse into 5 models. v2 fixes where v1's implementation
diverged from the pages:

1. **Weekly cadence is once per week** (Bill Starr): the Friday PR triple is
   the driver; ISO-week gating stops the v1 bug of +2.5 % × 3 sessions/week.
2. **Pyramids progress on the ladder**, not on a min/max range they can never
   "top out" (they never could in v1 — 12·10·8·6 logged reps always failed the
   `allHit(12)` check).
3. **Double progression shows a moving target** (`nextReps`): UI prescribes
   last-achieved + 1 within the range instead of a frozen bottom-of-range.
4. **"Manageable → add weight" plans are M2, not M1** (Fat Destroyer,
   Conditioning): auto-incrementing a deficit beginner every session is how
   you generate junk failures in week 3.

Deload stays plan-specific policy + engine *flag* (never auto-applied); the
Conditioning plan's "break" is a full rest week (`method: "restWeek"`), which
is a UX event, not a weight modifier.

## 6. Equipment rounding — unit-aware  ← v2

v1 rounded in kg and converted at display, prescribing 137.8 lb to a lb-gym
user (unloadable: lb plates give 5 lb steps). v2 `roundLoadable()` rounds in
the user's unit space (kg: 2.5/1.25 micro barbell, 2 dumbbell, 5 stack;
lb: 5 barbell/dumbbell, 10 stack) and stores the kg mirror of the loadable
number, so math stays kg-canonical and every displayed weight is physically
loadable.

## 7. Warm-ups & ramps (fixed volume accounting)

Generic warm-up (50/70/85 % × 5/3/2) applies only to straight-set mains.
Plans that encode their own ramp (Full Body's "Ramped 5×5" = 2 ramp sets
INSIDE the listed count; Bill Starr's 10–15 % jumps to one top set) use the
plan's structure and suppress the generic ramp — v1 stacked both and
over-prescribed volume. Ramp sets are flagged `isWarmup + isRamp` so they
never pollute progression, matching the pages' "warm-ups are part of the
prescription, not the working weight" rule.

## 8. What v2 deliberately does NOT do (so nobody re-opens these)

- **No velocity/HRV/readiness autoregulation** — feedback chips + RIR logging
  cover the same need at our data quality. Revisit only with hardware.
- **No e1RM decay over detraining gaps** — flagged as future work in the
  integration guide (suggest: prompt recalibration after ≥21 idle days on a
  lift rather than decaying silently).
- **No per-gym plate inventories** — category steps are enough until the app
  grows an equipment editor; the hook (`equipment[]` on the profile) exists.
- **5/3/1 TM bump timing**: fires at the end of wave C so skipped deloads
  never stall progression; deload week then runs on the new TM (≤2 % heavier —
  immaterial, and many users skip it anyway).

## References

Fitbod weight-dependent 1RM equation — arXiv:2603.17495 (primary) ·
Epley 1985 · Brzycki 1993 *JOPERD* · Zourdos et al. 2016 *JSCR* (RIR/RPE) ·
Helms et al. (RIR-based autoregulation) · ACSM & NSCA position stands
(progression, beginner loading) · the 16 M&S plan pages (see
`../01-source-audit/plan-page-audit.md` for per-page findings).
