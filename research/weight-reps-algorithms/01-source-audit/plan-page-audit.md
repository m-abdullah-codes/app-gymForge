# Source-Page Audit — All 16 M&S Plans (2026-07-06)

Every plan page was re-read from the live site on 2026-07-06. 10 pages came back via
plain fetch; the 6 JS-rendered ones (Bill Starr, 3-Day PPL, 8-Wk Fat Loss, 12-Wk Fat
Destroyer, both 40+ plans) were read through the browser extension. **Coverage: 16/16.**

Verdict per plan against `temp-weight-reps-engine/plan-load-rules.md` +
`plans.enriched.json` (the v1 engine data), and the fix each discrepancy produced in
the v2 algorithms (see `../CHANGELOG.md` for the full fix list).

| # | Plan | Model | Page vs stored rules | Discrepancies found → v2 fix |
|---|------|-------|----------------------|------------------------------|
| 1 | PHUL | M2 | ✅ Match. Rest "90 s between sets and exercises", all sets ≥1 RIR, rep ranges match table. Lunges are per-leg. | None (lunge already `unilateral`). |
| 2 | M&S Full Body | M1 + ramps | ⚠️ "Ramped 5×5" = **2 working warm-ups (60 %×5, 80 %×5) + 3 sets @ working**; "Ramped 3×5" (deadlift, Workout C squat) = 2 ramp + **1** working set. Workout C squat = Workout A working + 5 lb. Rest 2 min majors / 60–90 s others. +5–10 lb when manageable. | v1 prescribed *all* listed sets at working weight **plus** a 3-set generic warm-up → over-volume. → v2 `rampScheme` (`includedRampSets: 2`, pcts 60/80 %, ramp reps = target reps), generic warm-up suppressed. Same-slug 5-rep + 20-rep squat entries shared one cached weight → v2 **rep-band-keyed working weights**. |
| 3 | ICF 5×5 | M1 | ✅ Fail → repeat; 2nd fail → −10 % **rounded down**; cutting = 3×5 / 2×8 and progress every *other* session; rest 3–5 min (5×5), 1–2 min (3×8). | Workout B row is "10 % lighter than Workout A" — not stored in v1 data. → v2 enrichment sets `loadOffsetPct: 0.9` on that entry; prescription applies it, progression skips working-weight updates from offset entries. |
| 4 | Bill Starr 5×5 | M1-weekly | ✅ loadScheme in data matches page: Mon ramp → 1 top set of 5 (= prev Friday triple); Wed squat = Mon sets 1–3 + repeat of set 3, other lifts ramp to own top; Fri = Mon's 4 ramp sets + 1×3 @ +2.5 % + 1×8 @ 3rd-set weight; ramp jumps 10–15 %/set; **+2.5 %/week**, place current 5RM at week 4; stall → hold, majority-stall → reset several weeks. Rest 2–5 min. Page: *"it is useful to know your 1 rep maxes or more ideally your real 5 rep max"*. | v1 engine prescribed a generic 50/70/85 warm-up + N working sets, no Wed/Fri structures, and **bumped +2.5 % every session** (3×/wk = +7.5 %/wk). → v2 day-structure handler driven by `loadScheme.weekly` + **once-per-ISO-week** progression gate + top-set-only success evaluation. |
| 5 | 3-Day PPL | M2 | ✅ Rest 1–2 min. Progression = add reps OR weight each session, log everything. | Page: on 8-rep exercises "the first two sets should be light to moderate", on 5-rep lifts the work sets share one weight (5×5 = 2 ramp + 3 same-weight work sets). → v2 plan flag `rampAcrossSets` (2 sub-max lead-in sets @ 85 / 92.5 %), success evaluated on top-weight sets only. |
| 6 | SHUL | M3 | ✅ Reps→sets→weight ladder confirmed verbatim; start 85–95 % (strength) / 75–85 % (hyper) of rep-max, ~1 RIR; tempo 2/0/2/0. | (a) v1 never fed `curReps`/`curSets` back into the prescription → v2 does. (b) Added sets were allowed to exceed the page's listed max (`setsMax + 1`) → v2 caps at `setsMax`. (c) Page: **hypertrophy days rest 45–60 s for *all* exercises** (strength days 3–5 min mains / 90–120 s accessories) — v1 keyed rest by role only → v2 enrichment adds per-day rest overrides for SHUL days 4–5. |
| 7 | 5-Day PPL | M2 | ✅ Increase when upper rep limit hit with 2+ in tank; rest 30–90 s; 3 s eccentric; Day 2 is HIIT cardio (duration passthrough). | None material. Tempo note carried as guidance text only. |
| 8 | 6-Day Powerbuilding | M4 | ✅ 15-rep goal / 5 sets from a 5–6RM; beat by 0–3 → +2.5–5 lb, by 4+ → +5–10 lb; back-off AMQRAP @ −20 % (round to 2.5/5 lb), raise it proportionally; accessories rest-pause 15/30/60 s; rep goals 25/30/50; optional volume ramp-in over 3 weeks. | 1-arm row rep goal is **per arm** (author comment) — flagged; v2 keeps `unilateral` passthrough on rep-goal exercises. |
| 9 | Wendler 5/3/1 | M5 | ✅ Waves A 75/80/85×5 · B 80/85/90×3 · C 75/85/95 (5/3/1) · D deload 60/65/70×5 **no AMRAP**; TM = 90 % 1RM; last work set all-out except deload. | Page phrases progression as "+5 / +10 lb **to your 1RM total**, recalculate"; Wendler's book (and v1) adds to the **TM**. Kept add-to-TM (difference is 0.9×5 lb per cycle, and TM is the canonical bookkeeping value). TM bump fires at end of wave C so a skipped deload week never blocks progression — documented choice. |
| 10 | 8-Wk Fat Loss (Beginner) | M2 | ✅ A days 2×10 heavier / B days 2×20 lighter (different exercises, so no shared-slug conflict); rest 30–45 s exactly as stored; cardio 20–30 min every other day; −500 kcal. | None. (Rep-band keying still protects the general case.) |
| 11 | 12-Wk Fat Destroyer | M1 → **M2** | ⚠️ Page: "when a weight becomes manageable … add weight"; same weight across the 3 sets; reps 8–20; cardio ramps 5→45 min; 40+ eat 200–300 fewer kcal. | v1 tagged it M1 (auto-increment every session) — too aggressive for a deficit beginner and unfaithful to "manageable". → v2 enrichment retags **M2** (top-of-range + RIR ≥ 2 = "manageable"). |
| 12 | Fat Loss Inferno | M2 | ✅ RPE 7–9, 1 RIR; rest descending 90/75/60 s by exercise position; deload every 4–6 wks; supersets A1/A2… on Saturday. | None. |
| 13 | Whole Body Conditioning (W) | M1-repsFirst | ✅ Build reps up to the listed target first, then add weight; lighter loads for smaller muscles; breaks ≈ every 8–10 wks. | (a) v1's M1 bumped weight every session, ignoring `repsFirst` → v2 retags as **M2 fixed-target** (reps build to listed target, then weight). (b) The 8–10-wk "deload" is a **full rest week**, not a 60 % week → `deload.method: "restWeek"` (engine still only flags; app decides UX). |
| 14 | 8-Wk Muscle 40+ | M2 pyramid | ✅ Ladders confirmed: push/pull 12·10·8·6, legs **20·15·10·10**, calves 20×4, full-body day straight 15s/10s; never to failure (explicit RIR framing); joint-friendly warm-up guidance. | v1 pyramid never progressed (double-progression check could not see per-set ladder targets) → v2 **pyramid progression**: all ladder targets hit → +increment on the heaviest-set anchor; 3 misses → −10 %. |
| 15 | 12-Wk PPL (Women) | M2 | ✅ Heavy days 3×8 (rest ≤3 min), light days 3×12–15 (rest 30–45 s); muscle goal = add weight + surplus; fat-loss goal = shrink rest + deficit. Author comment: ramp weight across sets, last set ~RPE 10 within range. | → v2 `rampAcrossSets` flag (same mechanism as 3-Day PPL). |
| 16 | 10-Wk Lean & Strong W40+ | M2 pyramid | ✅ 12·10·8 ladders; **strength goal → ascend load as reps drop; fitness goal → one weight across sets** (both sanctioned on-page); phases wk 1–3 foundation (2–3 RIR) → wk 4–7 overload → wk 8–10 strength/definition; AMRAP finishers ×2 sets; rest 2–3 min compounds / 60–90 s small; Zone-2 cardio 20–30 min. | → v2 `pyramidMode: 'ascend' | 'flat'` (profile/goal-driven, default ascend) + `phases[]` on the plan (targetRIR per phase, driven by `userProfile.programWeek`). Same pyramid-progression fix as #14. |

## Cross-plan invariants the pages keep repeating (unchanged from v1, now test-pinned)

1. **Anchor weight to the bottom of the rep range at 1–2 RIR** — stated on PHUL, SHUL, 5-Day PPL, Inferno, 12-Wk PPL. RIR stays the universal fallback when no 1RM exists.
2. **Warm-up/ramp sets are part of the prescription but never drive progression** — Full Body, Bill Starr, 5/3/1.
3. **Deload policy is plan-specific** — built into the wave (5/3/1), scheduled (Inferno 4–6 wk), rest-week (Conditioning 8–10 wk), on-stall only (linear beginners).
4. **A user-supplied rep max makes everything better** — Bill Starr says it outright; 5/3/1 *requires* a 1RM; 6-Day starts from a 5–6RM; SHUL starts from %-of-max. This is the strongest argument for the onboarding known-RM question (see `../04-integration/INTEGRATION_GUIDE.md` §3).

## Fetch log

| Method | Plans |
|--------|-------|
| `web_fetch` (static HTML) | PHUL, Full Body, ICF, SHUL, 5-Day PPL, 6-Day PB, 5/3/1, Inferno, Conditioning, 12-Wk PPL W |
| Browser (JS-rendered) | Bill Starr, 3-Day PPL, 8-Wk Fat Loss, Fat Destroyer, 8-Wk 40+, 10-Wk W40+ |

If a future re-audit is needed: the six JS-rendered pages will always need the browser;
`get_page_text` on the article element returns the full tables.
