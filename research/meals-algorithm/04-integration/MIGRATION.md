# Migration — swap the app's v1 meal engine for v2

Keyed to the real files:
`src/engines/meal.ts`, `src/engines/meal-engine.js`, `src/data/food-db.json`,
`src/app/(tabs)/meals.tsx`. The public API is identical, so this is mostly a
file swap + a type update. Budget ~30 min.

## Current state (v1)

```
src/engines/meal.ts          → createEngine(require("../data/food-db.json"))
src/engines/meal-engine.js   → single ESM file (createEngine, verbatim v1)
src/data/food-db.json        → v1.1, 138 items, no portion / no fiber
src/app/(tabs)/meals.tsx     → mealEngine.computeTargets / daySummary /
                               suggestForRemaining / swapOptions
```

## Target state (v2)

```
src/engines/meal-engine/     → engine-core.js, targets.js, planner.js,
                               interactions.js, index.js, index.d.ts  (5 ESM modules)
src/data/food-db.json        → food-db.v2.json (184 items, portion + fiber_g)
src/engines/meal.ts          → import unchanged; FoodItem type extended
```

## Step 1 — drop in the engine modules

The app currently imports `createEngine` from `"./meal-engine"` (a file). Convert
that to a **folder** so the import still resolves to `./meal-engine/index`.

1. Delete `src/engines/meal-engine.js`.
2. Copy the five modules from `research/meals-algorithm/03-algorithms/` into a new
   `src/engines/meal-engine/` folder: `engine-core.mjs`, `targets.mjs`,
   `planner.mjs`, `interactions.mjs`, `index.mjs`, and `index.d.ts`.
3. Metro/Expo bundles ESM in `.js` cleanly; rename `.mjs → .js` and fix the
   intra-module import extensions in one pass (from `03-algorithms/`):

   ```bash
   mkdir -p ../../../src/engines/meal-engine
   for f in engine-core targets planner interactions index; do
     sed "s/\.mjs'/.js'/g" "$f.mjs" > "../../../src/engines/meal-engine/$f.js"
   done
   cp index.d.ts ../../../src/engines/meal-engine/index.d.ts
   ```

   (If you prefer to keep `.mjs`, instead change the one import in `meal.ts` to
   `from "./meal-engine/index.mjs"` and leave the files as-is.)

`src/engines/meal.ts` line ~6 stays:

```ts
import { createEngine } from "./meal-engine";   // now resolves to ./meal-engine/index.js
```

## Step 2 — replace the food DB

```bash
cp research/meals-algorithm/03-algorithms/food-db.v2.json src/data/food-db.json
```

`meal.ts` keeps `const foodDb = require("../data/food-db.json")`. The v2 JSON has
the same core fields plus `portion` and `fiber_g` (extra fields are harmless).

## Step 3 — extend the `FoodItem` type in `meal.ts`

Add the two new fields so TypeScript sees them (append to the `FoodItem`
interface, before the closing brace):

```ts
  fiber_g: number;
  portion: { unit: string; typical: number; max: number; bfMax: number; step: number };
```

`MealProfile` is **unchanged**. `computeTargets` now also returns `fiber_g` — no
call-site change needed, but you can surface it.

## Step 4 — UI touch-ups in `src/app/(tabs)/meals.tsx` (optional but recommended)

- Render portions as `portions × item.portion.unit` (e.g. `2 × roti`,
  `1.5 × cup`) instead of a bare number — reads naturally now.
- Add a **fiber** figure to the macro summary using `daySummary(...).fiber` and
  `targets.fiber_g`.
- Handle engine-added top-up slots: a slot may have `added: true` and
  `name === "Top-up Snack"` — render like any slot.
- `swapOptions` / `setPortions` are already wired; behaviour is now
  envelope-clamped (nothing to change).

## Step 5 — verify

1. Engine unit tests (source of truth):
   ```bash
   cd research/meals-algorithm/03-algorithms && node --test    # 10/10 green
   ```
2. In-app smoke: open the Meals tab for a few onboarding profiles (a cut, a big
   bulk, `ramadan`, a vegetarian) and confirm: no meal shows > 3 roti (≤ 2 at
   breakfast) or > 2 cups rice, no dish repeats within a day, fiber shows, and
   `fit.kcalPct` sits ~90–110 %.

## Rollback

Keep the v1 `meal-engine.js` + v1 `food-db.json` in git history. Reverting is a
file swap back; no data migration is involved (profiles and logs are unchanged —
the `MealProfile` and log shapes are identical between v1 and v2).

## Notes / gotchas

- **Don't hand-edit `food-db.json`** in the app — it's generated. To change foods,
  edit `research/meals-algorithm/03-algorithms/build-food-db.py`, re-run it, and
  re-copy. Otherwise the next research rebuild overwrites your edit.
- The engine is pure/stateless — the singleton in `meal.ts` is fine; you can also
  construct per-request on a server.
- Persist per user (unchanged from v1): `profile`, `seedSalt`, day logs, weigh-ins,
  `lastAdjustDate`, optional `recentItemUse`.
