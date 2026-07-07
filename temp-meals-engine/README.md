# Meal Engine — Developer Handoff

Pakistani-food meal suggestion and macro-tracking engine for the gym app. Framework-agnostic JavaScript with zero runtime dependencies. Works in the browser (`<script>`) or Node (`require`).

**Full algorithm design:** see [`ALGORITHM.md`](./ALGORITHM.md) (BMR/TDEE math, meal grammar, scoring, weigh-in adjustments, search).

**Working demo:** open [`meal-planner.html`](./meal-planner.html) in a browser — onboarding → daily plan → swap → log → track.

---

## What to integrate

| Priority | File | Purpose |
|----------|------|---------|
| **Required** | `meal-engine.js` | All business logic. This is the only code file you must wire into the app. |
| **Required** | Food DB (one format) | `pakistani_food_db.json` **or** `pakistani_food_db.js` — 138 Pakistani foods with macros. Pass the parsed object to `MealEngine.createEngine()`. |
| Recommended | `meal-engine.test.js` | 61 assertions + 200-profile robustness sweep. Run before/after integration changes. |
| Recommended | `ALGORITHM.md` | Design rationale, tuning knobs, persistence model, disclaimers. |
| Optional | `meal-planner.html` | Reference UI — copy interaction patterns, not production styling. |
| Optional | `pakistani_food_db.csv` | Spreadsheet-friendly view of the DB (same data as JSON). |
| Optional | `build_food_db.py` | Regenerates `.js`, `.json`, `.csv`, `.xlsx` after adding foods. Requires Python 3 + `openpyxl`. |

### Food DB format choice

- **React / bundler:** import `pakistani_food_db.json` or `pakistani_food_db.js`.
- **Browser without bundler:** use `pakistani_food_db.js` (sets `window.PAKISTANI_FOOD_DB`) to avoid fetch/CORS.
- **Backend (Node):** `require('./pakistani_food_db.js')` or read `pakistani_food_db.json`.

Each food item shape:

```json
{
  "id": 23,
  "name": "Chicken Karahi",
  "category": "Salan",
  "meal_times": ["lunch", "dinner"],
  "serving": "1 serving (2 pcs + gravy)",
  "serving_g": 250,
  "kcal": 380,
  "protein_g": 30,
  "carbs_g": 8,
  "fat_g": 25,
  "protein_source": "chicken",
  "tags": ["high_protein"]
}
```

`protein_source` is one of: `chicken`, `beef`, `mutton`, `fish`, `egg`, `dairy`, `plant`. Used for dietary exclusions and vegetarian mode.

---

## Quick start

```js
// Browser
// <script src="pakistani_food_db.js"></script>
// <script src="meal-engine.js"></script>
const engine = MealEngine.createEngine(window.PAKISTANI_FOOD_DB);

// Node
const MealEngine = require('./meal-engine.js');
const DB = require('./pakistani_food_db.js');
const engine = MealEngine.createEngine(DB);

// 1. User profile (from onboarding / workout quiz)
const profile = {
  userId: 'user-123',       // required — seeds deterministic plans
  gender: 'male',           // 'male' | 'female'
  age: 26,
  weightKg: 78,
  heightCm: 175,            // collect this; engine estimates if missing
  goal: 'muscle',           // reduce | lean | fitness | muscle | stronger | powerlifting
  pace: 'standard',         // relaxed | standard | aggressive
  trainingDays: 4,            // 0–7
  cardio: 'none',           // none | 2x | 3x
  activity: 'sedentary',    // sedentary | light | active
  mealsPerDay: '3+1',       // '3' | '3+1' | '3+2' | '2' | 'ramadan'
  dietExclusions: [],       // e.g. ['beef', 'mutton'] — see ALGORITHM.md
  chai: true,               // budget chai into breakfast
  targetWeightKg: null,     // optional
};

// 2. Daily macro targets
const targets = engine.computeTargets(profile);
// → { kcal, protein_g, carbs_g, fat_g, bmr, tdee, goalMode, rationale[], ... }

// 3. Suggested day plan
const plan = engine.generateDayPlan(profile, {
  date: '2026-07-03',
  recentItemUse: { 23: 1, 15: 2 },  // itemId → days ago (variety)
  seedSalt: 0,                       // bump to regenerate same day
});
// → { date, slots[], totals, targets, fit: { kcalPct, proteinPct } }

// 4. Logging (source of truth = what user actually ate)
const log = engine.createDayLog('2026-07-03');
engine.logPlanned(log, plan, 0);              // ate everything in slot 0
engine.logFood(log, { itemId: 68, portions: 2 });
engine.logFood(log, { name: 'Ghar ka khana', kcal: 400, protein_g: 20, carbs_g: 40, fat_g: 15 });

const summary = engine.daySummary(targets, log);
// → per-macro consumed / target / remaining / status (under | on-track | over)
```

---

## API reference (`engine.*`)

| Method | Description |
|--------|-------------|
| `computeTargets(profile)` | BMR (Mifflin-St Jeor) → TDEE → goal-adjusted kcal + protein/fat/carbs. Safety floors, ETA, rationale. |
| `generateDayPlan(profile, opts?)` | Full day: meal slots, portion-fitted items, gap fillers. Seeded RNG for stable reloads. |
| `generateWeekPlan(profile, opts?)` | 7-day plans with cross-day variety memory. |
| `swapOptions(profile, plan, slotIdx, itemIdx, n?)` | Ranked alternatives for one planned item (macro-matched portions). |
| `applySwap(plan, slotIdx, itemIdx, newItem, portions?)` | Replace item; recomputes slot/day totals. |
| `setPortions(plan, slotIdx, itemIdx, portions)` | Manual portion edit on a planned item. |
| `createDayLog(date)` | Empty log `{ date, entries[], nextId }`. |
| `logPlanned(log, plan, slotIdx, itemIdx?, portions?)` | Log suggested meal (whole slot or one item). |
| `logFood(log, entry)` | Log by `itemId` + `portions`/`grams`, or custom `{ name, kcal, protein_g, ... }`. |
| `removeLogEntry(log, entryId)` | Undo a log line. |
| `daySummary(targets, log)` | Consumed vs targets for the day. |
| `suggestForRemaining(profile, targets, log, n?, mealTime?)` | “What should I eat now?” — fits remaining macros. |
| `adjustFromWeighIns(profile, weighIns, lastAdjustISO?)` | Weekly calorie tweak from scale trend (≥4 weigh-ins, ≥14 days). |
| `searchFoods(query, n?)` | Roman-Urdu tolerant food search (`anda` → egg, etc.). |

All functions are **pure** (no hidden state). Safe to run client-side or server-side.

---

## What to persist per user

| Field | Why |
|-------|-----|
| `profile` | Onboarding answers — drives targets and filtering. |
| `seedSalt` | Integer; increment for “generate new plan” on the same date. |
| Day logs | `{ date, entries[] }` — what they actually ate. |
| Weigh-ins | `{ date, weightKg }[]` for adaptive adjustment. |
| `lastAdjustDate` | ISO date of last `adjustFromWeighIns` change. |
| `recentItemUse` | Optional `{ itemId: daysAgo }` for cross-day variety. |

**Important:** the **plan** is a suggestion; the **log** is truth. Summary and “remaining macros” read only the log.

---

## Verify before shipping

```bash
node meal-engine.test.js
```

Expected: `61 passed, 0 failed` (or current assertion count). The suite checks targets, cut/bulk plans, exclusions, Ramadan slots, swap, logging, search, and a 200-profile accuracy sweep.

---

## Integration checklist

- [ ] Collect `heightCm`, `activity`, `mealsPerDay`, `dietExclusions`, `chai`, `pace` in diet onboarding (extend existing workout quiz fields).
- [ ] Load food DB once at app init; create one engine instance (or per-request on server).
- [ ] Show `targets.rationale[]` on a “why these numbers” screen.
- [ ] Generate a fresh plan each calendar day; pass yesterday’s main/complete item IDs as `recentItemUse`.
- [ ] Separate UI for **suggested plan** vs **food log**; summary bar reads log only.
- [ ] Wire swap UI to `swapOptions` / `applySwap`.
- [ ] Food search → `searchFoods`; manual log → `logFood`.
- [ ] Optional: weigh-in screen → `adjustFromWeighIns`; show `reason` when targets change.
- [ ] Disclaimer copy: estimates, not medical advice; restaurant portions run 20–40% higher in fat.

---

## Adding or editing foods

1. Edit `ITEMS` in `build_food_db.py`.
2. Run: `python build_food_db.py`
3. Commit regenerated `pakistani_food_db.js`, `.json`, `.csv`.

Do **not** hand-edit the generated DB files — they are overwritten on rebuild.

---

## Tuning behaviour

Constants live in `meal-engine.js` (documented in `ALGORITHM.md`):

- `GOAL_CONFIG` — calorie % and protein g/kg by goal/pace
- `MEAL_PATTERNS` — slot names and calorie shares (`3+1`, `ramadan`, etc.)
- `PORTION_RULES` — min/max servings per food role
- Scoring weights in `macroFitScore` / variety penalty

Change these only with product sign-off; re-run tests after edits.

---

## Version

- Engine: `MealEngine.version` → `1.0.0`
- Food DB: `1.1` (138 items, `protein_source` field)
