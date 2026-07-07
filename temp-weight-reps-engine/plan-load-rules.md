# Per-Plan Load & Progression Rules (read from the plan pages)

I read the guideline text on each plan's page. The important finding: the 15 plans don't use 15 different systems — they use **5 progression models**. Tag each plan with its `progressionModel` and the engine handles the rest. Below: the 5 models, then every plan mapped to one with its real numbers, then the schema change.

All 15 pages were read directly from the live site (the JS-heavy ones via the browser).

## The 5 progression models

**M1 — Linear (session-to-session).** Same weight across working sets; add a fixed increment **every session** you complete all reps; after a stall (fail twice) **drop −10%** and climb again. Beginner programs. Increment +2.5 kg upper / +5 kg lower.

**M2 — Double progression (RIR-anchored).** Pick a weight you can do for the **bottom** of the rep range leaving ~1–2 reps in reserve; when you hit the **top** of the range on all sets, add the smallest increment and reset to the bottom. The default for hypertrophy/accessory work.

**M3 — Reps→Sets→Weight (extended double progression).** SHUL's explicit variant: at a plateau, first add **reps**, then add a **set**, and only when sets are maxed do you add **weight** and drop back down. Good for higher-volume hypertrophy plans.

**M4 — Rep-goal / total-volume autoregulation.** A *total* rep goal across N sets; beat the goal by a small margin → small load jump, beat it by a lot → bigger jump. Used by the rest-pause powerbuilding plan. Start from a 5–6RM, add an AMRAP back-off set at −20%.

**M5 — Percentage of Training Max (wave).** Work off a Training Max = 90% of e1RM; run weekly % waves; AMRAP the last set; add a fixed amount to the TM each cycle; reset TM −10% on a missed wave. Pure strength/powerlifting.

## Plan → model map (with the page's actual numbers)

| Plan | Model | Starting load | Progression | Rest | RIR/RPE | Notes |
|------|-------|---------------|-------------|------|---------|-------|
| **M&S Full Body** [read] | M1 + ramped warmups | working set = weight for 5; warmups 60%×5, 80%×5 | +5–10 lb when a weight feels manageable; +5 lb squat on Workout C | 2 min majors, 60–90 s others | — | includes a 1×20 squat set |
| **ICF 5x5 Novice** [read] | M1 | start light, learn form | +weight every session; fail→repeat; fail 2×→ −10% (round down). Cutting: progress every *other* session | 3–5 min (5×5), 1–2 min (3×8) | — | Row on B = 10% lighter than A; DL 1×5 only |
| **Bill Starr 5x5** [read] | M1 weekly-undulating | place 5RM at week 4, ramp back for wks 1–3 | **+2.5%/week** of top set; Fri triple = +2.5% over Mon top 5 = next Mon's 5×5; reset back several weeks when most lifts stall | 2–5 min | — | Mon heavy 5×5 / Wed 4×5 (repeat 3rd) / Fri 4×5+1×3+1×8 back-off; warm-up ramps 10–15%/set; progress **weekly** not per-session |
| **PHUL** [read] | M2 | weight for bottom of range, 1 in tank | hit top of range → +2.5 upper / +5 lower | ~90 s (longer on heavy power sets) | power ≥1, hyper ~2 | start with lower set count, build up |
| **SHUL** [read] | M3 | 85–95% max for strength reps, 75–85% for hypertrophy; ~1 in tank | +5 lb/wk → at plateau add reps → add a set → then add weight & reset | strength 3–5 min mains / 90–120 s accessory; hyper 45–60 s | ~1 | tempo 2-0-2-0 on hypertrophy/accessory |
| **3 Day PPL (Beginners)** [read] | M2 | first 2 sets light/moderate, last set heavy; on 5-rep lifts the 3 work sets share one weight | each session add **reps OR weight** (e.g. 75×5×3 → 80, or → 75×6); keep a log | 1–2 min | — | beginner; "leave wanting more"; pull-up/lat-pulldown 5×5 anchor |
| **5 Day PPL Cycle** [read] | M2 | weight you control for the reps | increase when you hit the upper rep limit with 2+ in tank | 30–90 s | ~2 | 3 s eccentric, explosive concentric |
| **6 Day Powerbuilding** [read] | M4 | main lift from 5–6RM | beat 15-rep goal by 0–3 → +2.5–5 lb; by 4+ → +5–10 lb; AMRAP back-off at −20% | 90–120 s mains; 15–60 s rest-pause accessory | — | high volume; ramp volume in over 3 weeks |
| **Wendler 5/3/1** [read] | M5 | TM = 90% of 1RM | +5 lb press / +10 lb squat·DL to TM per cycle; reset TM −10% on miss | 3–5 min mains | AMRAP last set | waves 75/80/85→80/85/90→75/85/95→deload 60/65/70 |
| **Fat Loss Inferno (5d)** [read] | M2 (light) | experiment first 2 weeks | double progression, kept light; deload every 4–6 wks | 90/75/60 s descending | RPE 7–9, ~1 in tank | volume-focused; cardio/abs optional add-ons |
| **8 Wk Fat Loss Beginner** [read] | M2 (light) + cardio | a weight you control for the reps | "A" days = heavier/lower reps (10), "B" days = higher reps (20); progress when manageable | 30–45 s | moderate | beginner upper/lower, 2 sets each; 20–30 min Zone-2 cardio every other day; 500-cal deficit |
| **12 Wk Fat Destroyer** [read] | M1/M2 (light) + cardio | same weight across the 3 sets | "when a weight becomes manageable, add weight to the bar"; ride it through the block | not specified (short) | moderate | beginner upper/lower; reps 8–20; carb-cycling diet + cardio ramped 5→45 min; 40+ eat 200–300 fewer cals |
| **12 Wk PPL for Women** [read] | M2 (fixed-rep) | ramp across sets, last set to RPE ~10 in range | muscle: add weight + surplus; fat-loss: cut rest over 12 wks + deficit | heavy up to 3 min, isolation 30–45 s | last set hard | same template, two goal modes |
| **Whole Body Conditioning (Women)** [read] | M1 (rep-built) | a weight you can manage for high reps | build reps up to target first, *then* increase weight; lighter loads for smaller muscles | short | — | deload ~every 8–10 wks; 45-min cardio alternating days |
| **8 Wk 40+ / Women 40+** [read] | M2 — **ascending-load pyramid**, never to failure | pick loads to hit a descending rep ladder (12·10·8·6 or 12·10·8); heavier as reps drop | **phased**: foundation (2–3 RIR) → progressive overload → strength/definition; fitness goal can keep one weight across sets | compounds 2–3 min, accessory 60–120 s | 2–3 RIR (no failure) | mandatory 5–10 min warm-up + joint prep; joint-friendly subs; AMRAP finishers; 20–30 min cardio |

## What this means for your schema

Add one field per plan and a small model table; the per-exercise fields from `phul-extended.json` stay the same. The plan's model overrides exercise defaults.

```json
"progressionModel": "M2",          // M1 | M2 | M3 | M4 | M5
"progressionParams": {
  "incrementUpperKg": 2.5,
  "incrementLowerKg": 5,
  "deloadFactor": 0.9,             // -10% reset
  "stallSessions": 2,              // fails before reset (M1)
  "progressBy": "session",         // session | week  (Bill Starr = week)
  "repGoalMarginSmall": 3,         // M4 only
  "repGoalMarginBig": 4,           // M4 only
  "wave": [                        // M5 only
    [0.75,0.80,0.85], [0.80,0.85,0.90], [0.75,0.85,0.95], [0.60,0.65,0.70]
  ],
  "tmFactor": 0.9,                 // M5 only
  "amrapLastSet": true             // M4/M5
},
"restByRole": { "mainSec": 180, "accessorySec": 105, "isolationSec": 60 },
"startingIntensity": { "strengthPctOfMax": [0.85,0.95], "hypertrophyPctOfMax": [0.75,0.85] },
"defaultRIR": { "strength": 1, "hypertrophy": 2 }
```

### Three robustness rules the pages confirm repeatedly

1. **Anchor to the bottom of the rep range, leave 1–2 reps in reserve.** Every page that addresses weight says the same thing ("1 rep in the tank", "2+ left", "RPE 7–9"). Make RIR the universal fallback when no 1RM exists.
2. **Warm-ups are part of the prescription, not the working weight.** Full Body and Bill Starr ramp 60%→80%→100%; 5/3/1 has explicit warm-up percentages. Store warm-up sets as a separate ramp so the logged working weight stays clean for progression.
3. **Deload is plan-specific, not universal.** Inferno = 4–6 wks, conditioning = 8–10 wks, 5/3/1 = built into the 4th wave, beginner linear = only on stall. Put it in `progressionParams`, don't hardcode one global value.

> Coverage note: all 15 plan pages were read directly from the live site — the five JS-heavy ones (Bill Starr, 3-Day PPL, 8-Wk Fat Loss Beginner, 12-Wk Fat Destroyer, both 40+ plans) were opened in the browser. Every row above reflects the page's own wording, so all entries are **[read]**.
>
> One pattern worth a schema flag: the **40+ plans prescribe a descending rep ladder per exercise (e.g. 12·10·8·6) with load increasing each set** — an ascending-load "set pyramid". Model it with a per-exercise `setScheme: "pyramid"` plus an explicit `repsPerSet: [12,10,8,6]` rather than a single min/max range, and treat the heaviest set as the one that drives progression.
