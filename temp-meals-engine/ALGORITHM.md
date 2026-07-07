# Meal Suggestion & Macro Tracking Algorithm

Design document for the diet/meals page of the gym app. Everything described here is implemented in `meal-engine.js` (framework-agnostic, zero dependencies) and demonstrated end-to-end in `meal-planner.html`.

## Files

| File | Purpose |
|---|---|
| `meal-engine.js` | The algorithm. UMD module — `<script src>` in any frontend, or `require()` in Node. |
| `meal-planner.html` | Working single-file demo: onboarding → daily plan → swap → log → track. Open in a browser. |
| `pakistani_food_db.js/.json/.csv/.xlsx` | Food DB v1.1 (138 items). `.js` build loads without fetch/CORS. |
| `build_food_db.py` | Regenerates all DB formats. v1.1 adds `protein_source` + 8 lean/side items. |
| `meal-engine.test.js` | 61-assertion test suite incl. a 200-profile robustness sweep. Run: `node meal-engine.test.js`. |

## 1. Onboarding data the engine consumes

From the existing workout quiz: `gender`, `goal`, `trainingDays`, plus `age` and `weightKg` you already collect. The extended diet onboarding (implemented in the demo) adds:

| Field | Why |
|---|---|
| `heightCm` | Required for BMR. Without it the engine falls back to a population estimate (170 cm M / 157 cm F) — collect it. |
| `activity` (sedentary / light / active) | Job & daily life dominate energy expenditure, not the gym hour. |
| `mealsPerDay` (`3`, `3+1`, `3+2`, `2`, `ramadan`) | Meal-slot structure, incl. intermittent fasting and Ramadan (Suhoor/Iftar/Dinner). |
| `dietExclusions` | Any of `beef, mutton, chicken, fish, egg, dairy` — matched against `protein_source` in the DB. Selecting all meats = vegetarian mode (daals get promoted to protein mains). |
| `chai` (yes/no) | Chai is budgeted honestly into breakfast — untracked tea is a classic silent diet-killer. |
| `pace` (relaxed / standard / aggressive) | Scales deficit/surplus. |
| `targetWeightKg` (optional) | ETA estimate, protein basis on cuts, and direction override if it contradicts the goal. |

## 2. Daily targets — `computeTargets(profile)`

1. **BMR** — Mifflin-St Jeor: `10·kg + 6.25·cm − 5·age + (M: +5 / F: −161)`.
2. **TDEE** — `BMR × AF` where `AF = base(activity: 1.2/1.35/1.5) + 0.035·trainingDays + cardio(0/0.025/0.04)`, clamped 1.2–1.9. Deliberately conservative: apps that award big multipliers for "going to the gym" systematically overfeed users.
3. **Calorie adjustment by goal × pace** (% of TDEE):

| Goal | relaxed | standard | aggressive | protein g/kg |
|---|---|---|---|---|
| reduce | −12% | −20% | −25% | 2.0 |
| lean | −10% | −15% | −20% | 2.2 |
| fitness | 0 | 0 | 0 | 1.6 |
| muscle | +8% | +12% | +18% | 1.8 |
| stronger | +5% | +8% | +12% | 1.8 |
| powerlifting | +5% | +10% | +15% | 1.8 |

4. **Safety rails** — hard floors 1200 kcal (F) / 1500 kcal (M); deficit capped at 25%; surplus capped at 25%. Protein capped at 35% of calories, floored at RDA 0.8 g/kg. On a cut with a target weight, protein is based on the midpoint of current and target weight (feed the goal body, not the fat).
5. **Fat** — 25% of calories (28% at maintenance), floor 0.5 g/kg. **Carbs** — remainder, floor 50 g.
6. **Extras** — water `35 ml/kg (+350 ml on 4+ training days)`, fiber `14 g/1000 kcal` (estimate only; DB has no fiber field yet), `expectedWeeklyChangeKg = 7·(kcal−TDEE)/7700`, and `etaWeeks` to target weight. A human-readable `rationale[]` is returned for the "why these targets" UI.

Protein numbers follow ISSN guidance (1.4–2.0 g/kg general; higher while cutting to protect muscle).

## 3. Day plan generation — `generateDayPlan(profile, opts)`

**Slots.** The day is split by eating pattern, e.g. `3+1` → Breakfast 25%, Lunch 30%, Snack 15%, Dinner 30%. Ramadan → Iftar 20%, Dinner 45%, Suhoor 35% (Suhoor may also draw from dinner foods, as people eat full meals then).

**Roles.** Every DB item is auto-classified once: `staple` (roti, rice), `main` (salan, BBQ, eggs), `complete` (biryani, pulao, daal-chawal, sandwiches — self-contained meals), `side` (daal, sabzi, raita, salad), `extra` (fruit, nuts, snacks), `drink`. Vegetarian users get protein-rich sides (daals, paneer) promoted to mains.

**Candidate combos per slot** follow Pakistani meal grammar:
- Breakfast: `main + staple` (anda + roti), or a `complete` (oats, murgh cholay), egg-only for low-carb.
- Lunch/Dinner: `main + staple (+ side)` — karahi + roti + raita; or `complete (+ raita/salad)` — biryani + raita; cut users also get low-carb `main + side` plates.
- Snacks: 1–2 extras; Iftar is dates + fruit/yogurt by tradition.

**Portion fitting.** Each item scales in 0.5-serving steps within role limits (roti 0.5–4, mains 0.5–2 …) to absorb the slot's remaining budget — this is how one algorithm serves a 1,300-kcal cut and a 3,300-kcal bulk with the same foods.

**Scoring.** `score = macroFit + healthBonus − varietyPenalty + jitter` where macroFit penalises protein *under*-shoot 4× harder than overshoot, healthBonus weights `healthy` tags strongly on cuts, and varietyPenalty suppresses items used today or in the last 3 days (`generateWeekPlan` threads this memory across 7 days). Suggestion filters: no sweets ever auto-suggested; no fried food on cuts; exclusions and dislikes always respected. Swapping/logging is never filtered — users can eat what they eat.

**Determinism with variety.** The RNG is seeded with `userId|date|seedSalt`: reloading the page gives the same plan; tomorrow differs; "New plan" bumps `seedSalt`.

**Filler pass.** After all slots, day-level gaps are closed with small foods: protein gap ≥12 g → egg whites/whey/yogurt; fat gap ≥40% → almonds/peanuts; calorie gap ≥6% → fruit/roti. Fillers are marked so the UI can badge them as "top-up".

Measured accuracy across a 200-random-profile sweep: worst-case day lands within ~9% of calorie target and ≥80% of protein target (typical days: ±5% kcal, 100–125% protein).

## 4. Swap — `swapOptions` / `applySwap`

Alternatives must share the item's role cluster (mains ↔ completes are interchangeable: karahi+roti ↔ biryani), pass the same dietary filters, and fit the slot's meal time. Each candidate's portions are auto-fitted to macro-match the item being replaced; results are ranked by weighted kcal+protein distance and returned with `deltaKcal` / `deltaProtein` for the UI. `applySwap` recomputes slot, day and fit totals.

## 5. Logging & tracking — the source of truth is what the user *ate*

- `logPlanned(log, plan, slotIdx, itemIdx?)` — one tap for "I ate what you suggested".
- `logFood(log, {itemId, portions})` or `{itemId, grams}` — anything from the DB, searched.
- `logFood(log, {name, kcal, protein_g, carbs_g, fat_g})` — fully custom (ghar ka khana with rough macros).
- `daySummary(targets, log)` — per macro: consumed / target / remaining / % / status (`under`, `on-track` 90–110%, `over`).
- `suggestForRemaining(profile, targets, log, n, mealTime?)` — the "what should I eat now?" feature: protein-first picks that fit inside the *remaining* calories, deduplicated by category, aware of the current meal time. Returns nothing when the day is essentially full.

## 6. Adaptive weekly adjustment — `adjustFromWeighIns(profile, weighIns, lastAdjustISO)`

Static calculators drift from reality; this closes the loop. With ≥4 weigh-ins spanning ≥14 days (and ≥7 days since the last change), it compares the actual weekly trend (first-half avg vs last-half avg) against `expectedWeeklyChangeKg`:

- Cut stalling (losing <50% of expected) → −125 kcal. Losing too fast (>160%) → +100 kcal to protect muscle.
- Bulk stalling → +125 kcal. Gaining too fast (fat risk) → −100 kcal.
- Maintenance drifting ±0.25 kg/wk → ∓100 kcal.

Changes are absorbed by carbs (protein and fat stay put) and floors always apply. Returns `{adjusted, deltaKcal, reason, targets}` — show `reason` to the user; trust comes from transparency.

## 7. Search — `searchFoods(query)`

Roman-Urdu tolerant: lowercase, strip punctuation, collapse repeated letters (`daal`→`dal`), synonym table (`anda`→egg, `murgh`→chicken, `chawal`→rice, `kela`→banana …), then substring + token-prefix scoring.

## 8. Integration notes

```js
// React example
import './pakistani_food_db.js';           // or fetch the .json
import './meal-engine.js';
const engine = MealEngine.createEngine(window.PAKISTANI_FOOD_DB);

const targets = engine.computeTargets(profileFromOnboarding);
const plan    = engine.generateDayPlan(profile, { date, recentItemUse });
```

- **State to persist per user:** `profile`, `seedSalt`, day logs (`{date, entries[]}`), weigh-ins, `lastAdjustDate`, and optionally `recentItemUse` (itemId → days ago) for cross-day variety. All engine functions are pure/stateless, so they run identically client-side or server-side.
- **Plan vs log are separate.** The plan is a suggestion; the log is the truth. The summary and remaining-macro suggestions read only the log.
- **New day:** generate a fresh plan (same profile, new date) and pass yesterday's item IDs as `recentItemUse` for variety.
- **Disclaimers:** show "estimates, not medical advice" — values assume homemade preparation (restaurant versions run 20–40% higher in fat); recommend professional guidance for users under 18, pregnant, or with medical conditions. The engine clamps age 13+ and applies calorie floors, but UI copy matters too.

## 9. Extending

- **Add foods:** append to `ITEMS` in `build_food_db.py`, run it — `protein_source`, `high_protein` tag and all four formats regenerate.
- **Tune behaviour:** goal table (`GOAL_CONFIG`), slot shares (`MEAL_PATTERNS`), portion limits (`PORTION_RULES`), scoring weights (`macroFitScore`) are all small, documented constants at the top of their sections.
- **Future ideas:** fiber/sodium fields; budget tags (street food vs premium); a weekly "cheat allowance" that borrows calories from other days; barcode/photo logging feeding into `logFood`; per-slot reminder notifications.
