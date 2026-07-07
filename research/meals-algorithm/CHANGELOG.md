# Changelog — meals-algorithm

## v2.0.0 — 2026-07-07

Full realism + reliability pass over the v1 meal engine
(`temp-meals-engine` / `src/engines/meal-engine.js`). Same `engine.*` API — a
drop-in replacement. See `04-integration/MIGRATION.md`.

### The headline fix — realistic portions

v1 stretched a single staple to absorb a meal's leftover calories, producing
impossible plates. Measured on a 2,160-profile sweep (`01-source-audit/`):

| Loophole | v1 | v2 |
|---|---:|---:|
| Staple = 4 in one meal (e.g. 4 roti at breakfast) | 22.2 % | **0 %** |
| Staple = 3–3.5 in one meal | 17.4 % | **0 %** |
| Rice ≥ 2.5 cups in one sitting | 14.4 % | **0 %** |
| Fractional discrete foods (e.g. "3.5 roti", "1.5 eggs") | 44.1 % | **0 %** |
| Single sitting > 1 kg of food | present | **0 %** |
| Same main dish twice in a day | 5.5 % | **0 %** |
| Calorie target met (all plans land 90–118 %) | ~88 % | **100 %** |
| Protein target met | ~100 % | **100 %** |

### Added — the realistic portion model (`03-algorithms/engine-core.mjs`)

- **`portion` envelope per food** (`unit`, `typical`, `max`, `bfMax`, `step`):
  how much a real person eats at one meal, in the food's own household unit.
  Roti ≤ 3 (≤ 2 at breakfast), rice ≤ 2 cups, biryani plate ≤ 1.5, egg ≤ 4
  (whole units only), etc.
- **`fitPortion`** fits portions inside the envelope + a remaining mass budget,
  so no single item can be inflated to hit a calorie number.
- **`maxSittingGrams` / `sittingMass`** — a per-sitting satiety cap (scaled by
  body size, goal, slot), with gravy/soup at 0.7× and drinks at 0.4× (water-heavy
  foods fill less). Guards against >1 kg meals.
- **`clampPortion`** — manual edits/swaps are clamped to the envelope.

### Changed — planner (`03-algorithms/planner.mjs`)

- **Overflow policy** (product decision: *redistribute → add snack → accept
  miss*): calories that don't fit the capped plate are redistributed across the
  plate, then placed into snack slots (adding up to a few realistic top-up
  snacks, capped at 4 eating occasions), and only then accepted as a ≤ ~10 %
  miss. Staples are never inflated past their cap.
- **No duplicate main within a day** — hard exclusion (was a soft penalty).
- **Ramadan** — iftar is now a small fixed ritual (dates + one light item),
  excluded from top-up fills; calories live in the post-iftar dinner + suhoor,
  with a post-taraweeh top-up snack if the day falls short. Shares rebalanced
  (iftar 15 % / dinner 47 % / suhoor 38 %).
- Plain rice is treated as a `staple` (pairs with a main), biryani/pulao as a
  self-contained `complete` — they now cap differently.

### Added — food DB v2 (`03-algorithms/food-db.v2.*`, 138 → **184 items**)

- **`fiber_g` on every item** (v1 had none) + a **daily fiber target**
  (14 g/1000 kcal) in `computeTargets`; `high_fiber` tag for items ≥ 6 g.
- **+46 common foods**: veg protein (rajma, soya keema, tofu, cottage cheese),
  everyday sabzi (aloo matar, gobi aloo, turai, tinda, methi aloo), egg curry,
  daal gosht, aloo keema, more fruit (grapes, papaya, pomegranate, pear, melon),
  besan chilla, daliya, coffee/black coffee, buttermilk, popcorn, makhana, etc.
- Macros **spot-verified against public references** (USDA, foodstruct,
  Pakistani calorie charts) and kept **Atwater-consistent** (kcal ≈ 4·P+4·C+9·F
  within 15 % for all items). Two new-item values corrected during testing
  (dates, coconut water); Raita fiber corrected.

### Changed — interactions (`03-algorithms/interactions.mjs`)

- `swapOptions`, `setPortions`, `suggestForRemaining` now respect the portion
  envelope (a user can't be handed or nudged toward an unrealistic plate).
- `daySummary` includes fiber; `adjustFromWeighIns` recomputes the fiber target.
- Search synonyms extended for new foods (angoor→grapes, anaar→pomegranate).

### Structure

- Split the single v1 file into ESM modules (`engine-core`, `targets`, `planner`,
  `interactions`, `index`) with a full `index.d.ts`, matching the
  `weight-reps-algorithms` folder convention.
- Added `engine.test.mjs` (`node --test`): 10 tests incl. a 360-profile realism
  sweep, DB integrity, exclusions/veg, Ramadan, swap/portion clamping, logging,
  weigh-in, and a pinning test for the exact reported "4-roti breakfast" bug.

### Kept unchanged (v1 was right)

BMR/TDEE/goal/protein math, protein-first scoring, the pure-function
architecture, and the entire `engine.*` API surface.

### Known follow-ups (ordered)

1. Micronutrients beyond fiber (sodium first — useful for Pakistani diets).
2. Restaurant/street-food portion tags (homemade vs. eaten-out calorie multiplier).
3. Per-food "typical" defaults surfaced in the UI as the initial portion.
4. Collect `heightCm`/`activity` in onboarding to drop the population fallbacks
   (see INTEGRATION_GUIDE §2).
