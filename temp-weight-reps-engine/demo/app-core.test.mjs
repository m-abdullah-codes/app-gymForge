import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { classifyEquipment, roundToEquipment } from "../weight-rep-engine.js";
import { getPrescription, applyProgression } from "../weight-rep-prescription.mjs";
import {
  mapQuizToEnriched, buildProfile, projectProgram, simulateLoggedSets,
  feedbackToLoggedSet, adjustWeightForFeedback, adjustSetsForFeedback, recalibrateLift, knownLiftE1RM,
} from "./app-core.mjs";

const data = JSON.parse(fs.readFileSync("plans.enriched.json", "utf8"));
const lib = data.exerciseLibrary;
const OPT = { exerciseLibrary: lib, loadConfig: data.loadConfig };

// Quiz plan names (from workout-quiz.html PLANS[].name)
const QUIZ_NAMES = [
  "M&S Full Body Workout Routine", "Jason Blaha ICF 5x5 (Novice)", "Bill Starr 5x5 (Intermediate)",
  "PHUL (Power Hypertrophy Upper Lower)", "SHUL (Strength Hypertrophy Upper Lower)", "3 Day PPL for Beginners",
  "5 Day Push/Pull/Legs Cycle", "6 Day PPL Powerbuilding", "Jim Wendler 5/3/1",
  "8 Week Fat Loss for Beginners", "12 Week Fat Destroyer", "Fat Loss Inferno (5 Day)",
  "Whole Body Conditioning (Women)", "12 Week PPL for Women",
  "8 Week Muscle Building Program for Adults 40+", "10 Week Lean & Strong for Women 40+",
];

test("quiz->enriched mapping resolves every quiz plan to a distinct enriched plan", () => {
  const seen = new Set();
  for (const q of QUIZ_NAMES) {
    const p = mapQuizToEnriched(q, data.plans);
    assert.ok(p, "mapped: " + q);
    seen.add(p.plan);
  }
  assert.equal(seen.size, QUIZ_NAMES.length, "each quiz plan maps to a unique enriched plan (" + seen.size + "/16)");
});

test("buildProfile turns known lifts into e1RM/TM", () => {
  const p = buildProfile({ units: "kg", bodyweightKg: 82, sex: "male", ageYears: 29, experience: "intermediate",
    knownLifts: [{ slug: "barbell-bench-press", weightKg: 80, reps: 5 }] });
  assert.ok(p.lifts["barbell-bench-press"].e1rmKg > 80, "bench e1RM derived");
  assert.equal(p.lifts["barbell-bench-press"].source, "tested");
});

test("multi-week projection: every set is concrete & loadable, and main lifts trend up", () => {
  for (const plan of data.plans) {
    const profile = buildProfile({ units: "kg", bodyweightKg: 80, sex: "male", ageYears: 30, experience: "beginner" });
    const weeks = projectProgram(plan, profile, 4, OPT);
    assert.equal(weeks.length, 4);
    for (const wk of weeks) for (const day of wk.days) for (const s of day.sets) {
      if (s.isWarmup) continue;
      if (s.loadMode === "duration") { assert.equal(s.weightKg, null); continue; }
      assert.notEqual(s.weightKg, null, plan.plan + "/" + s.slug + " null");
      if (s.weightKg > 0) {
        const cat = classifyEquipment((lib[s.slug] && lib[s.slug].equipment) || []);
        assert.equal(roundToEquipment(s.weightKg, cat), s.weightKg, plan.plan + "/" + s.slug + " unloadable");
      }
    }
  }
  // PHUL bench should climb across the 4 projected weeks
  const phul = data.plans.find((p) => p.plan.startsWith("PHUL"));
  const weeks = projectProgram(phul, buildProfile({ bodyweightKg: 80, sex: "male", ageYears: 30, experience: "beginner" }), 4, OPT);
  const benchByWeek = weeks.map((wk) => {
    for (const day of wk.days) { const s = day.sets.find((x) => !x.isWarmup && x.slug === "barbell-bench-press"); if (s) return s.weightKg; }
  }).filter((x) => x != null);
  assert.ok(benchByWeek[benchByWeek.length - 1] > benchByWeek[0], "bench trends up: " + benchByWeek.join(","));
});

test("auto-calibration: 'failed' drops remaining-set weight; 'tooEasy' raises it", () => {
  const cat = "barbell";
  assert.ok(adjustWeightForFeedback(100, "failed", cat) < 100, "failed drops");
  assert.ok(adjustWeightForFeedback(100, "tooEasy", cat) > 100, "tooEasy raises");
  assert.equal(adjustWeightForFeedback(100, "good", cat), 100, "good holds");
  assert.equal(roundToEquipment(adjustWeightForFeedback(100, "failed", cat), cat), adjustWeightForFeedback(100, "failed", cat), "stays loadable");
});

test("auto-calibration: set-count nudges within bounds", () => {
  assert.equal(adjustSetsForFeedback(3, "tooEasy", 3, 4), 4);
  assert.equal(adjustSetsForFeedback(3, "failed", 3, 4), 3); // at min, no drop below
  assert.equal(adjustSetsForFeedback(4, "hard", 3, 4), 3);
});

test("feedback 'failed' then progression backs the weight off (stall path)", () => {
  const plan = data.plans.find((p) => p.plan.startsWith("PHUL"));
  let ex; for (const d of plan.days) for (const e of d.exercises) if (e.slug === "barbell-bench-press") ex = e;
  const profile = buildProfile({ bodyweightKg: 80, sex: "male", ageYears: 30, experience: "intermediate",
    knownLifts: [{ slug: "barbell-bench-press", weightKg: 80, reps: 5 }] });
  // seed working weight
  let rx = getPrescription(plan, 0, profile, OPT);
  let sets = rx.sets.filter((s) => !s.isWarmup && s.slug === "barbell-bench-press");
  const before = sets[0].weightKg;
  // user fails every set 3x -> should eventually deload below the start
  for (let i = 0; i < 3; i++) {
    rx = getPrescription(plan, 0, profile, OPT);
    sets = rx.sets.filter((s) => !s.isWarmup && s.slug === "barbell-bench-press");
    const logged = sets.map((s) => feedbackToLoggedSet(ex, s, "failed", ex.repsMin - 2));
    applyProgression(plan, ex, logged, profile, OPT);
  }
  assert.ok(profile.exerciseState["barbell-bench-press"].workingKg < before, "failed sessions backed the weight off");
});

test("recalibrateLift updates e1RM and clears stale working weight", () => {
  const profile = buildProfile({ bodyweightKg: 80, sex: "male", ageYears: 30, experience: "beginner" });
  profile.exerciseState["back-squat"] = { workingKg: 60, stallCount: 0 };
  recalibrateLift(profile, "back-squat", 120, 3);
  assert.ok(profile.lifts["back-squat"].e1rmKg > 120, "new e1RM from 120x3");
  assert.equal(profile.exerciseState["back-squat"].workingKg, null, "working weight cleared to re-derive");
});
