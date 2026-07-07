/**
 * engine.test.mjs — v2 engine test suite.
 * Run:  node --test engine.test.mjs        (Node >= 18)
 *
 * Part A: unit tests (no dataset needed).
 * Part B: dataset acceptance tests — SKIPPED with a notice until
 *         plans.enriched.v2.json exists (generate: node enrich-plans-v2.mjs).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  estimate1RM, effectiveReps, weightForReps, repsToPercent, roundLoadable,
  roundToEquipment, parseRange, bandKey, migrateExerciseState, readWorking,
  isoWeekKey, seedE1RM, classifyEquipment, lbToKg,
  classifyImplement, getLoadingInstructions,
} from "./engine-core.mjs";
import { getPrescription } from "./prescription.mjs";
import { applyProgression } from "./progression.mjs";
import {
  knownLiftToE1RM, applyKnownLifts, getCalibrationLifts, buildProfile,
  recalibrateLift, feedbackToLoggedSet,
} from "./calibration.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET = path.join(__dirname, "plans.enriched.v2.json");

/* ------------------------------ helpers ---------------------------------- */
const LIB = {
  "back-squat": { name: "Squat", primaryMuscles: ["Quads"], secondaryMuscles: ["Glutes"], equipment: ["Barbell"] },
  "barbell-bench-press": { name: "Bench Press", primaryMuscles: ["Chest"], secondaryMuscles: ["Triceps"], equipment: ["Barbell", "Flat Bench"] },
  "bent-over-barbell-row": { name: "Bent Over Row", primaryMuscles: ["Back"], secondaryMuscles: ["Biceps"], equipment: ["Barbell"] },
  "lat-pulldown": { name: "Lat Pull Down", primaryMuscles: ["Back"], secondaryMuscles: [], equipment: ["Cable Machine"] },
  "push-up": { name: "Push Up", primaryMuscles: ["Chest"], secondaryMuscles: [], equipment: ["Bodyweight"] },
  cardio: { name: "Cardio", primaryMuscles: [], secondaryMuscles: [], equipment: ["Bodyweight"] },
};

function baseProfile(over = {}) {
  return {
    units: "kg", bodyweightKg: 80, sex: "male", ageYears: 30, experience: "beginner",
    equipment: ["barbell", "dumbbell", "machine", "cable", "bodyweight"],
    lifts: {}, exerciseState: {}, weeksSinceDeload: 0, programWeek: 1,
    ...over,
  };
}
const ex = (over = {}) => ({
  name: "Squat", slug: "back-squat", sets: "3", reps: "5", setsMin: 3, setsMax: 3,
  repsMin: 5, repsMax: 5, repsPerSet: null, loadCategory: "barbell", role: "main",
  loadMode: "rir", setScheme: "straight", targetRIR: 2, restSec: 120,
  increment: null, // derive from muscle group (back-squat → lower → +5 kg)
  referenceLift: null, referencePct: null,
  unilateral: false, bodyweight: false, special: null, alternates: [], ...over,
});
const plan = (over = {}) => ({
  plan: "Test Plan", progressionModel: "M2",
  progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 3 },
  deload: { everyWeeks: null, trigger: "none", method: "percent", factor: 0.9 },
  restByRole: { mainSec: 120, accessorySec: 90, isolationSec: 60 },
  defaultRIR: { strength: 1, hypertrophy: 2 },
  days: [{ day: "Day 1", exercises: [ex()] }],
  ...over,
});
const logAll = (session, slugFilter, repsFn) =>
  session.sets.filter((s) => !s.isWarmup && (!slugFilter || s.slug === slugFilter))
    .map((s) => ({ weightKg: s.weightKg, reps: repsFn ? repsFn(s) : (s.targetReps ?? s.reps ?? 5),
      rir: s.targetRIR ?? 1, targetReps: s.targetReps, isBackoff: s.isBackoff, isPR: s.isPR }));

/* ===========================================================================
 * A. Math + primitives
 * ========================================================================= */
test("e1RM worked example: bench 70kg x8 ≈ 91.7kg (Fitbod), classics lower", () => {
  const e = estimate1RM(70, 8);
  assert.ok(Math.abs(e - 91.7) < 0.5, "got " + e);
});

test("e1RM: a true single equals the weight; RIR credits reps (8@RIR2 == 10@RIR0)", () => {
  assert.equal(estimate1RM(100, 1), 100);
  assert.ok(Math.abs(estimate1RM(70, 8, 2) - estimate1RM(70, 10)) < 1e-9);
  assert.equal(effectiveReps(8, 2), 10);
  assert.equal(effectiveReps(8, 9), 12, "RIR credit caps at 4");
  assert.equal(effectiveReps(20, 0), 15, "trust cap at 15");
});

test("weightForReps round-trips, including ABOVE the trust cap (20-rep sets)", () => {
  const e1 = estimate1RM(70, 8);
  assert.ok(Math.abs(weightForReps(e1, 8) - 70) < 0.2);
  const w20 = weightForReps(100, 20);
  const w15 = weightForReps(100, 15);
  assert.ok(w20 < w15, "20-rep weight must be lighter than 15-rep weight (uncapped inversion)");
});

test("repsToPercent table + extrapolation", () => {
  assert.equal(repsToPercent(1), 1.0);
  assert.equal(repsToPercent(5), 0.89);
  assert.ok(repsToPercent(20) < 0.65);
});

test("roundLoadable: lb users get lb-loadable numbers (5 lb barbell steps)", () => {
  const r = roundLoadable(62.5, "barbell", "lb"); // 137.8 lb ideal
  assert.equal(r.display % 5, 0, "lb display must land on 5 lb steps, got " + r.display);
  assert.equal(r.unit, "lb");
  assert.ok(Math.abs(r.kg - lbToKg(r.display)) < 0.01, "stored kg mirrors the loadable lb");
  const kgR = roundLoadable(61.4, "barbell", "kg");
  assert.equal(kgR.kg % 2.5, 0);
  assert.equal(roundLoadable(50, "bodyweight", "lb").kg, 0);
});

test("parseRange: ranges, ladders, waves, specials", () => {
  assert.deepEqual(parseRange("8-12").min, 8);
  assert.deepEqual(parseRange("12, 10, 8, 6").repsPerSet, [12, 10, 8, 6]);
  assert.deepEqual(parseRange("5/3/8").repsPerSet, [5, 3, 8]);
  assert.equal(parseRange("AMRAP").special, "amrap");
  assert.equal(parseRange("10 Each").special, "perSide");
  assert.equal(parseRange("60 min").special, "duration");
  assert.equal(parseRange("20").min, 20);
});

test("state: band keys, v1 migration, iso week", () => {
  const st = migrateExerciseState({ workingKg: 80, stallCount: 1 });
  assert.equal(readWorking(st, bandKey(5)), 80, "legacy weight readable from any band");
  assert.ok(/^\d{4}-W\d{2}$/.test(isoWeekKey("2026-07-06")));
  assert.equal(isoWeekKey("2026-07-06"), isoWeekKey("2026-07-10"), "same ISO week");
  assert.notEqual(isoWeekKey("2026-07-06"), isoWeekKey("2026-07-13"));
});

test("seedE1RM: sane, low-confidence, null for isolation", () => {
  const s = seedE1RM({ sex: "male", ageYears: 30, bodyweightKg: 80, liftSlug: "back-squat" });
  assert.ok(s.e1rmKg >= 20 && s.recommendTest);
  assert.equal(seedE1RM({ sex: "male", ageYears: 30, bodyweightKg: 80, liftSlug: "barbell-curl" }).e1rmKg, null);
});

/* ===========================================================================
 * A2. Loading instructions (per-side barbell, per-dumbbell)
 * ========================================================================= */
test("classifyImplement: splits the barbell family; dumbbell/kettlebell/machine unaffected", () => {
  assert.equal(classifyImplement(["Barbell"]), "standardBarbell");
  assert.equal(classifyImplement(["EZ Bar"]), "ezBar");
  assert.equal(classifyImplement(["Trap Bar"]), "trapBar");
  assert.equal(classifyImplement(["Smith Machine", "Flat Bench"]), "smithMachine");
  assert.equal(classifyImplement(["T Bar"]), "tBar");
  assert.equal(classifyImplement(["Kettlebells"]), "kettlebell");
  assert.equal(classifyImplement(["Dumbbells", "Flat Bench"]), "dumbbellPair");
  assert.equal(classifyImplement(["Cable Machine"]), "cable");
  assert.equal(classifyImplement(["Leg Press Machine"]), "machine");
  assert.equal(classifyImplement(["Bodyweight"]), "bodyweight");
});

test("getLoadingInstructions: standard barbell splits (total - 20) / 2 per side", () => {
  const r = getLoadingInstructions(62.5, "standardBarbell", "kg");
  assert.equal(r.kind, "perSide");
  assert.equal(r.bar, 20);
  assert.equal(r.perSide, 21.25);
  assert.match(r.text, /21\.25 kg per side/);
});

test("getLoadingInstructions: at/below bar weight clamps to an empty-bar message, never negative", () => {
  const at = getLoadingInstructions(20, "standardBarbell", "kg");
  assert.equal(at.perSide, 0);
  assert.equal(at.emptyBar, true);
  const under = getLoadingInstructions(15, "standardBarbell", "kg");
  assert.equal(under.perSide, 0);
  assert.equal(under.emptyBar, true);
});

test("getLoadingInstructions: every 2.5 kg barbell total lands on a buildable 1.25 kg per-side grid", () => {
  for (let total = 20; total <= 140; total += 2.5) {
    const r = getLoadingInstructions(total, "standardBarbell", "kg");
    const steps = r.perSide / 1.25;
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9, `${total}kg -> ${r.perSide}/side not on the 1.25kg grid`);
  }
});

test("getLoadingInstructions: lb bar uses a native 45 lb default, not a converted 44.1 lb", () => {
  const r = getLoadingInstructions(135, "standardBarbell", "lb");
  assert.equal(r.bar, 45);
  assert.equal(r.perSide, 45);
});

test("getLoadingInstructions: EZ bar and trap bar use their own defaults, not 20 kg", () => {
  assert.equal(getLoadingInstructions(30, "ezBar", "kg").bar, 7.5);
  assert.equal(getLoadingInstructions(30, "ezBar", "kg").perSide, 11.25);
  assert.equal(getLoadingInstructions(45, "trapBar", "kg").bar, 25);
  assert.equal(getLoadingInstructions(45, "trapBar", "kg").perSide, 10);
});

test("getLoadingInstructions: a custom barWeight override is respected (e.g. 15 kg women's bar)", () => {
  const r = getLoadingInstructions(42.5, "standardBarbell", "kg", { barWeight: 15 });
  assert.equal(r.bar, 15);
  assert.equal(r.perSide, 13.75);
});

test("getLoadingInstructions: dumbbell number passes through labeled 'per dumbbell', never halved", () => {
  const r = getLoadingInstructions(18, "dumbbellPair", "kg");
  assert.equal(r.kind, "perDumbbell");
  assert.equal(r.perSide, 18, "must NOT be halved -- the engine already stores per-hand weight");
  assert.match(r.text, /18 kg per dumbbell/);
});

test("getLoadingInstructions: kettlebell, T-bar, machine and cable pass through unmodified", () => {
  for (const impl of ["kettlebell", "tBar", "machine", "cable"]) {
    const r = getLoadingInstructions(24, impl, "kg");
    assert.equal(r.kind, "passthrough");
    assert.equal(r.text, "24 kg");
  }
});

test("getLoadingInstructions: bodyweight and null weights have nothing to load", () => {
  assert.equal(getLoadingInstructions(0, "bodyweight", "kg"), null);
  assert.equal(getLoadingInstructions(null, "standardBarbell", "kg"), null);
});

test("getPrescription: PrescribedSet carries `implement`, classified the same way as its loadCategory", () => {
  const session = getPrescription(plan(), 0, baseProfile(), { exerciseLibrary: LIB });
  const work = session.sets.filter((s) => !s.isWarmup);
  assert.ok(work.length);
  assert.equal(work[0].implement, "standardBarbell");
});

test("getPrescription: a pre-baked loadCategory override (e.g. dumbbellPair) wins over equipment-array guessing", () => {
  const dbEx = ex({ slug: "db-thing", name: "DB Thing", loadCategory: "dumbbellPair" });
  const libWithAmbiguous = {
    ...LIB,
    "db-thing": { name: "DB Thing", primaryMuscles: [], secondaryMuscles: [], equipment: ["Barbell"] },
  };
  const session = getPrescription(
    plan({ days: [{ day: "Day 1", exercises: [dbEx] }] }),
    0,
    baseProfile(),
    { exerciseLibrary: libWithAmbiguous }
  );
  const work = session.sets.filter((s) => !s.isWarmup);
  assert.equal(work[0].implement, "dumbbellPair");
});

test("REGRESSION: pull-up/chin-up ('Pull Up Bar', space-separated) classify as bodyweight, not barbell", () => {
  // Original bug: the bodyweight regex only allowed an optional HYPHEN
  // between "pull" and "up" (pull-?up bar), but the real data uses a SPACE
  // ("Pull Up Bar"), so both classifiers fell through to the barbell default
  // and pull-ups/chin-ups showed a bogus "Empty bar (20 kg)" caption.
  assert.equal(classifyEquipment(["Pull Up Bar"]), "bodyweight");
  assert.equal(classifyImplement(["Pull Up Bar"]), "bodyweight");

  // Integration: even under a worst-case stale loadCategory: "barbell",
  // implementFor() re-derives from the equipment string whenever the coarse
  // category is "barbell", so the fixed regex still wins.
  const pullEx = ex({ slug: "pull-up", name: "Pull Up", loadCategory: "barbell", loadMode: "bodyweight", role: "accessory" });
  const libWithPullup = { ...LIB, "pull-up": { name: "Pull Up", primaryMuscles: [], secondaryMuscles: [], equipment: ["Pull Up Bar"] } };
  const session = getPrescription(plan({ days: [{ day: "Day 1", exercises: [pullEx] }] }), 0, baseProfile(), { exerciseLibrary: libWithPullup });
  const work = session.sets.filter((s) => !s.isWarmup);
  assert.equal(work[0].implement, "bodyweight");
  assert.equal(getLoadingInstructions(work[0].weightDisplay, work[0].implement, "kg"), null, "no bogus barbell caption on a bodyweight set");
});

test("REGRESSION: stale loadCategory+loadMode still prescribes BW for pull-up", () => {
  // plans.enriched.v2.json still tags many pull-up slots as barbell/rir from an
  // older enricher run — categoryFor() must re-derive bodyweight from equipment.
  const pullEx = ex({
    slug: "pull-up", name: "Pull Up", loadCategory: "barbell", loadMode: "rir",
    role: "accessory", repsMin: 6, repsMax: 10, setsMin: 3,
  });
  const libWithPullup = { ...LIB, "pull-up": { name: "Pull Up", primaryMuscles: [], secondaryMuscles: [], equipment: ["Pull Up Bar"] } };
  const session = getPrescription(plan({ days: [{ day: "Day 1", exercises: [pullEx] }] }), 0, baseProfile(), { exerciseLibrary: libWithPullup });
  const work = session.sets.filter((s) => !s.isWarmup);
  assert.equal(work.length, 3);
  assert.equal(work[0].weightDisplay, 0);
  assert.equal(work[0].implement, "bodyweight");

  const weighted = ex({
    slug: "pull-up", name: "Weighted Pull Up", loadCategory: "barbell", loadMode: "rir",
    role: "accessory", repsMin: 5, repsMax: 5, setsMin: 4,
    referenceLift: "bent-over-barbell-row", referencePct: 0.85,
  });
  const weightedSession = getPrescription(plan({ days: [{ day: "Day 1", exercises: [weighted] }] }), 0, baseProfile(), { exerciseLibrary: libWithPullup });
  const weightedWork = weightedSession.sets.filter((s) => !s.isWarmup);
  assert.ok((weightedWork[0].weightDisplay ?? 0) > 0, "Weighted Pull Up keeps external load");
});

test("REGRESSION: IMPLEMENT_OVERRIDE fixes 4 data-tagging gaps found by auditing all 113 exercises", () => {
  const cases = [
    { slug: "skullcrusher", equipment: ["Barbell", "Flat Bench"], expect: "ezBar" }, // tagged Barbell, but an EZ-bar move in virtually every gym
    { slug: "chest-dip", equipment: ["Dip (Parallel) Bar"], expect: "bodyweight" }, // "(Parallel)" broke the plain "dip bar" substring match
    { slug: "tricep-push-up", equipment: [], expect: "bodyweight" }, // empty equipment tag -> enricher defaulted to barbell
    { slug: "reverse-grip-pull-down", equipment: ["Lat Pulldown"], expect: "machine" }, // sibling pulldowns are all machine/cable
  ];
  for (const c of cases) {
    const testEx = ex({ slug: c.slug, name: c.slug, loadCategory: "barbell", role: "accessory" });
    const lib = { ...LIB, [c.slug]: { name: c.slug, primaryMuscles: [], secondaryMuscles: [], equipment: c.equipment } };
    const session = getPrescription(plan({ days: [{ day: "Day 1", exercises: [testEx] }] }), 0, baseProfile(), { exerciseLibrary: lib });
    const work = session.sets.filter((s) => !s.isWarmup);
    assert.equal(work[0].implement, c.expect, c.slug);
  }
});

test("REGRESSION: a barbell-family implement never shows a caption when weightDisplay is 0 (defense in depth)", () => {
  // Belt-and-suspenders added alongside the pull-up fix: a bodyweight set's
  // weightDisplay is always 0/null, so even an undiscovered classification
  // gap (implement wrongly resolving to a barbell type) can't produce a
  // bogus "Empty bar" caption.
  assert.equal(getLoadingInstructions(0, "standardBarbell", "kg"), null);
  assert.equal(getLoadingInstructions(0, "ezBar", "kg"), null);
});

/* ===========================================================================
 * B. Calibration (onboarding known-RM)
 * ========================================================================= */
test("knownLiftToE1RM: valid entry, lb conversion, rejects unusable input", () => {
  const ok = knownLiftToE1RM({ slug: "barbell-bench-press", weight: 70, unit: "kg", reps: 8 });
  assert.ok(ok.ok && Math.abs(ok.e1rmKg - 91.7) < 0.5);
  const lb = knownLiftToE1RM({ slug: "back-squat", weight: 225, unit: "lb", reps: 5 });
  assert.ok(lb.ok && lb.e1rmKg > 100);
  assert.equal(knownLiftToE1RM({ slug: "x", weight: -5, unit: "kg", reps: 5 }).ok, false);
  assert.equal(knownLiftToE1RM({ slug: "x", weight: 50, unit: "kg", reps: 20 }).ok, false, "too high-rep for a trustworthy 1RM");
});

test("applyKnownLifts marks source 'user'; buildProfile wires it through", () => {
  const { profile, applied, rejected } = buildProfile({
    units: "lb", bodyweightLb: 176, sex: "male", ageYears: 28, experience: "intermediate",
    knownLifts: [
      { slug: "barbell-bench-press", weight: 185, unit: "lb", reps: 5 },
      { slug: "back-squat", weight: 50, unit: "kg", reps: 25 }, // rejected
    ],
  });
  assert.equal(applied.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(profile.lifts["barbell-bench-press"].source, "user");
  assert.ok(profile.lifts["barbell-bench-press"].trainingMaxKg > 0);
});

test("getCalibrationLifts: mains + reference lifts, most-used first, capped", () => {
  const p = plan({
    days: [{ day: "D1", exercises: [
      ex({ role: "main", slug: "back-squat" }),
      ex({ role: "main", slug: "barbell-bench-press", name: "Bench" }),
      ex({ role: "accessory", slug: "lat-pulldown", name: "Pulldown", referenceLift: "bent-over-barbell-row", referencePct: 0.9 }),
    ] }],
  });
  const lifts = getCalibrationLifts(p, LIB, 4);
  const slugs = lifts.map((l) => l.slug);
  assert.ok(slugs.includes("back-squat") && slugs.includes("barbell-bench-press") && slugs.includes("bent-over-barbell-row"));
  assert.ok(lifts.length <= 4);
});

test("recalibrateLift resets derived working weights", () => {
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b5: 80 }, stallCount: 2 } } });
  const res = recalibrateLift(prof, "back-squat", 100, 5);
  assert.ok(res.ok);
  assert.deepEqual(prof.exerciseState["back-squat"].working, {});
  assert.equal(prof.lifts["back-squat"].source, "tested");
});

/* ===========================================================================
 * C. Prescription
 * ========================================================================= */
test("F1 rep-band weights: same slug at 5 and 20 reps gets DIFFERENT loads", () => {
  const p = plan({
    progressionModel: "M1",
    days: [{ day: "Workout C", exercises: [
      ex({ name: "Squats", repsMin: 5, repsMax: 5, loadMode: "linear" }),
      ex({ name: "Squats (20 Rep Set)", sets: "1", setsMin: 1, setsMax: 1, reps: "20", repsMin: 20, repsMax: 20, loadMode: "linear", role: "accessory" }),
    ] }],
  });
  const prof = baseProfile({ lifts: { "back-squat": { e1rmKg: 120, trainingMaxKg: 108, source: "user" } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  const w5 = rx.sets.find((s) => s.band === "b5" && !s.isWarmup).weightKg;
  const w20 = rx.sets.find((s) => s.band === "b20" && !s.isWarmup).weightKg;
  assert.ok(w5 > 0 && w20 > 0);
  assert.ok(w20 < w5, `20-rep load (${w20}) must be lighter than 5-rep load (${w5})`);
});

test("F4 Full-Body ramp: listed 5 sets = 2 ramp (60/80%) + 3 working; no generic warm-up stacked", () => {
  const p = plan({
    progressionModel: "M1",
    rampScheme: { includedRampSets: 2, pcts: [0.6, 0.8] },
    days: [{ day: "Workout A", exercises: [ex({ name: "Squats (Ramped)", sets: "5", setsMin: 5, setsMax: 5, loadMode: "ramped", setScheme: "ramped" })] }],
  });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b5: 100 } } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  const sq = rx.sets.filter((s) => s.slug === "back-squat");
  assert.equal(sq.length, 5, "exactly the 5 listed sets — got " + sq.length);
  const ramps = sq.filter((s) => s.isWarmup);
  const work = sq.filter((s) => !s.isWarmup);
  assert.equal(ramps.length, 2);
  assert.equal(work.length, 3);
  assert.deepEqual(ramps.map((s) => s.weightKg), [60, 80]);
  assert.ok(work.every((s) => s.weightKg === 100 && s.reps === 5));
});

test("F3 Bill Starr: Monday 4+1, Wednesday squat capped at 80%, Friday triple @102.5% + 1x8 back-off", () => {
  const starr = plan({
    plan: "Bill Starr 5x5",
    progressionModel: "M1",
    progressionParams: { weeklyIncrementPct: 0.025, stallSessions: 2, resetWeeks: 3, progressBy: "week" },
    loadScheme: { repsAre: "topSetTarget", rampJumpPct: [0.10, 0.15],
      weekly: { fridayTriple: { reps: 3, pctOverMondayTopSet: 0.025 } } },
    days: [
      { day: "Monday", exercises: [ex({ sets: "5", setsMin: 5, setsMax: 5, loadMode: "ramped", setScheme: "ramped" })] },
      { day: "Wednesday", exercises: [ex({ sets: "4", setsMin: 4, setsMax: 4, loadMode: "ramped", setScheme: "ramped" })] },
      { day: "Friday", exercises: [ex({ sets: "6", setsMin: 6, setsMax: 6, reps: "5/3/8", repsMin: 3, repsMax: 8, loadMode: "ramped", setScheme: "ramped" })] },
    ],
  });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b5: 100 } } } });

  const mon = getPrescription(starr, 0, prof, { exerciseLibrary: LIB }).sets;
  assert.equal(mon.length, 5);
  assert.deepEqual(mon.map((s) => s.weightKg), [60, 70, 80, 90, 100]);
  assert.equal(mon.filter((s) => !s.isWarmup).length, 1, "one top set");
  assert.ok(mon[4].isTopSet);

  const wed = getPrescription(starr, 1, prof, { exerciseLibrary: LIB }).sets;
  assert.equal(wed.length, 4);
  assert.deepEqual(wed.map((s) => s.weightKg), [60, 70, 80, 80], "set 4 repeats set 3");
  assert.ok(!wed.some((s) => s.weightKg > 80), "Wednesday squat is capped — no PR attempt");

  const fri = getPrescription(starr, 2, prof, { exerciseLibrary: LIB }).sets;
  assert.equal(fri.length, 6);
  const pr = fri.find((s) => s.isPR);
  assert.ok(pr && Math.abs(pr.weightKg - 102.5) < 0.01 && pr.targetReps === 3);
  const back = fri.find((s) => s.isBackoff);
  assert.ok(back && back.weightKg === 80 && back.targetReps === 8);
});

test("F5 rampAcrossSets: lead-in sets at 85/92.5%, last set at working weight", () => {
  const p = plan({ rampAcrossSets: true,
    days: [{ day: "D1", exercises: [ex({ repsMin: 8, repsMax: 8, loadMode: "rir", role: "accessory" })] }] });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b8: 80 } } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  const sets = rx.sets.filter((s) => !s.isWarmup);
  assert.equal(sets.length, 3);
  assert.ok(sets[0].isLeadIn && sets[1].isLeadIn && !sets[2].isLeadIn);
  assert.ok(sets[0].weightKg < sets[1].weightKg && sets[1].weightKg < sets[2].weightKg);
  assert.equal(sets[2].weightKg, 80);
});

test("F2 M3 prescription honors curReps/curSets from state", () => {
  const p = plan({ progressionModel: "M3",
    days: [{ day: "D1", exercises: [ex({ sets: "3-4", setsMin: 3, setsMax: 4, reps: "3-5", repsMin: 3, repsMax: 5 })] }] });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b3: 100 }, curReps: 4, curSets: 4 } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  const work = rx.sets.filter((s) => !s.isWarmup);
  assert.equal(work.length, 4, "curSets honored");
  assert.ok(work.every((s) => s.targetReps === 4), "curReps honored");
});

test("F8 pyramid: ascend = heavier as reps drop; flat = one weight; phase RIR applies", () => {
  const p = plan({
    phases: [{ untilWeek: 3, targetRIR: 3, label: "Foundation" }, { untilWeek: 99, targetRIR: 2, label: "Overload" }],
    days: [{ day: "D1", exercises: [ex({ loadMode: "pyramid", setScheme: "pyramid", reps: "12, 10, 8", repsMin: 8, repsMax: 12, repsPerSet: [12, 10, 8], targetRIR: 2, role: "accessory" })] }],
  });
  const prof = baseProfile({ programWeek: 2, exerciseState: { "back-squat": { working: { b8: 80 } } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  const w = rx.sets.map((s) => s.weightKg);
  assert.equal(w.length, 3);
  assert.ok(w[0] < w[1] && w[1] < w[2], "ascending load " + w.join(","));
  assert.ok(rx.sets.every((s) => s.targetRIR === 3), "foundation phase RIR 3 overrides");
  const rxFlat = getPrescription(p, 0, { ...prof, pyramidMode: "flat" }, { exerciseLibrary: LIB });
  const wf = rxFlat.sets.map((s) => s.weightKg);
  assert.ok(wf.every((x) => x === wf[0]), "flat mode = one weight " + wf.join(","));
});

test("F7 loadOffsetPct: ICF Workout-B row at 90% of the shared working weight", () => {
  const p = plan({ progressionModel: "M1",
    days: [{ day: "Workout B", exercises: [ex({ slug: "bent-over-barbell-row", name: "Bent Over Row", loadMode: "linear", loadOffsetPct: 0.9 })] }] });
  const prof = baseProfile({ exerciseState: { "bent-over-barbell-row": { working: { b5: 100 } } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  assert.ok(rx.sets.filter((s) => !s.isWarmup).every((s) => s.weightKg === 90));
});

test("M5 wave: A-wave percents, AMRAP last set; deload wave has NO AMRAP", () => {
  const p = plan({
    progressionModel: "M5",
    progressionParams: { wave: [[0.75, 0.8, 0.85], [0.8, 0.85, 0.9], [0.75, 0.85, 0.95], [0.6, 0.65, 0.7]],
      waveReps: [5, 3, [5, 3, 1], 5], tmFactor: 0.9, amrapLastSet: true, deloadWaveIndex: 3 },
    days: [{ day: "Squat Day", exercises: [ex({ loadMode: "percent1RM" })] }],
  });
  const prof = baseProfile({ lifts: { "back-squat": { e1rmKg: 150, trainingMaxKg: 135, source: "user" } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  const work = rx.sets.filter((s) => !s.isWarmup);
  assert.equal(work.length, 3);
  assert.equal(work[2].repsText.includes("AMRAP"), true);
  assert.ok(Math.abs(work[2].weightKg - roundToEquipment(135 * 0.85)) < 0.01);
  const profD = baseProfile({ lifts: { "back-squat": { e1rmKg: 150, trainingMaxKg: 135, source: "user" } },
    exerciseState: { "back-squat": { cycleWeek: 3 } } });
  const rxD = getPrescription(p, 0, profD, { exerciseLibrary: LIB });
  assert.ok(rxD.sets.filter((s) => !s.isWarmup).every((s) => !s.repsText.includes("AMRAP")), "no AMRAP on the deload wave");
});

test("F9 lb user: every emitted barbell load lands on 5 lb steps", () => {
  const p = plan({ days: [{ day: "D1", exercises: [ex({ repsMin: 8, repsMax: 12, loadMode: "rir" })] }] });
  const prof = baseProfile({ units: "lb", lifts: { "back-squat": { e1rmKg: 120, trainingMaxKg: 108, source: "user" } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  for (const s of rx.sets) {
    if (s.weightDisplay == null || s.weightDisplay === 0) continue;
    assert.equal(s.weightDisplay % 5, 0, s.name + " " + s.weightDisplay + " lb not loadable");
    assert.equal(s.unit, "lb");
  }
});

test("duration + bodyweight passthrough; bodyweight rep target moves with history", () => {
  const p = plan({ days: [{ day: "D1", exercises: [
    ex({ slug: "cardio", name: "Cardio", loadMode: "duration", reps: "20 min" }),
    ex({ slug: "push-up", name: "Push Up", loadMode: "bodyweight", loadCategory: "bodyweight", repsMin: 10, repsMax: 20, role: "accessory" }),
  ] }] });
  const prof = baseProfile({ exerciseState: { "push-up": { working: {}, nextReps: { b10: 14 } } } });
  const rx = getPrescription(p, 0, prof, { exerciseLibrary: LIB });
  assert.equal(rx.sets.find((s) => s.slug === "cardio").weightKg, null);
  const pu = rx.sets.filter((s) => s.slug === "push-up");
  assert.ok(pu.every((s) => s.weightKg === 0 && s.targetReps === 14), "beat-your-last-count target");
});

/* ===========================================================================
 * D. Progression
 * ========================================================================= */
test("P1 e1RM update credits RIR and never lowers a user-entered max silently", () => {
  const p = plan();
  const prof = baseProfile({ lifts: { "back-squat": { e1rmKg: 150, trainingMaxKg: 135, source: "user" } } });
  const { change } = applyProgression(p, ex(), [{ weightKg: 100, reps: 5, rir: 2 }], prof, { exerciseLibrary: LIB });
  assert.equal(prof.lifts["back-squat"].e1rmKg, 150, "not lowered");
  assert.equal(change.details.recalibrationSuggested, true, "flags the gap instead");
  const prof2 = baseProfile();
  applyProgression(p, ex(), [{ weightKg: 100, reps: 5, rir: 2 }], prof2, { exerciseLibrary: LIB });
  assert.ok(Math.abs(prof2.lifts["back-squat"].e1rmKg - estimate1RM(100, 5, 2)) < 0.01, "RIR credited");
});

test("M1: increment on success; 2 stalls → -10% (state under the right band)", () => {
  const p = plan({ progressionModel: "M1", progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, stallSessions: 2, deloadFactor: 0.9 } });
  const e = ex({ loadMode: "linear" });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b5: 100 } } } });
  applyProgression(p, e, [{ weightKg: 100, reps: 5 }, { weightKg: 100, reps: 5 }, { weightKg: 100, reps: 5 }], prof, { exerciseLibrary: LIB });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b5"), 105, "+5 (lower-body lift)");
  applyProgression(p, e, [{ weightKg: 105, reps: 4 }], prof, { exerciseLibrary: LIB });
  applyProgression(p, e, [{ weightKg: 105, reps: 4 }], prof, { exerciseLibrary: LIB });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b5"), roundToEquipment(105 * 0.9), "reset after 2 stalls");
});

test("P3 Bill Starr: PR triple drives the weekly bump; once per ISO week; missed PRs reset ~3 weeks", () => {
  const starr = plan({
    progressionModel: "M1",
    progressionParams: { weeklyIncrementPct: 0.025, stallSessions: 2, resetWeeks: 3, progressBy: "week" },
    loadScheme: { repsAre: "topSetTarget", rampJumpPct: [0.10, 0.15], weekly: { fridayTriple: { reps: 3, pctOverMondayTopSet: 0.025 } } },
  });
  const e = ex({ loadMode: "ramped", setScheme: "ramped" });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b5: 100 } } } });
  // Monday log (top set only) — must NOT bump
  applyProgression(starr, e, [{ weightKg: 100, reps: 5, targetReps: 5 }], prof, { exerciseLibrary: LIB, date: "2026-07-06" });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b5"), 100, "Monday holds");
  // Friday PR triple made → next week's working = triple weight (once per week)
  applyProgression(starr, e, [{ weightKg: 102.5, reps: 3, targetReps: 3, isPR: true }], prof, { exerciseLibrary: LIB, date: "2026-07-10" });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b5"), 102.5);
  applyProgression(starr, e, [{ weightKg: 105, reps: 3, targetReps: 3, isPR: true }], prof, { exerciseLibrary: LIB, date: "2026-07-10" });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b5"), 102.5, "second bump same week blocked");
  // Two missed PR weeks → reset back ~3 weeks (102.5 × 1.025^-3 ≈ 95.2 → 95)
  applyProgression(starr, e, [{ weightKg: 105, reps: 2, targetReps: 3, isPR: true }], prof, { exerciseLibrary: LIB, date: "2026-07-17" });
  applyProgression(starr, e, [{ weightKg: 105, reps: 2, targetReps: 3, isPR: true }], prof, { exerciseLibrary: LIB, date: "2026-07-24" });
  const after = readWorking(prof.exerciseState["back-squat"], "b5");
  assert.ok(Math.abs(after - 95) <= 2.5, "reset ≈ 3 weeks back, got " + after);
});

test("M2: mid-range success advances the rep target; top-of-range adds weight and resets target", () => {
  const p = plan();
  const e = ex({ reps: "8-12", repsMin: 8, repsMax: 12, loadMode: "rir", role: "accessory" });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b8: 80 } } } });
  applyProgression(p, e, [{ weightKg: 80, reps: 9 }, { weightKg: 80, reps: 9 }, { weightKg: 80, reps: 8 }], prof, { exerciseLibrary: LIB });
  const st = prof.exerciseState["back-squat"];
  assert.equal(st.nextReps.b8, 10, "next target = best + 1");
  assert.equal(readWorking(st, "b8"), 80, "weight held");
  applyProgression(p, e, [{ weightKg: 80, reps: 12 }, { weightKg: 80, reps: 12 }, { weightKg: 80, reps: 12 }], prof, { exerciseLibrary: LIB });
  assert.equal(readWorking(st, "b8"), 85, "top of range on all sets → +5 (lower-body)");
  assert.equal(st.nextReps.b8, 8, "target back to the bottom of the range");
});

test("P5 M2 fixedTarget (Conditioning): building reps is NOT a stall; target hit adds weight", () => {
  const p = plan({ progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, stallSessions: 4, fixedTarget: true, deloadFactor: 0.9 } });
  const e = ex({ reps: "20", repsMin: 20, repsMax: 20, loadMode: "rir", role: "accessory" });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b20: 30 } } } });
  const { change } = applyProgression(p, e, [{ weightKg: 30, reps: 14 }, { weightKg: 30, reps: 12 }, { weightKg: 30, reps: 11 }], prof, { exerciseLibrary: LIB });
  assert.equal(change.action, "buildingReps");
  assert.equal(prof.exerciseState["back-squat"].stallCount, 0, "building up is normal");
  assert.equal(prof.exerciseState["back-squat"].nextReps.b20, 15);
  applyProgression(p, e, [{ weightKg: 30, reps: 20 }, { weightKg: 30, reps: 20 }, { weightKg: 30, reps: 20 }], prof, { exerciseLibrary: LIB });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b20"), 35, "target reached → add weight");
});

test("P6 M3: reps → sets (capped at setsMax) → weight+reset", () => {
  const p = plan({ progressionModel: "M3", progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 2.5, stallSessions: 2 } });
  const e = ex({ sets: "3-4", setsMin: 3, setsMax: 4, reps: "3-5", repsMin: 3, repsMax: 5 });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b3: 100 } } } });
  const hit = (n, reps) => Array.from({ length: n }, () => ({ weightKg: 100, reps }));
  applyProgression(p, e, hit(3, 3), prof, { exerciseLibrary: LIB }); // 3→4 reps
  applyProgression(p, e, hit(3, 4), prof, { exerciseLibrary: LIB }); // 4→5 reps
  applyProgression(p, e, hit(3, 5), prof, { exerciseLibrary: LIB }); // reps maxed → add set
  let st = prof.exerciseState["back-squat"];
  assert.equal(st.curSets, 4, "set added");
  assert.equal(st.curReps, 3, "reps reset to bottom");
  applyProgression(p, e, hit(4, 3), prof, { exerciseLibrary: LIB });
  applyProgression(p, e, hit(4, 4), prof, { exerciseLibrary: LIB });
  applyProgression(p, e, hit(4, 5), prof, { exerciseLibrary: LIB }); // sets maxed at 4 → weight
  st = prof.exerciseState["back-squat"];
  assert.equal(readWorking(st, "b3"), 102.5, "weight added");
  assert.equal(st.curSets, 3, "sets reset");
  assert.ok(st.curSets <= 4, "NEVER exceeds the page's setsMax");
});

test("M4 rep-goal margins: small jump / big jump / miss (back-off excluded)", () => {
  const p = plan({ progressionModel: "M4",
    progressionParams: { repGoalMarginBig: 4, smallJumpUpperKg: 2.5, smallJumpLowerKg: 2.5, bigJumpUpperKg: 5, bigJumpLowerKg: 5, deloadFactor: 0.9 } });
  const e = ex({ slug: "barbell-bench-press", name: "Bench", reps: "15", repsMin: 15, repsMax: 15, loadMode: "repGoal", setsMin: 5, setsMax: 5 });
  const prof = baseProfile({ exerciseState: { "barbell-bench-press": { working: { b3: 100 } } } });
  const sets = (reps) => reps.map((r) => ({ weightKg: 100, reps: r })).concat([{ weightKg: 80, reps: 12, isBackoff: true }]);
  let r = applyProgression(p, e, sets([4, 3, 3, 3, 3]), prof, { exerciseLibrary: LIB });
  assert.equal(r.change.action, "smallJump", "16 vs 15 → small");
  prof.exerciseState["barbell-bench-press"].working = { b3: 100 };
  r = applyProgression(p, e, sets([5, 4, 4, 3, 3]), prof, { exerciseLibrary: LIB });
  assert.equal(r.change.action, "bigJump", "19 vs 15 → big");
  prof.exerciseState["barbell-bench-press"].working = { b3: 100 };
  r = applyProgression(p, e, sets([3, 3, 3, 2, 2]), prof, { exerciseLibrary: LIB });
  assert.equal(r.change.action, "miss");
});

test("M5: wave advances; TM bumps at the end of wave C; missed AMRAP resets TM -10%", () => {
  const p = plan({ progressionModel: "M5",
    progressionParams: { waveReps: [5, 3, [5, 3, 1], 5], tmFactor: 0.9, addUpperKg: 2.27, addLowerKg: 4.54, resetTmFactor: 0.9 } });
  const e = ex({ loadMode: "percent1RM" });
  const prof = baseProfile({ lifts: { "back-squat": { e1rmKg: 150, trainingMaxKg: 135, source: "user" } } });
  let r = applyProgression(p, e, [{ weightKg: 101, reps: 5 }, { weightKg: 108, reps: 5 }, { weightKg: 115, reps: 8 }], prof, { exerciseLibrary: LIB });
  assert.equal(r.change.action, "advanceWave");
  prof.exerciseState["back-squat"].cycleWeek = 2; // jump to wave C
  r = applyProgression(p, e, [{ weightKg: 101, reps: 5 }, { weightKg: 115, reps: 3 }, { weightKg: 128, reps: 3 }], prof, { exerciseLibrary: LIB });
  assert.equal(r.change.action, "TM-bump");
  assert.ok(Math.abs(prof.lifts["back-squat"].trainingMaxKg - (135 + 4.54)) < 0.01);
  prof.exerciseState["back-squat"].cycleWeek = 2;
  const tmBefore = prof.lifts["back-squat"].trainingMaxKg;
  r = applyProgression(p, e, [{ weightKg: 101, reps: 5 }, { weightKg: 115, reps: 3 }, { weightKg: 130, reps: 0 }], prof, { exerciseLibrary: LIB });
  assert.equal(r.change.action, "TM-reset-10%");
  assert.ok(Math.abs(prof.lifts["back-squat"].trainingMaxKg - tmBefore * 0.9) < 0.01);
});

test("P4 pyramid progression: all ladder targets hit → +increment; 3 misses → -10%", () => {
  const p = plan({ progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, stallSessions: 3, deloadFactor: 0.9 } });
  const e = ex({ loadMode: "pyramid", setScheme: "pyramid", reps: "12, 10, 8", repsMin: 8, repsMax: 12, repsPerSet: [12, 10, 8], role: "accessory" });
  const prof = baseProfile({ exerciseState: { "back-squat": { working: { b8: 80 } } } });
  applyProgression(p, e, [
    { weightKg: 65, reps: 12, targetReps: 12 }, { weightKg: 72.5, reps: 10, targetReps: 10 }, { weightKg: 80, reps: 8, targetReps: 8 },
  ], prof, { exerciseLibrary: LIB });
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b8"), 85, "ladder complete → +5 on the anchor");
  for (let i = 0; i < 3; i++) {
    applyProgression(p, e, [
      { weightKg: 67.5, reps: 12, targetReps: 12 }, { weightKg: 75, reps: 9, targetReps: 10 }, { weightKg: 85, reps: 6, targetReps: 8 },
    ], prof, { exerciseLibrary: LIB });
  }
  assert.equal(readWorking(prof.exerciseState["back-squat"], "b8"), roundToEquipment(85 * 0.9), "3 misses → deload");
});

test("P7 offset entries never move the shared working weight", () => {
  const p = plan({ progressionModel: "M1" });
  const e = ex({ slug: "bent-over-barbell-row", name: "Bent Over Row", loadMode: "linear", loadOffsetPct: 0.9 });
  const prof = baseProfile({ exerciseState: { "bent-over-barbell-row": { working: { b5: 100 } } } });
  applyProgression(p, e, [{ weightKg: 90, reps: 5 }, { weightKg: 90, reps: 5 }, { weightKg: 90, reps: 5 }], prof, { exerciseLibrary: LIB });
  assert.equal(readWorking(prof.exerciseState["bent-over-barbell-row"], "b5"), 100, "A-day weight untouched by the 90% day");
});

test("P8 bodyweight: next rep target = best + 1", () => {
  const p = plan();
  const e = ex({ slug: "push-up", name: "Push Up", loadMode: "bodyweight", loadCategory: "bodyweight", repsMin: 10, repsMax: 20, role: "accessory" });
  const prof = baseProfile();
  applyProgression(p, e, [{ weightKg: 0, reps: 13 }, { weightKg: 0, reps: 11 }], prof, { exerciseLibrary: LIB });
  assert.equal(prof.exerciseState["push-up"].nextReps.b10, 14);
});

test("feedbackToLoggedSet echoes isPR/isBackoff so Bill Starr progression works via chips", () => {
  const set = { weightKg: 102.5, reps: 3, targetReps: 3, targetRIR: 0, isPR: true, isBackoff: false };
  const logged = feedbackToLoggedSet(ex(), set, "good");
  assert.equal(logged.isPR, true);
  assert.equal(logged.targetReps, 3);
});

/* ===========================================================================
 * E. Dataset acceptance (needs plans.enriched.v2.json — generate first)
 * ========================================================================= */
const hasDataset = fs.existsSync(DATASET);

test("ACCEPTANCE: every set of all 16 plans resolves concrete + loadable (cold AND calibrated users)",
  { skip: !hasDataset && "plans.enriched.v2.json not generated yet — run: node enrich-plans-v2.mjs" },
  () => {
    const data = JSON.parse(fs.readFileSync(DATASET, "utf8"));
    const lib = data.exerciseLibrary;
    assert.ok(data.plans.length >= 16, "expected >= 16 plans, got " + data.plans.length);

    const profiles = [
      baseProfile(), // cold start
      baseProfile({ units: "lb", lifts: {
        "back-squat": { e1rmKg: 140, trainingMaxKg: 126, source: "user" },
        "barbell-bench-press": { e1rmKg: 100, trainingMaxKg: 90, source: "user" },
        deadlift: { e1rmKg: 180, trainingMaxKg: 162, source: "user" },
        "barbell-shoulder-press": { e1rmKg: 60, trainingMaxKg: 54, source: "user" },
        "bent-over-barbell-row": { e1rmKg: 90, trainingMaxKg: 81, source: "user" },
      } }),
    ];
    for (const plan of data.plans) {
      for (const profile of profiles) {
        const prof = JSON.parse(JSON.stringify(profile));
        for (let di = 0; di < plan.days.length; di++) {
          const rx = getPrescription(plan, di, prof, { exerciseLibrary: lib, loadConfig: data.loadConfig });
          for (const s of rx.sets) {
            const tag = plan.plan + " / " + rx.day + " / " + s.name;
            if (s.loadMode === "duration") { assert.equal(s.weightKg, null, tag); continue; }
            if (s.loadMode === "bodyweight" || (s.implement === "bodyweight" && (s.weightKg ?? 0) === 0)) {
              assert.equal(s.weightKg, 0, tag); continue;
            }
            assert.ok(s.weightKg > 0, tag + " weight " + s.weightKg);
            assert.ok(s.reps != null || /amrap|amqrap/i.test(s.repsText), tag + " reps");
            if (prof.units === "lb" && s.weightDisplay > 0 && (s.band || "") !== "" ) {
              const step = { barbell: 5, dumbbellPair: 5, machine: 10, cable: 10 }[
                (lib[s.slug] && classifyEquipment(lib[s.slug].equipment)) || "barbell"] || 5;
              assert.ok(Math.abs(s.weightDisplay % step) < 1e-9, tag + " lb-unloadable " + s.weightDisplay);
            }
          }
        }
      }
    }
  });

test("ACCEPTANCE: audited plan structures present in the enriched data",
  { skip: !hasDataset && "plans.enriched.v2.json not generated yet — run: node enrich-plans-v2.mjs" },
  () => {
    const data = JSON.parse(fs.readFileSync(DATASET, "utf8"));
    const byName = (frag) => data.plans.find((p) => p.plan.toLowerCase().includes(frag));
    assert.ok(byName("full body").rampScheme, "D5 Full Body rampScheme");
    assert.equal(byName("fat destroyer").progressionModel, "M2", "D1 Fat Destroyer M2");
    assert.ok(byName("conditioning").progressionParams.fixedTarget, "D2 fixedTarget");
    assert.equal(byName("conditioning").deload.method, "restWeek", "D2 restWeek");
    assert.ok(byName("3 day ppl").rampAcrossSets, "D6 3-Day PPL");
    assert.ok(byName("12 week push") ? byName("12 week push").rampAcrossSets : byName("ppl for women").rampAcrossSets, "D6 12-Wk PPL W");
    assert.ok(byName("40").phases && byName("40").phases.length >= 3, "D7 phases");
    const icf = byName("icf");
    const bRow = icf.days.flatMap((d) => /workout b/i.test(d.day) ? d.exercises : [])
      .find((e) => e.slug === "bent-over-barbell-row");
    assert.equal(bRow && bRow.loadOffsetPct, 0.9, "D4 ICF B-row offset");
    const shul = byName("shul");
    const hyperDay = shul.days.find((d) => /hypertrophy/i.test(d.day));
    assert.ok(hyperDay.exercises.every((e) => e.restSec <= 60), "D3 SHUL hypertrophy rest 45-60s");
    // Alternates all resolve
    for (const p of data.plans) for (const d of p.days) for (const e of d.exercises) {
      assert.ok(data.exerciseLibrary[e.slug], p.plan + " unresolved slug " + e.slug);
      for (const a of e.alternates) assert.ok(data.exerciseLibrary[a], p.plan + " unresolved alternate " + a);
    }
  });
