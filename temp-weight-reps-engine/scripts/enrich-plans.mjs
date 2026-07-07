/**
 * enrich-plans.mjs  —  Enrichment pass (one-time, offline)
 * ---------------------------------------------------------------------------
 * Walks every plan in excercises.json and attaches the per-exercise + per-plan
 * load/progression fields described in DEV_BRIEF_weights_reps.md and modelled on
 * phul-extended.json. Emits a parallel `plans.enriched.json` (source untouched)
 * carrying a global `loadConfig`, a `userProfileTemplate`, and the enriched plans.
 *
 * Run:  node scripts/enrich-plans.mjs
 * ===========================================================================
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyEquipment, parseRange, lbToKg } from "../weight-rep-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "excercises.json");
const OUT = path.join(ROOT, "plans.enriched.json");

/* ===========================================================================
 * 1) Global load config (shared by the whole app) — mirrors phul-extended.json.
 * ========================================================================= */
const loadConfig = {
  units: "kg",
  e1rmFormula: "fitbod_weight_dependent",
  fitbod: "1rm = w * (1 + pow(r-1, 0.85) / k);  k = max(0.5, -2.55 + 4.58*ln(w));  w in kg",
  fitbodParams: { alpha: 0.85, a: -2.55, b: 4.58, kFloor: 0.5, units: "kg" },
  fitbodSource: "arXiv:2603.17495 — 303,494 near-failure sets; 17-22% more consistent than the classics",
  epley_fallback: "1rm = w * (1 + reps/30)",
  brzycki_fallback: "1rm = w * 36 / (37 - reps)",
  trustRepsMax: 12,
  trainingMaxFactor: 0.9,
  defaultTargetRIR: 2,
  repToPercent: { 1: 1.0, 2: 0.97, 3: 0.94, 4: 0.92, 5: 0.89, 6: 0.86, 7: 0.83, 8: 0.81, 9: 0.78, 10: 0.75, 11: 0.73, 12: 0.71, 13: 0.69, 14: 0.67, 15: 0.65 },
  rounding: { barbellKg: 2.5, barbellMicroKg: 1.25, dumbbellPairKg: 2, machineKg: 5, cableKg: 5 },
  seedRatiosByBodyweight: {
    "back-squat": { beginner: { male: 0.75, female: 0.5 }, intermediate: { male: 1.25, female: 0.85 } },
    "barbell-bench-press": { beginner: { male: 0.5, female: 0.3 }, intermediate: { male: 0.9, female: 0.55 } },
    deadlift: { beginner: { male: 1.0, female: 0.65 }, intermediate: { male: 1.5, female: 1.1 } },
    "barbell-shoulder-press": { beginner: { male: 0.35, female: 0.2 }, intermediate: { male: 0.55, female: 0.4 } },
  },
  warmupRamp: { mainOnly: true, sets: [{ pct: 0.5, reps: 5 }, { pct: 0.7, reps: 3 }, { pct: 0.85, reps: 2 }], note: "Generated for main lifts; never logged for progression." },
  seedNote: "Ratios give a conservative working weight for ~5 reps; the first 1-2 logged sessions autoregulate it.",
};

/* A per-user runtime template the engine reads/writes (supplied at call time;
 * embedded here only as a reference shape — cold-start example shown). */
const userProfileTemplate = {
  units: "kg",
  bodyweightKg: 80,
  sex: "male",
  ageYears: 30,
  experience: "beginner",
  equipment: ["barbell", "dumbbell", "machine", "cable", "bodyweight"],
  lifts: {},          // slug -> { e1rmKg, trainingMaxKg, source, updatedAt }
  exerciseState: {},  // slug -> { workingKg, lastSession, stallCount, cycleWeek }
  _note: "Cold-start profile: empty lifts/exerciseState. getPrescription() seeds via seedE1RM + referenceLift; applyProgression() fills these in after each session.",
};

/* ===========================================================================
 * 2) Per-plan model table. Keyed by a substring of the plan name so newly
 *    appended plans that reuse a known name still match; unknown plans fall
 *    back to GENERIC (M2 hypertrophy defaults).
 * ========================================================================= */
const M1_strength = () => ({
  progressionModel: "M1",
  progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 2, progressBy: "session" },
  deload: { everyWeeks: null, trigger: "onStall", method: "reset", factor: 0.9 },
  restByRole: { mainSec: 180, accessorySec: 120, isolationSec: 90 },
  defaultRIR: { strength: 1, hypertrophy: 2 },
});
const M2 = (over = {}) => ({
  progressionModel: "M2",
  progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 3, progressBy: "session", topOfRangeAllSets: true },
  deload: { everyWeeks: 6, trigger: "scheduledOrAfter3Stalls", method: "percent", factor: 0.6 },
  restByRole: { mainSec: 120, accessorySec: 90, isolationSec: 60 },
  defaultRIR: { strength: 1, hypertrophy: 2 },
  ...over,
});

const PLAN_TABLE = [
  ["phul", () => M2({})],
  ["full body workout", () => ({
    progressionModel: "M1",
    progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 2, progressBy: "session", rampMains: true },
    deload: { everyWeeks: null, trigger: "onStall", method: "reset", factor: 0.9 },
    restByRole: { mainSec: 120, accessorySec: 90, isolationSec: 60 },
    defaultRIR: { strength: 1, hypertrophy: 2 },
    rampMains: true,
  })],
  ["icf 5x5", () => ({ ...M1_strength(), restByRole: { mainSec: 240, accessorySec: 120, isolationSec: 90 } })],
  ["bill starr", () => ({
    progressionModel: "M1",
    progressionParams: { weeklyIncrementPct: 0.025, deloadFactor: 0.9, stallSessions: 2, progressBy: "week", rampMains: true, weeklyUndulating: true },
    deload: { everyWeeks: null, trigger: "onStall", method: "resetWeeks", factor: 0.9 },
    restByRole: { mainSec: 240, accessorySec: 150, isolationSec: 90 },
    defaultRIR: { strength: 1, hypertrophy: 2 },
    rampMains: true,
  })],
  ["3 day ppl", () => M2({ restByRole: { mainSec: 120, accessorySec: 90, isolationSec: 60 }, deload: { everyWeeks: null, trigger: "onStall", method: "reset", factor: 0.9 } })],
  ["shul", () => ({
    progressionModel: "M3",
    progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 2.5, deloadFactor: 0.9, stallSessions: 2, progressBy: "week", ladder: ["reps", "sets", "weight"], maxBonusSets: 1 },
    deload: { everyWeeks: 6, trigger: "scheduledOrAfter3Stalls", method: "percent", factor: 0.6 },
    restByRole: { mainSec: 210, accessorySec: 105, isolationSec: 60 },
    defaultRIR: { strength: 1, hypertrophy: 1 },
  })],
  ["5 day push/pull/legs", () => M2({ restByRole: { mainSec: 90, accessorySec: 75, isolationSec: 45 } })],
  ["6 day ppl powerbuilding", () => ({
    progressionModel: "M4",
    progressionParams: { repGoalMarginSmall: 3, repGoalMarginBig: 4, smallJumpUpperKg: 2.5, smallJumpLowerKg: 2.5, bigJumpUpperKg: 5, bigJumpLowerKg: 5, backoffPct: 0.8, amrapLastSet: true, repsAreTotal: true, progressBy: "session" },
    deload: { everyWeeks: 5, trigger: "scheduledOrAfter3Stalls", method: "percent", factor: 0.6, rampVolumeWeeks: 3 },
    restByRole: { mainSec: 120, accessorySec: 60, isolationSec: 45 },
    defaultRIR: { strength: 1, hypertrophy: 2 },
  })],
  ["wendler", () => ({
    progressionModel: "M5",
    progressionParams: {
      wave: [[0.75, 0.8, 0.85], [0.8, 0.85, 0.9], [0.75, 0.85, 0.95], [0.6, 0.65, 0.7]],
      waveReps: [5, 3, [5, 3, 1], 5], tmFactor: 0.9,
      addUpperKg: lbToKg(5), addLowerKg: lbToKg(10), amrapLastSet: true, resetTmFactor: 0.9, deloadWaveIndex: 3, progressBy: "cycle",
    },
    deload: { everyWeeks: 4, trigger: "builtInWave", method: "percent", factor: 0.6, builtIn: true },
    restByRole: { mainSec: 240, accessorySec: 120, isolationSec: 90 },
    defaultRIR: { strength: 1, hypertrophy: 2 },
  })],
  ["8 week fat loss", () => M2({ restByRole: { mainSec: 75, accessorySec: 45, isolationSec: 30 }, deload: { everyWeeks: null, trigger: "onStall", method: "reset", factor: 0.9 }, defaultRIR: { strength: 2, hypertrophy: 2 } })],
  ["fat destroyer", () => ({ ...M1_strength(), restByRole: { mainSec: 90, accessorySec: 60, isolationSec: 45 }, defaultRIR: { strength: 2, hypertrophy: 2 } })],
  ["fat loss inferno", () => M2({ restByRole: { mainSec: 90, accessorySec: 75, isolationSec: 60 }, deload: { everyWeeks: 5, trigger: "scheduledOrAfter3Stalls", method: "percent", factor: 0.6 }, defaultRIR: { strength: 2, hypertrophy: 2 } })],
  ["whole body conditioning", () => ({
    progressionModel: "M1",
    progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 2, progressBy: "session", repsFirst: true },
    deload: { everyWeeks: 9, trigger: "scheduled", method: "percent", factor: 0.6 },
    restByRole: { mainSec: 90, accessorySec: 60, isolationSec: 45 },
    defaultRIR: { strength: 2, hypertrophy: 2 },
  })],
  ["8 week muscle building 40", () => M2({
    progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 3, progressBy: "session", pyramidHeaviestDrives: true },
    restByRole: { mainSec: 150, accessorySec: 90, isolationSec: 75 },
    defaultRIR: { strength: 2, hypertrophy: 3 },
    phased: true,
  })],
  ["12 week ppl for women", () => M2({ restByRole: { mainSec: 150, accessorySec: 75, isolationSec: 45 } })],
  ["10 week lean & strong women 40", () => M2({
    progressionParams: { incrementUpperKg: 2.5, incrementLowerKg: 5, deloadFactor: 0.9, stallSessions: 3, progressBy: "session", pyramidHeaviestDrives: true },
    restByRole: { mainSec: 150, accessorySec: 90, isolationSec: 75 },
    defaultRIR: { strength: 2, hypertrophy: 3 },
    phased: true,
  })],
];

function planConfigFor(name) {
  const n = String(name).toLowerCase();
  for (const [key, fn] of PLAN_TABLE) if (n.includes(key)) return fn();
  return M2({}); // Generic fallback for any future plan.
}

/* ===========================================================================
 * 3) Per-exercise derivation helpers.
 * ========================================================================= */
const LOWER_MUSCLES = new Set(["quads", "glutes", "hamstrings", "calves", "adductors", "abductors"]);
const lc = (s) => String(s || "").toLowerCase();

function isLowerBody(entry) {
  const prim = (entry.primaryMuscles || []).map(lc);
  return prim.some((m) => LOWER_MUSCLES.has(m));
}

const ISO_RX = /\b(curl|fly|flye|lateral raise|side raise|front raise|rear delt|reverse fly|extension|pushdown|push down|kickback|kick back|shrug|calf|crunch|raise|pec deck|pullover|skullcrusher|skull crusher)\b/;
const COMPOUND_GUARD = /\b(press|pull|row|dip|squat|lunge|thrust|deadlift|chin|clean|snatch)\b/;
const MAIN_RX = /\b(bench|incline bench|squat|deadlift|romanian|row|overhead|shoulder press|military|clean|snatch|hip thrust)\b/;
const UNILATERAL_NAME_RX = /\b(lunge|split|step[- ]?up|single|one[- ]?arm|one[- ]?leg|bulgarian|each)\b/;

function deriveRole(ex, entry, cat) {
  const name = lc(ex.name);
  const prim = entry.primaryMuscles || [];
  const sec = entry.secondaryMuscles || [];
  // 0) Unambiguous single-joint movements whose name contains a compound token
  //    (calf PRESS, shrug) — force isolation before the guard can veto them.
  if (/\bcalf\b|\bshrug\b/.test(name)) return "isolation";
  // 1) Isolation: single-joint movement name, or 1-primary/0-secondary on a
  //    non-barbell implement.
  if ((ISO_RX.test(name) && !COMPOUND_GUARD.test(name)) || (prim.length === 1 && sec.length === 0 && cat !== "barbell" && !COMPOUND_GUARD.test(name))) {
    return "isolation";
  }
  // 2) Main: a canonical bilateral barbell compound (exclude unilateral/iso).
  if (cat === "barbell" && MAIN_RX.test(name) && !UNILATERAL_NAME_RX.test(name) && !ISO_RX.test(name)) {
    return "main";
  }
  // 3) Everything else multi-joint -> accessory.
  return "accessory";
}

function deriveIncrementKg(cat, role, lower, unilateral, name) {
  let inc;
  if (cat === "barbell") inc = role === "isolation" ? 1.25 : lower ? 5 : 2.5;
  else if (cat === "dumbbellPair") inc = role === "isolation" ? (/raise|curl/.test(name) ? 1 : 2) : 2;
  else if (cat === "cable") inc = role === "isolation" ? 2.5 : 5;
  else if (cat === "machine") inc = 5;
  else inc = 2.5;
  if (unilateral && inc > 2.5) inc = 2.5;
  return inc;
}

function deriveReference(ex, entry, role, cat) {
  const name = lc(ex.name);
  const db = cat === "dumbbellPair";
  if (role === "main") {
    if (/incline/.test(name) && /(bench|press)/.test(name)) return { referenceLift: "barbell-bench-press", referencePct: 0.8, referencePctBasis: "barbell" };
    if (/front squat/.test(name)) return { referenceLift: "back-squat", referencePct: 0.7, referencePctBasis: "barbell" };
    if (/romanian|rdl/.test(name)) return { referenceLift: "deadlift", referencePct: 0.85, referencePctBasis: "barbell" };
    return { referenceLift: ex.slug, referencePct: null, referencePctBasis: null };
  }
  if (role === "isolation") return { referenceLift: null, referencePct: null, referencePctBasis: null };

  const prim = (entry.primaryMuscles || []).map(lc);
  if (/(bench|chest|dip)/.test(name) || (/press/.test(name) && prim.includes("chest"))) {
    return { referenceLift: "barbell-bench-press", referencePct: db ? 0.45 : 0.8, referencePctBasis: db ? "perDumbbell" : "barbell" };
  }
  if (/(row|pulldown|pull down|pull-?up|pull up|chin|lat )/.test(name)) {
    const pulldown = /pulldown|pull down/.test(name);
    return { referenceLift: "bent-over-barbell-row", referencePct: db ? 0.35 : pulldown ? 0.9 : 0.85, referencePctBasis: db ? "perDumbbell" : "machineStack" };
  }
  if (/(squat|leg press|lunge|split|step|hack)/.test(name)) {
    const pct = /leg press|hack/.test(name) ? 1.5 : /front squat/.test(name) ? 0.7 : /lunge|split|step/.test(name) ? 0.4 : 0.9;
    return { referenceLift: "back-squat", referencePct: pct, referencePctBasis: "machineStack" };
  }
  if (/(deadlift|romanian|rdl|good morning|hip thrust|hyperextension|glute)/.test(name)) {
    return { referenceLift: "deadlift", referencePct: /hip thrust|glute/.test(name) ? 0.7 : 0.6, referencePctBasis: "barbell" };
  }
  if (/(shoulder press|overhead|military|arnold)/.test(name)) {
    return { referenceLift: "barbell-shoulder-press", referencePct: db ? 0.45 : 0.85, referencePctBasis: db ? "perDumbbell" : "barbell" };
  }
  return { referenceLift: null, referencePct: null, referencePctBasis: null };
}

/* ===========================================================================
 * 4) Walk the dataset.
 * ========================================================================= */
const src = JSON.parse(fs.readFileSync(SRC, "utf8"));
const lib = src.exerciseLibrary || {};
const stats = { plans: 0, exercises: 0, byRole: {}, byLoadMode: {}, bySetScheme: {}, unresolved: [] };

const enrichedPlans = src.plans.map((plan) => {
  stats.plans++;
  const cfg = planConfigFor(plan.plan);
  const hasLoadScheme = !!plan.loadScheme;

  const days = (plan.days || []).map((day) => {
    const exercises = (day.exercises || []).map((ex) => {
      stats.exercises++;
      const entry = lib[ex.slug];
      if (!entry) stats.unresolved.push(plan.plan + " :: " + ex.slug);
      const equipment = (entry && entry.equipment) || [];
      const cat = classifyEquipment(equipment);
      const name = lc(ex.name);

      const setsP = parseRange(ex.sets);
      const repsP = parseRange(ex.reps);
      const repsRaw = String(ex.reps == null ? "" : ex.reps);
      const special = repsP.special; // 'amrap' | 'perSide' | 'duration' | null
      const unilateral = special === "perSide" || (UNILATERAL_NAME_RX.test(name) && /each/.test(repsRaw.toLowerCase()));

      // Comma-ladder pyramids only (slash waves on loadScheme plans are wave/ramp driven).
      const commaLadder = repsRaw.indexOf(",") >= 0 && repsP.repsPerSet && repsP.repsPerSet.length > 1 && !hasLoadScheme;
      const rampName = /\(ramp/i.test(ex.name);
      const role = deriveRole(ex, entry || {}, cat);
      const rampMains = cfg.rampMains || (cfg.progressionParams && cfg.progressionParams.rampMains);
      const ramped = rampName || (rampMains && role === "main");
      const setScheme = commaLadder ? "pyramid" : ramped ? "ramped" : "straight";

      const isDuration = special === "duration" || ex.slug === "cardio" || /\bcardio\b/.test(name);
      let loadMode;
      if (isDuration) loadMode = "duration";
      else if (cat === "bodyweight") loadMode = "bodyweight";
      else if (cfg.progressionModel === "M5" && role === "main") loadMode = "percent1RM";
      else if (setScheme === "pyramid") loadMode = "pyramid";
      else if (cfg.progressionModel === "M4") loadMode = "repGoal";
      else if (setScheme === "ramped") loadMode = "ramped";
      else if (cfg.progressionModel === "M1") loadMode = "linear";
      else loadMode = "rir";

      let targetRIR;
      if (loadMode === "percent1RM" || isDuration) targetRIR = null;
      else if (setScheme === "pyramid") targetRIR = cfg.defaultRIR.hypertrophy;
      else if (role === "main" && (repsP.min == null ? 99 : repsP.min) <= 6) targetRIR = cfg.defaultRIR.strength;
      else targetRIR = cfg.defaultRIR.hypertrophy;

      const lower = isLowerBody(entry || {});
      const ref = deriveReference(ex, entry || {}, role, cat);
      const restSec = cfg.restByRole[role === "main" ? "mainSec" : role === "accessory" ? "accessorySec" : "isolationSec"];
      const increment = { kg: deriveIncrementKg(cat, role, lower, unilateral, name) };

      stats.byRole[role] = (stats.byRole[role] || 0) + 1;
      stats.byLoadMode[loadMode] = (stats.byLoadMode[loadMode] || 0) + 1;
      stats.bySetScheme[setScheme] = (stats.bySetScheme[setScheme] || 0) + 1;

      return {
        name: ex.name,
        slug: ex.slug,
        sets: ex.sets,
        reps: ex.reps,
        setsMin: setsP.min,
        setsMax: setsP.max,
        repsMin: repsP.min,
        repsMax: repsP.max,
        repsPerSet: commaLadder ? repsP.repsPerSet : null,
        loadCategory: cat,
        role,
        loadMode,
        setScheme,
        targetRIR,
        restSec,
        increment,
        referenceLift: ref.referenceLift,
        referencePct: ref.referencePct,
        referencePctBasis: ref.referencePctBasis,
        unilateral: !!unilateral,
        bodyweight: cat === "bodyweight",
        special,
        progression: cfg.progressionModel,
        alternates: ex.alternates || [],
      };
    });
    return { day: day.day, exercises };
  });

  const out = {
    plan: plan.plan,
    level: plan.level,
    daysPerWeek: plan.daysPerWeek,
    split: plan.split,
    goals: plan.goals,
    planSource: plan.planSource,
    progressionModel: cfg.progressionModel,
    progressionParams: cfg.progressionParams,
    deload: cfg.deload,
    restByRole: cfg.restByRole,
    defaultRIR: cfg.defaultRIR,
  };
  if (cfg.phased) out.phased = true;
  if (hasLoadScheme) out.loadScheme = plan.loadScheme;
  out.days = days;
  return out;
});

const output = {
  _README: "Auto-generated by scripts/enrich-plans.mjs from excercises.json. Do not hand-edit; re-run the script. loadConfig is the shared global; userProfileTemplate is the per-user runtime shape. See DEV_BRIEF_weights_reps.md.",
  generatedAt: new Date().toISOString(),
  loadConfig,
  userProfileTemplate,
  exerciseDataSource: src.exerciseDataSource,
  plans: enrichedPlans,
  exerciseLibrary: lib,
};

fs.writeFileSync(OUT, JSON.stringify(output, null, 2));

console.log("Wrote " + path.relative(ROOT, OUT));
console.log("Plans: " + stats.plans + "  Exercises: " + stats.exercises);
console.log("Roles:", stats.byRole);
console.log("LoadModes:", stats.byLoadMode);
console.log("SetSchemes:", stats.bySetScheme);
console.log("Unresolved slugs:", stats.unresolved.length, stats.unresolved.slice(0, 8));

