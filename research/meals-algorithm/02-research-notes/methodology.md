# Methodology — realistic meal planning

The science and design decisions behind the v2 engine. Companion to
`01-source-audit/engine-audit.md` (what was broken) and the code in
`03-algorithms/`. Read this before changing engine behaviour.

## 1. What we keep from v1 (it was right)

The v1 **targets** math is sound and stays almost unchanged:

- **BMR** — Mifflin-St Jeor. ADA-recommended; more accurate than Harris-Benedict
  for modern populations.
- **TDEE** — `BMR × activityFactor`, where the factor is built conservatively
  from daily-life activity (1.2/1.35/1.5) + `0.035·trainingDays` + a small cardio
  bump, clamped to 1.2–1.9. Deliberately conservative because consumer apps that
  hand out big "gym multipliers" systematically overfeed users.
- **Protein** — 1.6–2.2 g/kg by goal, ISSN-aligned (higher on a cut to protect
  lean mass), capped at 35 % of kcal, floored at the 0.8 g/kg RDA. On a cut with
  a target weight, protein is based on the midpoint of current and goal weight.
- **Fat** 25 % of kcal (28 % at maintenance), floor 0.5 g/kg. **Carbs** = the
  remainder. **Safety rails**: 1200 kcal (F) / 1500 kcal (M) floors, deficit and
  surplus both capped at 25 %.

The audit sweep confirmed these produce protein-met, calorie-tight plans. The
one addition v2 makes to targets is a **fiber target** (see §4).

## 2. The realism problem, framed

A calorie/macro target is a *scalar*; a plate of food is *discrete objects with
cultural grammar*. v1 bridged the two by stretching one staple to soak up
whatever calories were left — which is why it produced "4 roti at breakfast".
The fix is to give every food a **realistic serving envelope** and to fit
portions inside those envelopes, distributing overflow across the plate (and
then across the day) rather than inflating one item.

### Portion envelope (new `portion{}` block in the DB)

Each food now carries, in its own household unit:

| field | meaning |
|-------|---------|
| `unit` | household label — roti, naan, cup, plate, katori, egg, glass … |
| `typical` | what a normal person eats at a meal |
| `max` | realistic ceiling for a big/hungry person at **one** meal |
| `bfMax` | ceiling at **breakfast** (staples are eaten less at breakfast) |
| `step` | allowed increment — `1` = discrete/whole only (eggs, slices), `0.5` = divisible (roti, rice, curry) |

Evidence base for the ceilings:

- **Roti/chapati** ≈ 110–120 kcal per 40 g medium roti; nutritionists cite **2–3
  roti per meal** for an active adult. → `max 3` at lunch/dinner, **`bfMax 2`**
  (breakfast is paratha-or-egg territory, not a roti pile).
- **Rice** ≈ 205 kcal per cooked cup (160 g); a main-dish serving is **1 cup**,
  a side is ½ cup. → `max 2` cups; biryani/pulao **plates** (already 300–350 g)
  cap at **1.5**.
- **Eggs** are discrete — `step 1`, `max 4` whole eggs at breakfast.
- **Naan** (120–130 g, large) caps at 2 and at 1 for breakfast.

### Satiety / stomach-volume cap (new, engine-side)

Stretch receptors respond to **food mass**, not calories. Literature puts a
comfortable adult meal at **~400–650 g**, with the stomach expanding to ~0.8–1.5 L.
v1 produced single sittings of **1.1–1.24 kg** — beyond comfortable. v2 caps
total mass per sitting:

```
maxSittingGrams = clamp( 600
                        + 3.5·(weightKg − 60)      // bigger people, bigger meals
                        + goalBump,                 // bulk +120, cut −80
                        450, 950 )
```

Gravy/gravy-heavy foods (salan, soup) count at 0.7× mass toward this cap, since
watery volume clears faster than dense solids. The cap is a *guard*, not the
usual binding constraint — most realistic plates are well under it.

### Overflow policy (product decision: redistribute → snack → accept miss)

When realistic caps can't reach a slot's calorie budget, in order:

1. **Redistribute across the plate** — grow the side (daal/sabzi/raita/salad) or
   add a second protein/complete, each within its own cap and the satiety cap.
2. **Push to a snack** — the day-level filler pass moves the surplus into a snack
   slot (or grows one) rather than bloating a meal.
3. **Accept a bounded miss** — if still short, land up to ~8 % under target and
   surface it honestly in the UI. **Never** inflate a staple past its cap to hit
   a number.

This is the opposite of v1's "one staple absorbs everything".

### Whole-unit realism

Discrete foods (eggs, bread slices, samosas) use `step 1` — no "1.5 eggs".
Divisible foods keep `step 0.5` (half a roti, half a cup of rice, half a katori
of daal are all real), but the per-meal `max` (roti ≤ 3) kills the ugly
"3.5 / 4 roti" outputs the audit flagged.

## 3. Nutrition reliability — verification

v1's DB is **Atwater-consistent** (kcal ≈ 4·P + 4·C + 9·F for all 138 items).
v2 spot-verified the highest-frequency foods against public references; all sit
within normal preparation variance, so **macros were left as-is**:

| Food | DB (v2) | Reference | Verdict |
|------|---------|-----------|---------|
| Roti/chapati (40 g) | 120 kcal, 4 P | 112–120 kcal, ~3 P | ✓ |
| White rice (1 cup, 160 g) | 205 kcal, 4 P | 205 kcal, 4.3 P | ✓ exact |
| Chicken karahi (250 g) | 380 kcal, 30 P | 350–380 kcal, 30 P | ✓ (rich end) |
| Chicken biryani (plate) | 450 kcal, 24 P | 450–520 kcal, ~28 P | ✓ |
| Boiled chicken breast (150 g) | 230 kcal, 43 P | 247 kcal, 34–48 P | ✓ (lean end) |
| Masoor daal (150 g katori) | 170 kcal, 10 P | ~174 kcal (scaled) | ✓ |

Where the DB deviates it errs **conservative** (curries slightly richer, lean
proteins slightly leaner) — the safe direction for a fitness app. UI copy still
says "estimates; restaurant versions run 20–40 % higher in fat".

## 4. Fiber (new field + target)

v1 had no fiber data and could only *estimate* a target. v2 adds `fiber_g` per
serving (rules by category, overrides for headline foods) and sets the daily
target at **14 g per 1000 kcal** (IOM/Dietary Guidelines). Reference anchors
used: whole-wheat roti ~3–4 g, daal ~7 g/katori, kidney beans/chana ~9–11 g,
fruit 2–7 g, white rice ~1 g. Items ≥ 6 g get a `high_fiber` tag the planner can
prefer on maintenance/cut days.

## 5. Ramadan & special patterns

Iftar becomes a **small fixed ritual** (dates + one fruit/yogurt + water), not a
slot the engine inflates to "3 bananas + 3 soups". Calories live in the
post-iftar dinner and suhoor, whose shares were rebalanced so the day still hits
target within tolerance (the one pattern where v1 genuinely missed).

## 6. Non-goals (explicitly out of scope for v2)

- Micronutrients beyond fiber (sodium, iron, etc.) — future field work.
- Recipe-level / restaurant-brand accuracy — the DB is homemade estimates.
- Medical/therapeutic diets (diabetic exchange, renal, etc.) — show the "not
  medical advice" disclaimer; recommend a professional.
- Photo/barcode logging — the `logFood` entry point is ready for it, but it's a
  separate project.

## 7. References

- Roti nutrition & typical per-meal count — foodstruct.com/food/chapati; marham.pk
  "How many calories in roti"; Quora/nutritionist consensus (2–3 per meal).
- Cooked white rice (1 cup) & serving size — tools.myfooddata.com; GoodRx
  "serving size of rice".
- Chicken karahi — snapcalorie.com; carbmanager.com home-made chicken karahi.
- Chicken biryani per plate — clearcals.com; nutriscan.app.
- Boiled chicken breast (150 g) — fatsecret; healthline "calories in chicken".
- Daal (masoor/moong) & fiber — snapcalorie.com; nutriscan.app masoor dal.
- Meal weight / satiety / stomach capacity — cookstation.blog grams-per-meal;
  Institute of Human Anatomy stomach capacity; PMC7500268 gastric volumes.
- Fiber (foods & 14 g/1000 kcal guideline) — foodstruct chapati; USDA total
  dietary fiber tables; IOM/Dietary Guidelines for Americans.
