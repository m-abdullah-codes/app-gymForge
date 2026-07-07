# research/meals-algorithm — Realistic Meal Engine (v2)

Research + final algorithm deliverables for the **diet/meals page**: pick a
realistic Pakistani-food day plan for a user and assign reliable calories &
macros. This folder is a research workspace — it is **not** bundled into the
app. Developers copy the files listed in
`04-integration/INTEGRATION_GUIDE.md` §1 into `src/engines/`.

**Status: ✅ v2 complete + verified (2026-07-07).** The current engine
(`temp-meals-engine`, byte-identical to `src/engines/meal-engine.js`) was
audited, the realism model was designed and built, the food DB was enriched +
expanded to **184 items**, and the test suite runs **green (10/10, incl. a
360-profile realism sweep)**. Re-running the pipeline reproduces the baseline;
do that after any change (the suite is the spec).

## The problem this fixes

The v1 engine sometimes prescribed impossible plates — most visibly **4 rotis at
breakfast**. The audit sweep found ~40 % of plans put 3+ staples in one meal and
14 % put 2.5+ cups of rice in one sitting, because a single staple was stretched
to absorb whatever calories were left in a meal.

```
Reported bug — male, 86 kg, reduce, 3 meals:
  v1 Breakfast:  2x Egg Whites  +  4x Whole-wheat Roti  +  Chai   ← nobody eats this
  v2 Breakfast:  2x Grilled Chicken Sandwich  +  Chai            ← realistic
```

Across a 2,160-profile sweep, **v2 drives every realism violation to 0** (no
staple over its cap, no oversized sitting, no duplicate main, no fractional
eggs) while keeping calories in **90–118 % of target** and protein always met.

## Folder map

```
meals-algorithm/
├── README.md                    ← you are here (status + how to resume work)
├── CHANGELOG.md                 ← v1 → v2: every fix, data change, addition
├── 01-source-audit/
│   ├── engine-audit.md          ← the v1 loopholes, root-cause analysis, accept criteria
│   └── repro-sweep.mjs          ← reproduces v1's numbers (run against the frozen engine)
├── 02-research-notes/
│   └── methodology.md           ← the science: targets math, portion envelopes,
│                                   satiety cap, overflow policy, nutrition verification
├── 03-algorithms/               ← ★ THE DELIVERABLE (dependency-free ESM + d.ts)
│   ├── engine-core.mjs          ← primitives + the realistic portion model
│   ├── targets.mjs              ← computeTargets (BMR/TDEE/macros + fiber)
│   ├── planner.mjs              ← generateDayPlan/Week: slots, portion-fit, gap fill
│   ├── interactions.mjs         ← swap, setPortions, logging, summary, suggest, weigh-in, search
│   ├── index.mjs / index.d.ts   ← createEngine factory + full TypeScript types
│   ├── food-db.v2.json/.js/.csv/.xlsx  ← GENERATED food DB (184 items)
│   ├── build-food-db.py         ← regenerates the DB (enrich + new foods); edit foods HERE
│   ├── engine.test.mjs          ← node --test; unit + 360-profile realism sweep
│   └── package.json             ← npm test / build-db
└── 04-integration/
    ├── INTEGRATION_GUIDE.md      ← ★ developers start HERE (wiring, onboarding, UI, DoD)
    └── MIGRATION.md              ← swapping the app's v1 engine in src/engines/ for v2
```

Upstream input (unchanged): `../../temp-meals-engine/` — the frozen v1 engine +
v1 DB. `build-food-db.py` reads the v1 DB as its base; nothing else depends on it.

## The 30-second summary of what v2 does

1. **Targets** (`computeTargets`) — unchanged, reliable v1 math (Mifflin-St Jeor
   BMR → conservative TDEE → goal-adjusted kcal, ISSN protein, safety floors)
   **plus a fiber target** (14 g/1000 kcal).
2. **Realistic plates** (`generateDayPlan`) — every food carries a `portion`
   envelope (`unit/typical/max/bfMax/step`); portions are fitted **inside** those
   caps and a per-sitting **satiety mass cap**. Overflow is redistributed across
   the plate → pushed to a snack → and only then accepted as a small miss.
   No duplicate main within a day. Ramadan iftar stays a small ritual.
3. **Everything else** (`swap`, `setPortions`, `logFood`, `daySummary`,
   `suggestForRemaining`, `adjustFromWeighIns`, `searchFoods`) carried over,
   now envelope-aware. **Same `engine.*` API as v1** → drop-in for the app.

## If you're a future session working here, do this

1. Read `CHANGELOG.md` (2 min) → you'll know exactly where v2 stands.
2. `cd 03-algorithms && python3 build-food-db.py && node --test` — green? You're
   at the known-good baseline.
3. Common jobs:
   - **Add/edit a food** → edit `NEW_ITEMS` (or the portion/fiber override
     tables) in `build-food-db.py`, re-run it, re-run tests. **Never hand-edit
     `food-db.v2.json`** — it's generated.
   - **A portion cap looks wrong** → change the food's `portion` block (override
     table in `build-food-db.py`) or the category default in
     `engine-core.mjs → CAT_ENVELOPE`; add/adjust a test assertion; re-run.
   - **Tune realism vs. target-hitting** → satiety cap is `maxSittingGrams`
     (engine-core), overflow/snack policy is `fillGaps` (planner). Both documented
     in `02-research-notes/methodology.md`.
   - **Compare against v1** → `node ../01-source-audit/repro-sweep.mjs`.
4. Rules of the folder: never hand-edit `food-db.v2.*` (regenerate); never edit
   `../../temp-meals-engine/` (frozen reference); every behaviour change lands
   with a test + a CHANGELOG line.
