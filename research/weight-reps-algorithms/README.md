# research/weight-reps-algorithms — Weight & Reps Engine (v2)

Research + final algorithm deliverables for assigning **exact weight × reps
per set, per user, per plan** and progressing them over time. This folder is
research workspace: it is NOT bundled into the app. Developers copy the files
listed in `04-integration/INTEGRATION_GUIDE.md` §1 into the app.

**Status: ✅ v2 complete + verified (2026-07-06).** All 16 live M&S plan pages
re-audited, engine fine-tuned, tests written **and now run green**. The dataset
was generated (`plans.enriched.v2.json`, 16 plans, 0 unresolved slugs) and
`node --test 03-algorithms/engine.test.mjs` passes **36/36**. Three bugs the
suite surfaced on its first real run are fixed and recorded as **v2.0.1** in
`CHANGELOG.md` (two were in the known-RM validation this folder exists to add).
Re-running the pipeline from scratch reproduces the green baseline; do that
after any change (the suite is the spec).

## Folder map

```
weight-reps-algorithms/
├── README.md                  ← you are here (status + how to resume work)
├── CHANGELOG.md               ← v2 vs v1: every fix, data change, addition
├── 01-source-audit/
│   └── plan-page-audit.md     ← per-plan verification against the LIVE pages
│                                 (which fetch method works per page, findings)
├── 02-research-notes/
│   └── methodology.md         ← the science + design decisions (e1RM formula,
│                                 RIR crediting, rep bands, model fixes, non-goals)
├── 03-algorithms/             ← ★ THE DELIVERABLE (dependency-free ESM + d.ts)
│   ├── engine-core.mjs        ← primitives: e1RM(+RIR), rounding(kg/lb), parse, state
│   ├── prescription.mjs       ← getPrescription(plan, dayIndex, profile, opts)
│   ├── progression.mjs        ← applyProgression(plan, exercise, logged, profile)
│   ├── calibration.mjs        ← onboarding known-RMs, feedback chips, recalibrate
│   ├── index.mjs / index.d.ts ← entry point + full TypeScript types
│   ├── enrich-plans-v2.mjs    ← regenerates plans.enriched.v2.json from excercises.json
│   ├── plans.enriched.v2.json ← GENERATED (git-ignore if desired; rebuild anytime)
│   ├── engine.test.mjs        ← node --test; unit + 16-plan acceptance
│   └── package.json           ← npm run enrich / npm test
└── 04-integration/
    ├── INTEGRATION_GUIDE.md   ← ★ developers start HERE (wiring, onboarding
    │                             known-RM question, rendering, logging, DoD)
    └── MIGRATION.md           ← swapping the app's current v1 engine in
                                  src/engines/ for v2 (file swap, profile
                                  migration, call-site fixes, keyed to real lines)
```

Upstream inputs (unchanged, in `../../temp-weight-reps-engine/`):
`excercises.json` (scraped plans + exercise library — still the single source
the enricher reads), the v1 engine (reference), guides, and the scrape
workflow (`NEXT_SESSION_PROMPT.md`) for adding plan #17+.

## The 30-second summary of what v2 does

1. **Onboarding**: `buildProfile` + known rep maxes (`getCalibrationLifts` →
   `applyKnownLifts`) — the previously-missing question. Skippable; falls back
   to reference-lift/bodyweight seeding.
2. **Prescribe**: `getPrescription` → concrete, loadable, unit-aware sets for
   any day of any of the 16 plans (waves, ramps, pyramids, rep-goals,
   supersets, bodyweight, cardio passthrough), with calibration/deload/phase
   messages.
3. **Log & progress**: `applyProgression` per exercise → per-model updates
   (M1 linear, M2 double, M3 reps→sets→weight, M4 rep-goal, M5 TM wave,
   pyramid, bodyweight), RIR-aware e1RM tracking, stall/deload handling.

## If you're a future session working here, do this

1. Read `CHANGELOG.md` (2 min) → you'll know exactly where v2 stands.
2. `cd 03-algorithms && node enrich-plans-v2.mjs && node --test engine.test.mjs`
   — green? You're at the known-good baseline.
3. Common jobs:
   - **A plan was added/edited in `excercises.json`** → re-run the enricher; if
     the plan is genuinely new, add a row to `PLAN_TABLE` in
     `enrich-plans-v2.mjs` (else it gets generic-M2 defaults) and a line to the
     audit table after reading its page (JS-heavy pages need the browser —
     the fetch-method log is at the bottom of `01-source-audit/plan-page-audit.md`).
   - **A progression rule looks wrong** → check the plan's row in
     `01-source-audit/plan-page-audit.md` first (page truth), then the model in
     `progression.mjs`; add a pinning test before changing behaviour.
   - **Developers report an integration gap** → extend
     `04-integration/INTEGRATION_GUIDE.md`; keep the engine UI-agnostic.
   - **Known follow-ups** (ordered) live in `INTEGRATION_GUIDE.md` §8:
     e1RM staleness prompt, per-gym equipment inventories, tempo cues as
     fields, quiz goal-question for 40+ users.
4. Rules of the folder: never hand-edit `plans.enriched.v2.json` (regenerate);
   never edit `../../temp-weight-reps-engine/` (frozen reference); every
   behaviour change lands with a test + a CHANGELOG line.
