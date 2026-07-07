# Assigning Weight & Progressing Load — Methodology + Schema

The plans give you **sets and reps** but never absolute weight, because the right weight is *personal*. The reliable approach is: **don't store weights in the plan — store a rule for deriving weight from a per-user strength reference, then let the app autoregulate it every session.**

This is exactly what the source pages say to do. PHUL: *"all sets should be completed with at least 1 rep left in the tank… start with a lower amount of volume until you're accustomed."* 5/3/1: *"use a realistic 1RM… start at 90% of your 1RM… recalculate your percentages… after a stall, drop 10% and start over."* Two different load models, both built on a per-user strength number.

> Companion file: `plan-load-rules.md` breaks the *progression* side into the 5 concrete models each plan uses (M1–M5). This guide is the layer underneath it — how to turn a rep target into an actual weight for a given user. The two "load models" below are the underlying mechanisms; M5 there is Model A here (percentages), and M1–M4 are variations of Model B (RIR/double-progression).

## 1. The two load models (these cover all 15 plans)

**Model A — Percentage of Training Max (strength / low-rep work).** Used by 5/3/1, the 5×5 programs, and the "power" days (3–5 rep) of PHUL-style plans. You keep a per-user estimated 1-rep-max (`e1RM`) for each main lift, take a **Training Max = 90% of e1RM** (Wendler's safety margin), and compute each set as `load = TrainingMax × intensity%`. The reps→%1RM table below converts a target rep count into the intensity%.

**Model B — RIR-anchored double progression (hypertrophy / accessories).** Used by PHUL hypertrophy days, all the PPL/bodybuilding plans, and accessory lifts everywhere. For a rep range like 8–12 you pick a weight the user can do for the **bottom** of the range at a target **RIR** (Reps In Reserve — e.g. 2 reps left). You don't recompute from a 1RM; you just remember the working weight and grow it with double progression (below). This is more reliable than %1RM in the 8–15 range because estimated 1RMs get inaccurate at high reps.

Decide per exercise which model applies via a `loadMode` field (see schema). Rule of thumb: **reps ≤ 6 and a main barbell lift → Model A; reps ≥ 6 or any accessory/machine/isolation → Model B.**

## 2. Converting a rep range to a weight

Reps come as ranges (`3-5`, `6-10`, `8-12`). **Always anchor to the *bottom* of the range** (the heaviest, most conservative target) and let the user earn their way to the top before adding weight. So `8-12` means: load it for 8 solid reps at the target RIR; progress until you get 12 on every set; then add weight and you're back near 8.

**Reps → %1RM table** (Epley-consistent, reliable up to ~12 reps):

| Reps | %1RM | Typical use |
|------|------|-------------|
| 1 | 100% | testing only |
| 2 | 97% | — |
| 3 | 94% | power/strength (3–5 range) |
| 4 | 92% | |
| 5 | 89% | |
| 6 | 86% | strength/hypertrophy edge |
| 8 | 81% | hypertrophy |
| 10 | 75% | hypertrophy |
| 12 | 71% | hypertrophy/endurance |
| 15 | 65% | endurance / leg pump work |

Use this table both to **seed** a starting weight from a known 1RM and to **set Model-A intensities**.

## 3. Estimating the 1RM (e1RM) — use the weight-dependent (Fitbod) equation

Never make a beginner test a true 1-rep max. Estimate it from any set taken near failure. **Use the Fitbod weight-dependent equation as the primary formula** — it's purpose-built for exactly your situation (estimating 1RM from logged, multi-rep training sets rather than a lab test), and was fit on 303,494 near-failure sets across 388 exercises:

```
1RM = w × (1 + (r − 1)^0.85 / k(w))
k(w) = −2.55 + 4.58 × ln(w)          # w in KILOGRAMS
```

with a computational guard `k(w) ≥ 0.5`. For `r = 1` it reduces to `1RM = w`, as it should.

**Why this beats the classics.** Epley/Brzycki/Wathen/Mayhew all assume a *fixed* conversion constant (effective k ≈ 29–36), i.e. they treat "10 reps" as the same fraction of max whether you're curling 10 kg or deadlifting 150 kg. The data say otherwise: the real `k` ranges from ~8 at light loads to ~20 at heavy loads, so on lighter/smaller-muscle lifts each extra rep is worth *more* of your 1RM. Modelling `k` as a function of weight made estimates **17–22% more internally consistent** than the four classical equations. Sample k(w): lateral raise 10 kg → 8.0; DB bench 25 kg → 12.2; barbell bench 70 kg → 16.9; back squat 80 kg → 17.5; heavy deadlift 150 kg → 20.4.

**Units matter:** the coefficients are calibrated for **kilograms** — convert any logged lbs to kg before applying, then convert back. Recompute the e1RM whenever the user logs a heavier set or an AMRAP set (5/3/1's last set is exactly such a set).

*Worked example:* bench 70 kg × 8 reps → k = 16.9, (8−1)^0.85 ≈ 5.23, 1RM ≈ 70 × (1 + 5.23/16.9) ≈ **91.7 kg** (Epley gives 88.7, Brzycki 86.9 — the classics under-credit the reps).

Keep **Epley** (`w × (1 + r/30)`) and **Brzycki** (`w × 36/(37 − r)`) only as familiar fallbacks/sanity checks.

*References:* Fitbod, *A Weight-Dependent 1RM Prediction Equation Optimized on 303,494 Near-Failure Sets Across 388 Exercises* (arXiv:2603.17495) — primary; Epley (1985); Brzycki (1993, *JOPERD*); RIR/RPE scale validated in **Zourdos et al. 2016, *J Strength Cond Res***; progression principles from the **ACSM/NSCA position stands** and **Helms et al.** on autoregulation.

## 4. Cold start — what weight on day one (no history)

Priority order:

1. **User-entered max or recent working weight** (best). Ask, during onboarding, for any lift they know ("what do you bench for 5?") → estimate e1RM → derive everything.
2. **Derive accessories from a main lift.** If you know one e1RM per pattern, set accessories as a fraction of the main lift's working weight via `referenceLift` + `referencePct` (e.g. incline press ≈ 0.80 × flat-bench working weight; dumbbell row ≈ per-hand 0.25–0.30 × deadlift). Avoids asking 30 questions.
3. **Bodyweight-ratio seed table** (when nothing is known), by experience + sex. Conservative starting working weights for ~5 reps:

   | Lift | Beg ♂ | Int ♂ | Beg ♀ | Int ♀ |
   |------|-------|-------|-------|-------|
   | Back squat | 0.75×BW | 1.25×BW | 0.50×BW | 0.85×BW |
   | Bench press | 0.50×BW | 0.90×BW | 0.30×BW | 0.55×BW |
   | Deadlift | 1.00×BW | 1.50×BW | 0.65×BW | 1.10×BW |
   | OHP | 0.35×BW | 0.55×BW | 0.20×BW | 0.40×BW |

   These are deliberately low — the autoregulation in the first 1–2 sessions corrects fast, which matches M&S's own "start a little below and work in" advice. Machines/cables that can't be ratio'd: start at the lowest comfortable stack and let double progression climb.

## 5. Progressive overload — the rule per model

- **Linear (beginners, 5×5):** add a fixed increment **every session** the user hits all prescribed reps — **+2.5 kg upper-body / +5 kg lower-body** (or +5 lb / +10 lb). After **3 consecutive failed sessions** on a lift, **reset −10%** and climb back. This is the ICF/StrongLifts mechanism.
- **Double progression (hypertrophy, Model B):** keep the weight until the user hits the **top of the rep range on *all* sets** at the target RIR; then add the smallest available increment and drop back to the bottom of the range.
- **Wave / Training-Max (5/3/1, Model A):** run the 4-week wave on percentages of TM (75/80/85×5 → 80/85/90×3 → 75/85/95×1 → deload 60/65/70×5), AMRAP the last work set, then **+2.5 kg press lifts / +5 kg squat & deadlift to the e1RM each cycle** and recompute. Reset TM −10% if the AMRAP misses the target reps.
- **Deload:** every 4–6 weeks, or triggered by stalls, run one week at ~60% of working weight. Store as a `deload` policy so the engine can insert it automatically.

## 6. Rounding to real equipment

Compute the ideal weight, then round to what the user can actually load:

- Barbell: nearest **2.5 kg** (micro-plates **1.25 kg** for upper-body stalls).
- Dumbbells: snap to the gym's increments (commonly 2 kg / 2.5 kg / 5 lb jumps).
- Machines/cables: snap to the stack; store `stackIncrementKg` per machine if known, else round to 5 kg.

Keep a per-user `equipment`/`plateInventory` so rounding never prescribes an unloadable number.

## 7. Putting it together (algorithm per set)

```
1. Look up exercise.loadMode.
2. Resolve the reference strength:
     - Model A: TM = user.lifts[refLift].trainingMax  (= 0.9 × e1RM)
     - Model B: working = user.exerciseState[slug].workingKg
                (cold start → seed via §4)
3. Target reps = repsMin (bottom of range).
4. Ideal load:
     - Model A: TM × intensityPct(targetReps)
     - Model B: working   (already a near-failure weight at repsMin)
5. Round to equipment (§6).
6. After the session, read logged reps & RIR → apply progression (§5),
   update workingKg / e1RM / stallCount.
```

Every set the app prescribes is therefore *exact* (a number and a rep target), derived, and self-correcting — you never hand-author a single weight.
