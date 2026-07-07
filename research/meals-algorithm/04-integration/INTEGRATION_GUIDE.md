# Integration Guide — Meal Engine v2

Developers start here. This is what to copy into the app, how to call it, what to
collect in onboarding, and how to render it. The engine is **framework-agnostic,
dependency-free ESM** and keeps the **same `engine.*` API as v1**, so the current
`src/engines/meal.ts` singleton and `src/app/(tabs)/meals.tsx` call sites keep
working. For the exact file-swap, see `MIGRATION.md`.

## 1. What to copy into the app

| From `03-algorithms/` | To (suggested) | Purpose |
|---|---|---|
| `engine-core.mjs`, `targets.mjs`, `planner.mjs`, `interactions.mjs`, `index.mjs` | `src/engines/meal-engine/` | The engine (5 ESM modules). |
| `index.d.ts` | `src/engines/meal-engine/` | TypeScript types. |
| `food-db.v2.json` | `src/data/food-db.json` (replace) | 184-food DB with `portion` + `fiber_g`. |

Do **not** copy `build-food-db.py`, tests, or `.csv/.xlsx` into the app bundle —
they stay in research. (`.js` DB build is only for non-bundler/browser use.)

## 2. Onboarding data the engine consumes

Unchanged from v1 — the `MealProfile` in `src/engines/meal.ts` already matches:

```ts
{ userId, gender, age, weightKg, heightCm, goal, pace, trainingDays,
  cardio, activity, mealsPerDay, dietExclusions, dislikedFoodIds, chai, targetWeightKg }
```

- `goal`: `reduce | lean | fitness | muscle | stronger | powerlifting`
- `pace`: `relaxed | standard | aggressive`
- `activity`: `sedentary | light | active` (daily life, **not** the gym hour)
- `mealsPerDay`: `3 | 3+1 | 3+2 | 2 | ramadan`
- `dietExclusions`: any of `beef, mutton, chicken, fish, egg, dairy` — selecting
  all meats = vegetarian mode (daals/paneer/tofu promoted to protein mains)
- `chai`: budget a cup into breakfast honestly (untracked chai is a silent diet-killer)

**Still worth collecting** (engine falls back gracefully if missing): `heightCm`
(else 170 M / 157 F population estimate — collect it for accurate BMR), and
`activity` (else sedentary). No new onboarding fields are required for v2.

## 3. Core calls (unchanged signatures)

```js
import { mealEngine } from "@/engines/meal";              // singleton, as today

const targets = mealEngine.computeTargets(profile);
// → { kcal, protein_g, carbs_g, fat_g, fiber_g, bmr, tdee, waterMl, rationale[], ... }
//   NEW in v2: fiber_g target.

const plan = mealEngine.generateDayPlan(profile, {
  date: "2026-07-07",
  recentItemUse: { 23: 1, 15: 2 },   // itemId → days ago (cross-day variety)
  seedSalt: 0,                        // bump for "generate a new plan" same day
});
// → { date, slots[], totals, targets, fit:{ kcalPct, proteinPct } }
```

Each `plan.slots[i].items[j]` is `{ item, role, portions, macros, filler?, swapped? }`.
`item.portion` now carries `{ unit, typical, max, bfMax, step }` — use `unit` to
render the household serving (e.g. `2 × roti`, `1.5 × cup`, `3 × egg`).

Slots can include an engine-added **`added: true`** snack ("Snack" / "Top-up
Snack") when realistic meals couldn't hold the day's calories — render it like any
other slot.

## 4. The rest of the API (unchanged, now envelope-aware)

`generateWeekPlan`, `swapOptions`/`applySwap`, `setPortions` (clamps to the
food's realistic range — a user can't set 6 rotis), `createDayLog`, `logFood`,
`logPlanned`, `removeLogEntry`, `daySummary` (**now includes `fiber`**),
`suggestForRemaining`, `adjustFromWeighIns`, `searchFoods`. Full signatures in
`index.d.ts`; `../../temp-meals-engine/ALGORITHM.md` documents the v1 behaviour
that still holds.

## 5. Rendering notes

- **Portions read naturally now.** Show `portions × unit` (`2 × roti`,
  `1.5 × cup rice`, `4 × egg`). No more "3.5 roti".
- **Show the fiber ring/target** alongside kcal/protein/carbs/fat (`targets.fiber_g`,
  `daySummary().fiber`).
- **"Why these numbers"** screen → `targets.rationale[]` (now mentions fiber).
- **Plan vs. log are separate.** The plan is a suggestion; the log is the truth.
  `daySummary` / `suggestForRemaining` read only the log.
- **Disclaimer copy** (still required): "estimates, not medical advice; homemade
  values — restaurant/oily versions run 20–40 % higher in fat." Recommend a
  professional for under-18 / pregnant / medical conditions.

## 6. What changed that the UI should know about

1. **No impossible plates.** Roti ≤ 3 (≤ 2 at breakfast), rice ≤ 2 cups, eggs are
   whole, no meal exceeds a satiety mass cap, no main repeats within a day.
2. **Honest calorie fit.** For very high targets on few meals, the engine adds
   realistic top-up snacks (up to ~4 eating occasions) and may land a few percent
   under target rather than prescribe a 4th roti — surface `fit.kcalPct` so the
   user sees it. If a user consistently sits under target, nudge them toward a
   `3+2`/`ramadan`-style split.
3. **Fiber** is a first-class target now.

## 7. Definition of Done

- [ ] v2 modules + `food-db.v2.json` copied in; `mealEngine` singleton builds.
- [ ] `MealProfile` unchanged; `FoodItem` type extended with `portion` + `fiber_g`
      (see `MIGRATION.md`).
- [ ] Meals screen renders `portions × unit`; fiber shown in targets + summary.
- [ ] Swap / manual-portion UI still wired (now envelope-clamped).
- [ ] Disclaimer copy present.
- [ ] `node --test` green in `research/meals-algorithm/03-algorithms/`.

## 8. Known follow-ups (see CHANGELOG for the ordered list)

Sodium & other micros; restaurant-portion multiplier; surfacing each food's
`typical` as the default portion; dropping height/activity fallbacks once
onboarding always collects them.
