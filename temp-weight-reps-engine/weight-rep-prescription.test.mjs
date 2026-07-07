/**
 * weight-rep-prescription.test.mjs
 * Unit + acceptance tests for the prescription/progression engine.
 * Run:  node --test weight-rep-prescription.test.mjs    (or: node weight-rep-prescription.test.mjs)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getPrescription, applyProgression } from "./weight-rep-prescription.mjs";
import { estimate1RM, weightForReps, classifyEquipment, roundToEquipment } from "./weight-rep-engine.js";

const data = JSON.parse(fs.readFileSync("plans.enriched.json", "utf8"));
const lib = data.exerciseLibrary;
const OPT = { exerciseLibrary: lib, loadConfig: data.loadConfig };
const findPlan = (s) => data.plans.find((p) => p.plan.toLowerCase().includes(s));
const exBySlug = (plan, slug) => { for (const d of plan.days) for (const e of d.exercises) if (e.slug === slug) return e; };
const coldUser = () => ({ units: "kg", bodyweightKg: 80, sex: "male", ageYears: 30, experience: "beginner", lifts: {}, exerciseState: {} });
const work = (rx, slug) => rx.sets.filter((s) => !s.isWarmup && (!slug || s.slug === slug));

/* ---------------------------------------------------------------- primitives */
test("e1RM round-trips: weightForReps(estimate1RM(w,r),r) ~= w", () => {
  for (const [w, r] of [[60, 5], [100, 3], [40, 10], [80, 8], [120, 2], [20, 12], [52.5, 6]]) {
    const back = weightForReps(estimate1RM(w, r), r);
    assert.ok(Math.abs(back - w) < 0.5, "round-trip " + w + "x" + r + " => " + back);
  }
});

/* ------------------------------------------------ ACCEPTANCE: every set resolves */
test("ACCEPTANCE: every working set across all 16 plans resolves to a concrete, loadable prescription (cold + populated)", () => {
  const populated = {
    units: "kg", bodyweightKg: 85, sex: "male", ageYears: 32, experience: "intermediate",
    lifts: {
      "barbell-bench-press": { e1rmKg: 100, trainingMaxKg: 90, source: "estimated" },
      "back-squat": { e1rmKg: 140, trainingMaxKg: 126, source: "tested" },
      deadlift: { e1rmKg: 170, trainingMaxKg: 153, source: "estimated" },
      "barbell-shoulder-press": { e1rmKg: 60, trainingMaxKg: 54, source: "estimated" },
      "bent-over-barbell-row": { e1rmKg: 90, trainingMaxKg: 81, source: "estimated" },
    },
    exerciseState: {},
  };
  for (const profile of [coldUser(), populated]) {
    for (const plan of data.plans) {
      for (let di = 0; di < plan.days.length; di++) {
        const rx = getPrescription(plan, di, profile, OPT);
        for (const s of rx.sets) {
          if (s.isWarmup) { assert.ok(s.weightKg >= 0, "warmup >=0"); continue; }
          if (s.loadMode === "duration") { assert.equal(s.weightKg, null); assert.ok(s.repsText, "duration has reps text"); continue; }
          assert.notEqual(s.weightKg, null, plan.plan + "/" + s.slug + " null weight (" + s.loadMode + ")");
          assert.ok(s.weightKg >= 0, plan.plan + "/" + s.slug + " negative weight");
          assert.ok(s.reps != null || (s.repsText && s.repsText.length), plan.plan + "/" + s.slug + " missing reps");
          if (s.weightKg > 0) {
            const cat = classifyEquipment((lib[s.slug] && lib[s.slug].equipment) || []);
            assert.equal(roundToEquipment(s.weightKg, cat), s.weightKg, plan.plan + "/" + s.slug + " unloadable " + s.weightKg + " (" + cat + ")");
          }
        }
      }
    }
  }
});

/* ----------------------------------------------------- ACCEPTANCE: alternates */
test("ACCEPTANCE: switching to any alternate slug still yields a valid prescription", () => {
  const plan = findPlan("phul");
  const day = plan.days[0];
  for (const ex of day.exercises) {
    for (const alt of ex.alternates || []) {
      assert.ok(lib[alt], "alt in library: " + alt);
      // Build a one-exercise day with the alternate swapped in, carrying the same role/loadMode.
      const swapped = Object.assign({}, ex, { slug: alt, name: lib[alt].name, loadCategory: classifyEquipment(lib[alt].equipment) });
      const miniPlan = Object.assign({}, plan, { days: [{ day: "swap", exercises: [swapped] }] });
      const rx = getPrescription(miniPlan, 0, coldUser(), OPT);
      const w = work(rx, alt);
      assert.ok(w.length >= 1, "alt prescribes >=1 set: " + alt);
      assert.ok(w[0].weightKg != null && w[0].weightKg >= 0, "alt has weight: " + alt);
    }
  }
});

/* --------------------------------------------------------- ACCEPTANCE: cold start */
test("ACCEPTANCE: cold-start user gets a sensible session + a 'calibration recommended' flag", () => {
  const plan = findPlan("phul");
  const rx = getPrescription(plan, 0, coldUser(), OPT);
  assert.ok(work(rx).length > 0, "produces working sets");
  const calib = rx.messages.filter((m) => m.type === "calibration");
  assert.ok(calib.length > 0, "surfaces calibration messages for un-tested lifts");
});

/* -------------------------------------------------------------------- M1 linear */
test("M1 (linear, ICF): +increment when reps hit; -10% reset after the stall", () => {
  const plan = findPlan("icf 5x5");
  const ex = exBySlug(plan, "back-squat");
  const up = coldUser(); up.experience = "intermediate";
  let rx = getPrescription(plan, 0, up, OPT);
  const start = work(rx, "back-squat")[0].weightKg;
  applyProgression(plan, ex, work(rx, "back-squat").map((s) => ({ weightKg: s.weightKg, reps: ex.repsMin, rir: 1 })), up, OPT);
  const afterHit = up.exerciseState["back-squat"].workingKg;
  assert.ok(afterHit > start, "increment on success");
  // two consecutive misses -> reset ~ -10%
  for (let i = 0; i < 2; i++) {
    rx = getPrescription(plan, 0, up, OPT);
    var before = up.exerciseState["back-squat"].workingKg;
    applyProgression(plan, ex, work(rx, "back-squat").map((s) => ({ weightKg: s.weightKg, reps: ex.repsMin - 2, rir: 0 })), up, OPT);
  }
  const after = up.exerciseState["back-squat"].workingKg;
  assert.ok(after < before, "reset drops the weight");
  assert.ok(Math.abs(after - before * 0.9) <= 2.5, "reset is about -10%");
});

/* ------------------------------------------------------- M2 double progression */
test("M2 (double progression, PHUL): weight is monotonic when top of range is hit every time", () => {
  const plan = findPlan("phul");
  const ex = exBySlug(plan, "barbell-bench-press");
  const up = coldUser();
  const seq = [];
  for (let i = 0; i < 6; i++) {
    const rx = getPrescription(plan, 0, up, OPT);
    const ws = work(rx, "barbell-bench-press");
    seq.push(ws[0].weightKg);
    applyProgression(plan, ex, ws.map((s) => ({ weightKg: s.weightKg, reps: ex.repsMax, rir: 1 })), up, OPT);
  }
  for (let i = 1; i < seq.length; i++) assert.ok(seq[i] >= seq[i - 1], "non-decreasing");
  assert.ok(seq[seq.length - 1] > seq[0], "net increase: " + seq.join(","));
});

/* ------------------------------------------------ M3 reps -> sets -> weight (SHUL) */
test("M3 (SHUL): progression climbs reps, then sets, then weight", () => {
  const plan = findPlan("shul");
  let ex = null;
  for (const d of plan.days) for (const e of d.exercises) if (e.role === "main" && e.loadMode === "rir") { ex = e; break; }
  assert.ok(ex, "found an M3 main lift");
  const up = coldUser(); up.experience = "intermediate";
  const actions = [];
  for (let i = 0; i < 26; i++) {
    const rx = getPrescription(plan, plan.days.findIndex((d) => d.exercises.includes(ex)), up, OPT);
    const ws = work(rx, ex.slug);
    const target = (up.exerciseState[ex.slug] && up.exerciseState[ex.slug].curReps) || ex.repsMin;
    const { change } = applyProgression(plan, ex, ws.map((s) => ({ weightKg: s.weightKg, reps: Math.max(target, ex.repsMax), rir: 1 })), up, OPT);
    actions.push(change.action);
  }
  assert.ok(actions.includes("addRep"), "ladders reps");
  assert.ok(actions.includes("addSet"), "then adds a set");
  assert.ok(actions.includes("addWeight+reset"), "then adds weight: " + actions.join(","));
});

/* ----------------------------------------------------------- M4 rep-goal (6-day) */
test("M4 (6-day rep-goal): beating the total goal by a lot triggers a bigger jump", () => {
  const plan = findPlan("6 day ppl");
  let ex = null; for (const d of plan.days) { for (const e of d.exercises) if (e.role === "main") { ex = e; break; } if (ex) break; }
  const up = coldUser(); up.experience = "intermediate";
  const rx = getPrescription(plan, 0, up, OPT);
  const ws = work(rx, ex.slug);
  const before = ws[0].weightKg;
  const { change } = applyProgression(plan, ex, ws.map((s) => ({ weightKg: s.weightKg, reps: (s.reps || 10) + 4, rir: 0 })), up, OPT);
  assert.equal(change.action, "bigJump");
  assert.ok(up.exerciseState[ex.slug].workingKg > before);
});

/* ------------------------------------------------------- M5 wave / TM (5/3/1) */
test("M5 (5/3/1): Training Max bumps over a cycle when the AMRAP is met, and resets ~10% on a miss", () => {
  const plan = findPlan("wendler");
  const ex = exBySlug(plan, "back-squat");
  const base = () => ({ units: "kg", bodyweightKg: 90, sex: "male", ageYears: 30, experience: "intermediate",
    lifts: { "back-squat": { e1rmKg: 140, trainingMaxKg: 126, source: "tested" } }, exerciseState: { "back-squat": { cycleWeek: 0 } } });
  // Met cycle: TM should rise.
  let up = base(); let tm0 = up.lifts["back-squat"].trainingMaxKg;
  for (let wk = 0; wk < 3; wk++) {
    const rx = getPrescription(plan, 0, up, OPT);
    const ws = work(rx, "back-squat");
    applyProgression(plan, ex, ws.map((s) => ({ weightKg: s.weightKg, reps: s.reps == null ? 5 : s.reps, rir: 1 })), up, OPT);
  }
  assert.ok(up.lifts["back-squat"].trainingMaxKg > tm0, "TM bumped after a met cycle");
  // Missed AMRAP at week 2 -> reset.
  up = base(); up.exerciseState["back-squat"].cycleWeek = 2; const tmPrev = up.lifts["back-squat"].trainingMaxKg;
  const rx = getPrescription(plan, 0, up, OPT);
  const ws = work(rx, "back-squat");
  applyProgression(plan, ex, ws.map((s) => ({ weightKg: s.weightKg, reps: s.reps == null ? 0 : s.reps, rir: 0 })), up, OPT);
  assert.ok(up.lifts["back-squat"].trainingMaxKg < tmPrev, "TM reset after missed AMRAP");
});

/* ------------------------------------------------------------------ bodyweight */
test("bodyweight: no external load, tracks reps", () => {
  let found = null, plan = null;
  outer: for (const p of data.plans) for (const d of p.days) for (const e of d.exercises) if (e.loadMode === "bodyweight") { found = e; plan = p; break outer; }
  assert.ok(found, "dataset has a bodyweight movement");
  const di = plan.days.findIndex((d) => d.exercises.includes(found));
  const rx = getPrescription(plan, di, coldUser(), OPT);
  const ws = work(rx, found.slug);
  assert.ok(ws.length > 0 && ws.every((s) => s.weightKg === 0), "bodyweight sets carry no load");
});

/* ------------------------------------------------------------------- unilateral */
test("unilateral: prescribed per side", () => {
  let found = null, plan = null;
  outer: for (const p of data.plans) for (const d of p.days) for (const e of d.exercises) if (e.unilateral && e.loadMode !== "duration") { found = e; plan = p; break outer; }
  assert.ok(found, "dataset has a unilateral movement");
  const di = plan.days.findIndex((d) => d.exercises.includes(found));
  const rx = getPrescription(plan, di, coldUser(), OPT);
  const ws = work(rx, found.slug);
  assert.ok(ws.some((s) => /side/.test(s.repsText)), "reps text marks per-side: " + ws.map((s) => s.repsText));
});

/* --------------------------------------------------------------------- pyramid */
test("pyramid (40+): load ascends as reps descend; heaviest set drives progression", () => {
  const plan = findPlan("8 week muscle building 40");
  let ex = null, di = 0;
  for (let i = 0; i < plan.days.length; i++) for (const e of plan.days[i].exercises) if (e.setScheme === "pyramid") { ex = e; di = i; break; }
  assert.ok(ex, "has a pyramid exercise");
  const rx = getPrescription(plan, di, coldUser(), OPT);
  const ws = work(rx, ex.slug);
  assert.equal(ws.length, ex.repsPerSet.length, "one set per ladder step");
  for (let i = 1; i < ws.length; i++) {
    if (ws[i].reps < ws[i - 1].reps) assert.ok(ws[i].weightKg >= ws[i - 1].weightKg, "heavier as reps drop");
  }
  // heaviest set is the lowest-rep one
  const heaviest = ws.reduce((a, b) => (b.weightKg > a.weightKg ? b : a));
  assert.equal(heaviest.reps, Math.min.apply(null, ex.repsPerSet));
});

/* ----------------------------------------------------------------------- AMRAP */
test("AMRAP/Failure: no fixed rep count; the logged result feeds e1RM", () => {
  let found = null, plan = null;
  outer: for (const p of data.plans) for (const d of p.days) for (const e of d.exercises) if (e.special === "amrap" && e.loadMode !== "bodyweight") { found = e; plan = p; break outer; }
  assert.ok(found, "dataset has an AMRAP loaded movement");
  const di = plan.days.findIndex((d) => d.exercises.includes(found));
  const up = coldUser();
  const rx = getPrescription(plan, di, up, OPT);
  const ws = work(rx, found.slug);
  assert.ok(ws.some((s) => /AMRAP/.test(s.repsText)), "AMRAP set carries no fixed rep target");
  // Log a strong AMRAP -> e1RM should be recorded.
  applyProgression(plan, found, ws.map((s) => ({ weightKg: s.weightKg || 20, reps: 15, rir: 0 })), up, OPT);
  assert.ok(up.lifts[found.slug] && up.lifts[found.slug].e1rmKg > 0, "AMRAP result produced an e1RM");
});

/* -------------------------------------------------------------------- superset */
test("superset (A1/A2): both moves are prescribed and each carries its own rest", () => {
  // Synthetic pair (no A1/A2 labels exist in the current dataset).
  const a1 = { name: "A1 Barbell Bench Press", slug: "barbell-bench-press", role: "main", loadMode: "rir", setScheme: "straight", setsMin: 3, setsMax: 3, repsMin: 8, repsMax: 12, targetRIR: 2, restSec: 30, increment: { kg: 2.5 }, referenceLift: "barbell-bench-press", referencePct: null, alternates: [] };
  const a2 = { name: "A2 Bent Over Row", slug: "bent-over-barbell-row", role: "main", loadMode: "rir", setScheme: "straight", setsMin: 3, setsMax: 3, repsMin: 8, repsMax: 12, targetRIR: 2, restSec: 90, increment: { kg: 2.5 }, referenceLift: "bent-over-barbell-row", referencePct: null, alternates: [] };
  const plan = { plan: "Synthetic Superset", progressionModel: "M2", progressionParams: { incrementUpperKg: 2.5 }, defaultRIR: { strength: 1, hypertrophy: 2 }, deload: {}, days: [{ day: "Pair", exercises: [a1, a2] }] };
  const rx = getPrescription(plan, 0, coldUser(), OPT);
  assert.ok(work(rx, "barbell-bench-press").length === 3, "A1 prescribed");
  assert.ok(work(rx, "bent-over-barbell-row").length === 3, "A2 prescribed");
  assert.equal(work(rx, "bent-over-barbell-row")[0].restSec, 90, "rest applies after the pair (A2 rest)");
});

/* ---------------------------------------------------------------- lb vs kg user */
test("units: lb user sees lb display, kg stays canonical; math identical", () => {
  const plan = findPlan("phul");
  const kgUser = coldUser();
  const lbUser = Object.assign(coldUser(), { units: "lb" });
  const rxKg = getPrescription(plan, 0, kgUser, OPT);
  const rxLb = getPrescription(plan, 0, lbUser, OPT);
  const bk = work(rxKg, "barbell-bench-press")[0];
  const bl = work(rxLb, "barbell-bench-press")[0];
  assert.equal(bk.weightKg, bl.weightKg, "canonical kg identical regardless of display units");
  assert.equal(bk.weightDisplay, bk.weightKg, "kg user displays kg");
  assert.ok(Math.abs(bl.weightDisplay - bl.weightKg * 2.2046226218) < 2.6, "lb user displays pounds");
});
