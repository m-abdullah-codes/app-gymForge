# Source Audit — `temp-meals-engine` (v1.0.0)

Audit of the meal engine currently ported into `src/engines/meal-engine.js`
(byte-identical to `temp-meals-engine/meal-engine.js` except the module wrapper).
Goal: find why plans are unrealistic ("4 roti at breakfast") and every related
loophole, before rebuilding. All numbers below are reproducible from the scripts
noted; run them against the **frozen v1** engine, not the v2 deliverable.

## How this audit was run

A sweep of **2,160 profiles** — every combination of `gender × goal × pace ×
mealsPerDay × activity` at 4 body weights (48/67/86/105 kg), plus targeted
traces. Each generated day plan was scanned for portion realism, sitting mass,
target fit, and variety. Reproduce with `node 01-source-audit/repro-sweep.mjs`
(copied from the scratch scripts used here).

## Headline finding (the reported bug)

A clean minimal reproduction:

```
Profile: male, 86 kg, goal=reduce, pace=relaxed, activity=light, mealsPerDay=3
[Breakfast]  budget 715 kcal / 52 g protein
   2x Egg Whites            = 136 kcal, 28 g protein   (130 g each)
   4x Whole-wheat Bran Roti = 440 kcal, 16 g protein   (40 g each)
   1x Chai                  =  60 kcal,  2 g protein
```

**Nobody eats 4 rotis with egg whites at breakfast.** A big, hungry man tops out
around 3 roti *at lunch/dinner*; breakfast is typically 1–2 roti or 1–2 paratha.

## Loophole counts (share of 2,160 plans)

| # | Loophole | Count | Share | Severity |
|---|----------|------:|------:|----------|
| L1 | Staple = **4** in one meal (roti/naan/paratha) | 480 | **22.2 %** | High |
| L2 | Staple = 3–3.5 in one meal | 376 | **17.4 %** | High |
| L3 | Fractional counts ≥ 2.5 (e.g. "3.5 roti") | 953 | 44.1 % | Medium |
| L4 | Rice ≥ 2.5 cups in one sitting | 311 | 14.4 % | High |
| L5 | Single sitting > 1050 g solid food | 69 | 3.2 % | Medium |
| L6 | Same main dish twice in one day | 118 | 5.5 % | Low |
| L7 | Iftar multiplies extras (e.g. "3× banana, 3× soup") | (Ramadan) | — | Medium |
| L8 | Calorie miss > 12 % (mostly Ramadan / female floor) | 4 | 0.2 % | Low |

Combined, **~40 % of all plans put 3+ staples in a single meal.** Good news
from the same sweep: **protein target is essentially always met** (0 misses at
< 80 %), and calorie fit is otherwise tight (kcal miss > 12 % only 0.2 %). The
engine's *targets* are sound; its **portioning** is what breaks realism.

## Root-cause analysis

### RC1 — One staple absorbs the entire slot residual  *(drives L1, L2, L4)*
`buildSlot()` fits the main first, then calls `bestPortion(staple, residual)`
which searches 0.5→4 servings to *minimise leftover budget*. With a low-calorie
staple (bran roti = 110 kcal, brown rice = 215 kcal/cup) and a 700+ kcal slot,
the math wants 4 roti / 3 cups rice. There is no notion that bread and rice have
a realistic ceiling **per meal**, independent of the budget.

### RC2 — Portion rules are global and unit-blind  *(drives L1, L4)*
```js
PORTION_RULES = { staple: [0.5, 4, 0.5], ... }   // min, max, step
```
`4` is applied identically to (a) breakfast and dinner, and (b) a 40 g roti and
a 160 g cup of rice. "4 servings" means 4 rotis (fine-ish at dinner, absurd at
breakfast) **or** 4 cups of rice (640 g — absurd anywhere). One rule cannot
govern foods whose natural serving sizes differ 4×.

### RC3 — No stomach-volume / total-mass ceiling  *(drives L5)*
Nothing limits the total grams in one sitting, so bulk plans reach 1.1–1.24 kg
of solid food in a single meal (2 mains + 4 cups rice + salad). Satiety is real;
a plan that ignores it won't be followed.

### RC4 — Breakfast isn't culturally down-weighted  *(drives L1 at breakfast)*
Pakistani breakfast staples are paratha (1–2) or 2 roti or an egg dish — not 4
roti. The engine treats breakfast staples exactly like dinner staples.

### RC5 — 0.5 steps produce unrealistic counts for discrete foods  *(L3)*
Half a roti is real; **3.5 roti** is not how anyone eats or logs. Discrete
breads/eggs should round to whole units above ~2; only genuinely divisible foods
(rice, salan gravy, yogurt) should keep half steps.

### RC6 — Overflow policy dumps remainder into the staple  *(drives L1)*
When the main is capped (mains max 2) and budget remains, 100 % of the remainder
goes to the single staple. There is no rule to instead grow the side, add a
second protein, or push calories to a snack slot. *(Product decision for v2:
redistribute across the plate → then add/grow a snack → accept a small miss
last.)*

### RC7 — Iftar scales every "extra" up to fill the slot  *(L7)*
The Ramadan iftar branch pairs dates with one extra and portion-fits it, landing
on "3× banana" or "3× clear soup". Iftar should be a small fixed ritual (dates +
fruit/yogurt + water), with calories carried by the post-iftar dinner.

### RC8 — Variety memory only *nudges*  *(L6)*
`varietyPenalty` subtracts a soft score; it does not prevent the same main
appearing at both lunch and dinner. A hard "no repeat main within a day" is
cheap and expected.

## Reliability review (targets & data)

- **Macro→calorie coherence:** the food DB is Atwater-consistent — for all 138
  items, `kcal ≈ 4·protein + 4·carbs + 9·fat` within 15 % (only Green Tea, a
  2 kcal item, "fails"). Calories and macros in the DB are internally reliable.
- **BMR/TDEE/protein:** Mifflin-St Jeor + a deliberately conservative activity
  factor + ISSN-aligned protein (1.6–2.2 g/kg). Sound and defensible; the
  200-profile accuracy claim held up (protein always met, kcal tight).
- **Gaps to fix for reliability, not just realism:**
  - No **fiber** field (ALGORITHM.md admits this) — can't honestly show a fiber
    target. Add it.
  - No **absolute-value verification** of DB macros against references — spot
    check the high-frequency foods (roti, rice, chicken karahi, daal, biryani).
  - Ramadan 3-slot pattern is the one place calories genuinely miss (a hard slot
    structure); revisit shares.

## What NOT to change (works well)

- `computeTargets` math (BMR/TDEE/goal table/protein basis) — keep.
- Protein-first scoring and the `macroFitScore` asymmetry (under-shoot punished
  harder) — keep; it's why protein is always met.
- The pure-function architecture and the `engine.*` API surface — keep it
  backward-compatible so `src/engines/meal.ts` needs no rewrite.
- Logging / `daySummary` / `adjustFromWeighIns` / `searchFoods` — out of scope of
  the realism bug; carry forward unchanged (search gets minor synonym adds).

## Design targets for v2 (acceptance criteria)

1. **No meal** exceeds a realistic staple count: roti/paratha ≤ 3 (≤ 2 at
   breakfast), rice ≤ 2 cups, naan ≤ 2.
2. **No sitting** exceeds a per-meal mass ceiling (satiety cap, scaled by body
   weight and goal).
3. Discrete staples/eggs render as **whole units above 2** (no "3.5 roti").
4. When realistic caps can't fill the budget: **redistribute → add/grow snack →
   accept ≤ ~8 % miss** (never inflate a staple past its cap).
5. No **duplicate main** within a day.
6. Iftar is a small fixed ritual; calories live in post-iftar dinner + suhoor.
7. Keep protein-met rate and calorie fit at least as good as v1.
8. Add **fiber** targets + DB field; verify headline foods against references.

These become the assertions in `03-algorithms/engine.test.mjs`.
