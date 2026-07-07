# Forge — Workout Program Renaming (INTERNAL — do not share with clients)

New, energetic, youth-focused names for all 16 programs. Ask the developers to
use the **New name** everywhere in the app UI and the database, replacing the
current internal name. The **Old (internal) name** column is for engineering
reference only — it must never appear in any client-facing screen, document, or
the gym owner's copy of the pitch.

| # | Old (internal) name | New name (use this) | Best for (app subtitle) | Level | Days/wk | Split |
|---|---------------------|---------------------|--------------------------|-------|---------|-------|
| 1 | PHUL — Power Hypertrophy Upper Lower | **Powerhouse** | Build real power and size | Intermediate | 4 | Upper/Lower |
| 2 | M&S Full Body Workout Routine | **Kickstart** | Your first full-body plan | Beginner | 3 | Full Body |
| 3 | Jason Blaha ICF 5x5 (Novice) | **Strong Start** | Get strong with simple 5×5 | Beginner | 3 | Full Body |
| 4 | Bill Starr 5x5 (Intermediate) | **Strength Engine** | Add serious strength, 5×5 | Intermediate | 3 | Full Body |
| 5 | 3 Day PPL for Beginners | **PPL Kickoff** | Easy push / pull / legs start | Beginner | 3 | Push/Pull/Legs |
| 6 | SHUL — Strength Hypertrophy Upper Lower | **Titan** | Advanced strength + size | Advanced | 4 | Upper/Lower |
| 7 | 5 Day Push/Pull/Legs Cycle | **Overdrive** | 5-day muscle builder | Intermediate | 5 | Push/Pull/Legs |
| 8 | 6 Day PPL Powerbuilding | **Full Throttle** | 6 days, power + muscle | Intermediate | 6 | Push/Pull/Legs |
| 9 | Jim Wendler 5/3/1 | **Maximus** | Master the big lifts | Intermediate | 4 | Powerlifting |
| 10 | 8 Week Fat Loss for Beginners | **Lean Kickstart** | Start burning fat, 8 weeks | Beginner | 4 | Upper/Lower |
| 11 | 12 Week Fat Destroyer | **Meltdown** | 12 weeks of fat burning | Beginner | 4 | Upper/Lower |
| 12 | Fat Loss Inferno (5 Day) | **Inferno** | High-burn 5-day shred | Intermediate | 5 | Body-part split |
| 13 | Whole Body Conditioning (Women) | **Total Tone** | Tone and condition, daily | Beginner | 7 | Full Body / Conditioning |
| 14 | 8 Week Muscle Building 40+ | **Prime Build** | Joint-friendly muscle, 40+ | Beginner | 4 | Push / Legs / Pull / Full Body |
| 15 | 12 Week PPL for Women | **Sculpt & Strong** | Shape and strength for women | Intermediate | 6 | Push/Pull/Legs |
| 16 | 10 Week Lean & Strong Women 40+ | **Ageless Strong** | Lean and strong, women 40+ | Beginner | 4 | Upper/Lower |

**Note for engineering:** only the display name changes. Keep the existing plan
IDs / slugs / progression models (M1–M5) untouched so nothing in the weight-&-reps
engine or the enriched plan data needs re-wiring.
