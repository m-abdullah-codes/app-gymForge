/**
 * weight-rep-prescription.mjs
 * ---------------------------------------------------------------------------
 * The per-plan prescription + progression engine (models M1-M5). Built on top
 * of the primitives in weight-rep-engine.js — see DEV_BRIEF_weights_reps.md.
 *
 *   getPrescription(plan, dayIndex, userProfile)   -> per-session working+warmup sets
 *   applyProgression(plan, exercise, loggedSets, userProfile) -> updated userProfile
 *
 * `plan` is an ENRICHED plan object (from plans.enriched.json): it carries
 * progressionModel / progressionParams / defaultRIR / restByRole / deload and,
 * per exercise, role / loadMode / setScheme / repsPerSet / targetRIR /
 * increment / referenceLift / referencePct.
 *
 * ALL math is in kilograms (Fitbod coefficients are kg-calibrated). Display
 * conversion to lb happens only at the boundary via userProfile.units.
 * ===========================================================================
 */
import {
  estimate1RM, weightForReps, seedE1RM,
  classifyEquipment, roundToEquipment, kgToLb,
} from "./weight-rep-engine.js";

/* Absolute conservative floors when nothing can be seeded (kg). */
const CATEGORY_FLOOR_KG = { barbell: 20, dumbbellPair: 4, machine: 10, cable: 5, bodyweight: 0 };
const r2 = (x) => Math.round(x * 100) / 100;

/* ---------------------------------------------------------------------------
 * Equipment + units helpers
 * ------------------------------------------------------------------------- */
function equipmentFor(ex, lib) {
  const entry = lib && lib[ex.slug];
  return (entry && entry.equipment) || [];
}
function categoryFor(ex, lib) {
  return ex.loadCategory || classifyEquipment(equipmentFor(ex, lib));
}
/** Round to loadable kg, then express for display in the user's units. */
function displayWeight(weightKg, units) {
  if (weightKg == null) return null;
  if (units === "lb") return Math.round(kgToLb(weightKg) / 2.5) * 2.5; // nearest 2.5 lb
  return r2(weightKg);
}

/* ---------------------------------------------------------------------------
 * Strength-reference resolution (with cold start)
 * ------------------------------------------------------------------------- */

/** Working weight (~5RM) of a REFERENCE lift — from stored state, cache, e1RM,
 *  or the bodyweight standard (seeding the reference itself). Memoized. */
function refWorkingKg(refSlug, userProfile, cache) {
  const st = userProfile.exerciseState && userProfile.exerciseState[refSlug];
  if (st && st.workingKg > 0) return st.workingKg;
  if (cache.working[refSlug] != null) return cache.working[refSlug];
  const lift = userProfile.lifts && userProfile.lifts[refSlug];
  if (lift && lift.e1rmKg > 0) { const w = weightForReps(lift.e1rmKg, 5); cache.working[refSlug] = w; return w; }
  const seed = seedE1RM({ sex: userProfile.sex, ageYears: userProfile.ageYears, bodyweightKg: userProfile.bodyweightKg, liftSlug: refSlug, experience: userProfile.experience });
  if (seed.e1rmKg > 0) { const w = weightForReps(seed.e1rmKg, 5); cache.working[refSlug] = w; return w; }
  return null;
}

/** e1RM (kg) for a lift's OWN history/standard (no reference seeding here). */
function resolveE1RM(slug, ex, userProfile, lib, cache) {
  const lift = userProfile.lifts && userProfile.lifts[slug];
  if (lift && lift.e1rmKg > 0) return { e1rmKg: lift.e1rmKg, source: lift.source || "stored", confidence: "high", recommendTest: false };
  const seed = seedE1RM({ sex: userProfile.sex, ageYears: userProfile.ageYears, bodyweightKg: userProfile.bodyweightKg, liftSlug: slug, experience: userProfile.experience });
  if (seed.e1rmKg > 0) return { e1rmKg: seed.e1rmKg, source: "seed:bodyweight", confidence: seed.confidence, recommendTest: seed.recommendTest, note: seed.note };
  return { e1rmKg: null, source: "none", confidence: "low", recommendTest: true, note: seed.note };
}

/** Starting WORKING weight (kg) at a rep target for Model-B lifts. Memoized so
 *  a lift and the accessories that reference it stay mutually consistent. */
function resolveWorkingKg(slug, ex, userProfile, lib, targetReps, cache) {
  const st = userProfile.exerciseState && userProfile.exerciseState[slug];
  if (st && st.workingKg > 0) return { workingKg: st.workingKg, confidence: "high", recommendTest: false, source: "stored" };
  if (cache.workingRes[slug]) return cache.workingRes[slug];
  const cat = categoryFor(ex, lib);
  const floorFor = CATEGORY_FLOOR_KG[cat] != null ? CATEGORY_FLOOR_KG[cat] : 0;
  let res = null;

  // 1) The lift's own stored e1RM.
  const lift = userProfile.lifts && userProfile.lifts[slug];
  if (lift && lift.e1rmKg > 0) {
    const wk = Math.max(roundToEquipment(weightForReps(lift.e1rmKg, Math.max(targetReps, 1)), cat), floorFor);
    res = { workingKg: wk, confidence: "high", recommendTest: false, source: "stored-e1rm" };
  }
  // 2) Seed off a reference lift (resolves & caches the reference, even cold).
  else if (ex.referenceLift && ex.referenceLift !== slug && ex.referencePct) {
    const rw = refWorkingKg(ex.referenceLift, userProfile, cache);
    if (rw > 0) {
      const wk = Math.max(roundToEquipment(rw * ex.referencePct, cat), floorFor);
      res = { workingKg: wk, confidence: "low", recommendTest: true, source: "reference:" + ex.referenceLift,
        note: "Seeded from " + ex.referenceLift + " at " + Math.round(ex.referencePct * 100) + "% — log a set to calibrate." };
    }
  }
  // 3) Own bodyweight standard (halve for per-dumbbell loads — the standard is bilateral).
  if (!res) {
    const e = resolveE1RM(slug, ex, userProfile, lib, cache);
    if (e.e1rmKg > 0) {
      let ideal = weightForReps(e.e1rmKg, Math.max(targetReps, 1));
      if (cat === "dumbbellPair") ideal *= 0.5;
      const wk = Math.max(roundToEquipment(ideal, cat), floorFor);
      res = { workingKg: wk, confidence: e.confidence, recommendTest: e.recommendTest, source: e.source, note: e.note };
    }
  }
  // 4) Absolute floor by category (pure isolation with no reference).
  if (!res) {
    res = { workingKg: (floorFor || 20), confidence: "low", recommendTest: true, source: "floor:" + cat,
      note: "No history or reference — starting at the lightest sensible load; the first sessions will autoregulate." };
  }
  cache.workingRes[slug] = res;
  cache.working[slug] = res.workingKg;
  return res;
}

/** Training Max (kg) for M5 main lifts. */
function resolveTrainingMax(slug, ex, userProfile, lib, tmFactor, cache) {
  const lift = userProfile.lifts && userProfile.lifts[slug];
  if (lift && lift.trainingMaxKg > 0) return { tmKg: lift.trainingMaxKg, confidence: "high", recommendTest: false, source: "stored" };
  const e = resolveE1RM(slug, ex, userProfile, lib, cache);
  if (e.e1rmKg > 0) return { tmKg: e.e1rmKg * (tmFactor || 0.9), confidence: e.confidence, recommendTest: e.recommendTest, source: e.source, note: e.note };
  const cat = categoryFor(ex, lib);
  return { tmKg: (CATEGORY_FLOOR_KG[cat] || 20) * (tmFactor || 0.9), confidence: "low", recommendTest: true, source: "floor" };
}

/* ---------------------------------------------------------------------------
 * Warm-up ramp
 * ------------------------------------------------------------------------- */
function buildWarmups(topKg, cat, ramp, units, restSec) {
  const out = [];
  if (!(topKg > 30) || cat === "bodyweight") return out; // not worth ramping light loads
  const sets = (ramp && ramp.sets) || [{ pct: 0.5, reps: 5 }, { pct: 0.7, reps: 3 }, { pct: 0.85, reps: 2 }];
  for (const s of sets) {
    const w = roundToEquipment(topKg * s.pct, cat);
    if (w <= 0 || w >= topKg) continue;
    out.push({ isWarmup: true, weightKg: w, weightDisplay: displayWeight(w, units), reps: s.reps, repsText: String(s.reps), targetRIR: null, restSec: Math.min(restSec || 90, 90) });
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Deload check (policy stored; engine flags due — app decides UX)
 * ------------------------------------------------------------------------- */
function deloadStatus(plan, userProfile) {
  const policy = plan.deload || {};
  const weeksSince = userProfile.weeksSinceDeload != null ? userProfile.weeksSinceDeload : 0;
  let due = false;
  const reasons = [];
  if (policy.everyWeeks && weeksSince >= policy.everyWeeks) { due = true; reasons.push("scheduled: " + weeksSince + "w since last deload"); }
  if (policy.trigger === "onStall" || /Stall/.test(policy.trigger || "")) {
    const states = (userProfile.exerciseState && Object.values(userProfile.exerciseState)) || [];
    const stalled = states.filter((s) => (s.stallCount || 0) >= ((plan.progressionParams && plan.progressionParams.stallSessions) || 3));
    if (stalled.length) { due = true; reasons.push(stalled.length + " lift(s) stalled"); }
  }
  return { due, factor: policy.factor || 0.9, method: policy.method || "percent", builtIn: !!policy.builtIn, reasons };
}

/* ===========================================================================
 * getPrescription(plan, dayIndex, userProfile) -> session
 * ========================================================================= */
export function getPrescription(plan, dayIndex, userProfile, opts = {}) {
  const lib = opts.exerciseLibrary || plan.exerciseLibrary || {};
  const units = (userProfile && userProfile.units) || "kg";
  const warmupCfg = opts.warmupRamp || (opts.loadConfig && opts.loadConfig.warmupRamp);
  const day = (plan.days || [])[dayIndex];
  if (!day) throw new Error("getPrescription: no day at index " + dayIndex);

  const model = plan.progressionModel;
  const pp = plan.progressionParams || {};
  const deload = deloadStatus(plan, userProfile);
  const applyDeload = !!opts.applyDeload && deload.due && !deload.builtIn;
  const messages = [];
  const seen = new Set();
  const sets = [];
  const cache = { working: {}, workingRes: {} }; // per-session memo so refs stay consistent

  for (const ex of day.exercises) {
    const cat = categoryFor(ex, lib);
    const restSec = ex.restSec || 90;
    const repsMin = ex.repsMin != null ? ex.repsMin : 5;
    const nWork = Math.max(1, ex.setsMin || ex.setsMax || 3);
    const push = (s) => sets.push(Object.assign({ slug: ex.slug, name: ex.name, role: ex.role, loadMode: ex.loadMode }, s));
    const calib = (res) => {
      if (res && res.recommendTest && !seen.has(ex.slug)) { seen.add(ex.slug); messages.push({ slug: ex.slug, type: "calibration", text: (ex.name || ex.slug) + ": " + (res.note || "log a calibration set for accuracy.") }); }
    };
    const scale = (w) => (applyDeload && w != null ? roundToEquipment(w * deload.factor, cat) : w);

    /* ---- Non-loaded modes ---- */
    if (ex.loadMode === "duration") {
      push({ isWarmup: false, setIndex: 0, weightKg: null, weightDisplay: null, reps: null, repsText: String(ex.reps), targetRIR: null, restSec, note: "Duration/distance — not load-bearing." });
      continue;
    }
    if (ex.loadMode === "bodyweight") {
      const amrap = ex.special === "amrap";
      for (let i = 0; i < nWork; i++) {
        push({ isWarmup: false, setIndex: i, weightKg: 0, weightDisplay: 0, reps: amrap ? null : repsMin, repsText: amrap ? "AMRAP" : String(repsMin), targetRIR: amrap ? 0 : ex.targetRIR, restSec, note: "Bodyweight — track max reps; add a belt/vest only once reps exceed the top of range." });
      }
      continue;
    }

    /* ---- M5: percentage of Training Max (wave) ---- */
    if (ex.loadMode === "percent1RM") {
      const tmRes = resolveTrainingMax(ex.slug, ex, userProfile, lib, pp.tmFactor || 0.9, cache); calib(tmRes);
      const week = ((userProfile.exerciseState && userProfile.exerciseState[ex.slug] && userProfile.exerciseState[ex.slug].cycleWeek) || 0) % 4;
      const wave = (plan.loadScheme && plan.loadScheme.waves) ? [plan.loadScheme.waves.A, plan.loadScheme.waves.B, plan.loadScheme.waves.C, plan.loadScheme.waves.D_deload][week]
        : { pct: (pp.wave || [[0.75, 0.8, 0.85]])[week] || pp.wave[0], reps: (pp.waveReps || [5])[week] };
      const pcts = wave.pct || [0.75, 0.8, 0.85];
      const repsArr = Array.isArray(wave.reps) ? wave.reps : pcts.map(() => wave.reps);
      const isDeloadWave = week === (pp.deloadWaveIndex != null ? pp.deloadWaveIndex : 3);
      const topKg = roundToEquipment(tmRes.tmKg * pcts[pcts.length - 1], cat);
      buildWarmups(topKg, cat, warmupCfg, units, restSec).forEach(push);
      pcts.forEach((p, i) => {
        const w = roundToEquipment(tmRes.tmKg * p, cat);
        const lastSet = i === pcts.length - 1;
        const amrap = lastSet && pp.amrapLastSet && !isDeloadWave;
        push({ isWarmup: false, setIndex: i, weightKg: w, weightDisplay: displayWeight(w, units), reps: amrap ? null : repsArr[i], repsText: amrap ? (repsArr[i] + "+ (AMRAP)") : String(repsArr[i]), targetRIR: amrap ? 0 : 1, restSec, note: amrap ? "Last set: as many reps as possible (drives e1RM)." : undefined });
      });
      continue;
    }

    /* ---- Pyramid: ascending load, descending reps (40+ plans) ---- */
    if (ex.loadMode === "pyramid" && ex.repsPerSet && ex.repsPerSet.length) {
      const minReps = Math.min.apply(null, ex.repsPerSet);
      const wRes = resolveWorkingKg(ex.slug, ex, userProfile, lib, minReps, cache); calib(wRes);
      const e1 = estimate1RM(wRes.workingKg, minReps); // anchor ladder off the heaviest set
      ex.repsPerSet.forEach((reps, i) => {
        let w = roundToEquipment(weightForReps(e1, reps), cat);
        w = scale(w);
        push({ isWarmup: false, setIndex: i, weightKg: w, weightDisplay: displayWeight(w, units), reps, repsText: String(reps) + (ex.unilateral ? " /side" : ""), targetRIR: ex.targetRIR != null ? ex.targetRIR : 2, restSec, note: i === ex.repsPerSet.length - 1 ? "Heaviest set — drives progression. Never to failure (2-3 RIR)." : undefined });
      });
      continue;
    }

    /* ---- M4: rep-goal / total volume (6-day powerbuilding) ---- */
    if (ex.loadMode === "repGoal") {
      const total = ex.repsMax != null ? ex.repsMax : repsMin; // for this plan `reps` is the TOTAL
      const perSet = Math.max(1, Math.round(total / nWork));
      const wRes = resolveWorkingKg(ex.slug, ex, userProfile, lib, perSet, cache); calib(wRes);
      const firstMainIdx = day.exercises.findIndex((e) => e.role === "main");
      const isFirst = ex.role === "main" && day.exercises.indexOf(ex) === firstMainIdx;
      if (isFirst) buildWarmups(scale(wRes.workingKg), cat, warmupCfg, units, restSec).forEach(push);
      for (let i = 0; i < nWork; i++) {
        const w = scale(wRes.workingKg);
        push({ isWarmup: false, setIndex: i, weightKg: w, weightDisplay: displayWeight(w, units), reps: perSet, repsText: String(perSet), targetRIR: ex.targetRIR, restSec, note: i === 0 ? ("Rep-goal total " + total + " across " + nWork + " sets.") : undefined });
      }
      if (isFirst && plan.loadScheme && plan.loadScheme.firstExerciseEachDay) {
        const bo = plan.loadScheme.firstExerciseEachDay.backoffSet;
        const w = scale(roundToEquipment(wRes.workingKg * ((bo && bo.loadPctOfWorking) || pp.backoffPct || 0.8), cat));
        push({ isWarmup: false, setIndex: nWork, weightKg: w, weightDisplay: displayWeight(w, units), reps: null, repsText: "AMRAP", targetRIR: 0, restSec, note: "Back-off AMRAP at " + Math.round((pp.backoffPct || 0.8) * 100) + "% — record reps." });
      }
      continue;
    }

    /* ---- Ramped: warm-up ramp to a top working set (Bill Starr / M&S mains) ---- */
    if (ex.loadMode === "ramped" || ex.setScheme === "ramped") {
      const wRes = resolveWorkingKg(ex.slug, ex, userProfile, lib, repsMin, cache); calib(wRes);
      const topKg = scale(wRes.workingKg);
      buildWarmups(topKg, cat, warmupCfg, units, restSec).forEach(push);
      const topSetOnly = plan.loadScheme && plan.loadScheme.repsAre === "topSetTarget";
      const workingSets = topSetOnly ? 1 : nWork;
      for (let i = 0; i < workingSets; i++) {
        push({ isWarmup: false, setIndex: i, weightKg: topKg, weightDisplay: displayWeight(topKg, units), reps: repsMin, repsText: String(repsMin), targetRIR: ex.targetRIR != null ? ex.targetRIR : 1, restSec, note: i === 0 ? "Top working set after the ramp." : undefined });
      }
      continue;
    }

    /* ---- Default: rir / linear straight sets ---- */
    const wRes = resolveWorkingKg(ex.slug, ex, userProfile, lib, repsMin, cache); calib(wRes);
    const workKg = scale(wRes.workingKg);
    if (ex.role === "main") buildWarmups(workKg, cat, warmupCfg, units, restSec).forEach(push);
    const amrap = ex.special === "amrap";
    for (let i = 0; i < nWork; i++) {
      push({ isWarmup: false, setIndex: i, weightKg: workKg, weightDisplay: displayWeight(workKg, units),
        reps: amrap ? null : repsMin, repsText: (amrap ? "AMRAP" : String(repsMin)) + (ex.unilateral ? " /side" : ""),
        targetRIR: amrap ? 0 : ex.targetRIR, restSec });
    }
  }

  if (deload.due) messages.push({ type: "deload", text: "Deload " + (deload.builtIn ? "is built into this week's wave." : "recommended (" + deload.reasons.join("; ") + "). " + (applyDeload ? "Applied at " + Math.round(deload.factor * 100) + "%." : "Pass opts.applyDeload to apply ~" + Math.round(deload.factor * 100) + "%.")) });

  return {
    planName: plan.plan, day: day.day, dayIndex,
    units, model,
    deloadDue: deload.due, deloadApplied: applyDeload, deloadFactor: deload.factor,
    messages, sets,
  };
}

/* ===========================================================================
 * applyProgression(plan, exercise, loggedSets, userProfile) -> { userProfile, change }
 * loggedSets: [{ weightKg, reps, rir?, isWarmup? }]  (warmups ignored)
 * ========================================================================= */
export function applyProgression(plan, exercise, loggedSets, userProfile, opts = {}) {
  const lib = opts.exerciseLibrary || plan.exerciseLibrary || {};
  const up = userProfile; // mutate-and-return (caller may clone first)
  up.lifts = up.lifts || {};
  up.exerciseState = up.exerciseState || {};
  const slug = exercise.slug;
  const cat = categoryFor(exercise, lib);
  const pp = plan.progressionParams || {};
  const model = plan.progressionModel;
  const lower = /quads|glutes|hamstrings|calves/i.test(((lib[slug] && lib[slug].primaryMuscles) || []).join(" "));
  const incKg = exercise.increment && exercise.increment.kg != null ? exercise.increment.kg : lower ? (pp.incrementLowerKg || 5) : (pp.incrementUpperKg || 2.5);

  const work = (loggedSets || []).filter((s) => !s.isWarmup && s.weightKg != null);
  const change = { slug, model, action: "none", details: {} };

  const st = up.exerciseState[slug] || { workingKg: null, stallCount: 0, cycleWeek: 0 };
  st.stallCount = st.stallCount || 0;

  /* Recompute e1RM from the best (top / AMRAP) set. */
  if (work.length) {
    let best = 0;
    for (const s of work) {
      if (!(s.weightKg > 0) || !(s.reps >= 1)) continue;
      const e = estimate1RM(s.weightKg, s.reps);
      if (e > best) best = e;
    }
    if (best > 0) {
      const prev = up.lifts[slug] || {};
      // Only raise a stored e1RM (or set it if missing); never silently lower a tested max.
      const newE = prev.e1rmKg ? Math.max(prev.e1rmKg, best) : best;
      up.lifts[slug] = { e1rmKg: r2(newE), trainingMaxKg: r2(newE * (pp.tmFactor || 0.9)), source: prev.source === "tested" ? "tested" : "estimated", updatedAt: opts.date || new Date().toISOString().slice(0, 10) };
      change.details.e1rmKg = up.lifts[slug].e1rmKg;
    }
  }

  const repsMin = exercise.repsMin != null ? exercise.repsMin : 5;
  const repsMax = exercise.repsMax != null ? exercise.repsMax : repsMin;
  const allHit = (target) => work.length > 0 && work.every((s) => (s.reps || 0) >= target);
  const curWorking = st.workingKg != null ? st.workingKg : (work[0] && work[0].weightKg) || null;

  switch (model) {
    case "M1": { // linear
      const weekly = pp.progressBy === "week";
      if (allHit(repsMin)) {
        const bump = weekly ? (curWorking || 0) * (pp.weeklyIncrementPct || 0.025) : incKg;
        st.workingKg = roundToEquipment((curWorking || 0) + bump, cat);
        st.stallCount = 0; change.action = "increment"; change.details.toKg = st.workingKg;
      } else {
        st.stallCount += 1; change.action = "stall"; change.details.stallCount = st.stallCount;
        if (st.stallCount >= (pp.stallSessions || 2)) {
          st.workingKg = roundToEquipment((curWorking || 0) * (pp.deloadFactor || 0.9), cat);
          st.stallCount = 0; change.action = "reset-10%"; change.details.toKg = st.workingKg;
        } else { st.workingKg = curWorking; }
      }
      break;
    }
    case "M2": { // double progression
      if (allHit(repsMax)) {
        st.workingKg = roundToEquipment((curWorking || 0) + incKg, cat);
        st.stallCount = 0; change.action = "increment+resetReps"; change.details.toKg = st.workingKg;
      } else if (allHit(repsMin)) {
        st.workingKg = curWorking; change.action = "hold-addReps";
        const prevTop = st.lastSession && st.lastSession.topReps;
        const top = Math.max.apply(null, work.map((s) => s.reps || 0));
        if (prevTop != null && top <= prevTop) { st.stallCount += 1; change.details.stallCount = st.stallCount; }
        else st.stallCount = 0;
      } else {
        st.workingKg = curWorking; st.stallCount += 1; change.action = "miss"; change.details.stallCount = st.stallCount;
      }
      if (st.stallCount >= (pp.stallSessions || 3)) { st.workingKg = roundToEquipment((curWorking || 0) * (pp.deloadFactor || 0.9), cat); st.stallCount = 0; change.action = "deload-10%"; change.details.toKg = st.workingKg; }
      break;
    }
    case "M3": { // reps -> sets -> weight (SHUL)
      const reps = st.curReps != null ? st.curReps : repsMin;
      const setsNow = st.curSets != null ? st.curSets : (exercise.setsMin || 3);
      const maxSets = (exercise.setsMax || setsNow) + (pp.maxBonusSets || 1);
      if (allHit(reps)) {
        if (reps < repsMax) { st.curReps = reps + 1; change.action = "addRep"; }
        else if (setsNow < maxSets) { st.curSets = setsNow + 1; st.curReps = repsMin; change.action = "addSet"; }
        else { st.workingKg = roundToEquipment((curWorking || 0) + incKg, cat); st.curReps = repsMin; st.curSets = (exercise.setsMin || 3); change.action = "addWeight+reset"; change.details.toKg = st.workingKg; }
        st.stallCount = 0;
      } else { st.workingKg = curWorking; st.stallCount += 1; change.action = "miss"; if (st.curReps == null) st.curReps = reps; if (st.curSets == null) st.curSets = setsNow; }
      break;
    }
    case "M4": { // rep-goal total volume (6-day)
      const totalGoal = exercise.repsMax != null ? exercise.repsMax : repsMin;
      const achieved = work.reduce((a, s) => a + (s.reps || 0), 0);
      const margin = achieved - totalGoal;
      change.details.achieved = achieved; change.details.goal = totalGoal; change.details.margin = margin;
      if (margin >= (pp.repGoalMarginBig || 4)) { st.workingKg = roundToEquipment((curWorking || 0) + (lower ? pp.bigJumpLowerKg || 5 : pp.bigJumpUpperKg || 5), cat); st.stallCount = 0; change.action = "bigJump"; }
      else if (margin >= 0) { st.workingKg = roundToEquipment((curWorking || 0) + (lower ? pp.smallJumpLowerKg || 2.5 : pp.smallJumpUpperKg || 2.5), cat); st.stallCount = 0; change.action = "smallJump"; }
      else { st.workingKg = curWorking; st.stallCount += 1; change.action = "miss"; if (st.stallCount >= 3) { st.workingKg = roundToEquipment((curWorking || 0) * (pp.deloadFactor || 0.9), cat); st.stallCount = 0; change.action = "deload-10%"; } }
      change.details.toKg = st.workingKg;
      break;
    }
    case "M5": { // wave / training max (5/3/1)
      const lift = up.lifts[slug] || {};
      const week = (st.cycleWeek || 0) % 4;
      const last = work[work.length - 1];
      const wr = (pp.waveReps || [5, 3, 1, 5])[week];
      const amrapTarget = Array.isArray(wr) ? wr[wr.length - 1] : wr;
      st.cycleWeek = (week + 1) % 4; // advance the wave each logged session
      if (week === 2) { // end of the 5/3/1 work weeks -> bump or reset TM at cycle close
        const missed = last && last.reps != null && amrapTarget != null && last.reps < amrapTarget;
        const tmPrev = lift.trainingMaxKg || (lift.e1rmKg ? lift.e1rmKg * (pp.tmFactor || 0.9) : 0);
        if (missed) { const tm = r2(tmPrev * (pp.resetTmFactor || 0.9)); up.lifts[slug] = Object.assign({}, lift, { trainingMaxKg: tm, e1rmKg: r2(tm / (pp.tmFactor || 0.9)), source: "estimated" }); change.action = "TM-reset-10%"; change.details.tmKg = tm; }
        else { const add = lower ? (pp.addLowerKg || 5) : (pp.addUpperKg || 2.5); const tm = r2(tmPrev + add); up.lifts[slug] = Object.assign({}, lift, { trainingMaxKg: tm, e1rmKg: r2(tm / (pp.tmFactor || 0.9)), source: "estimated" }); change.action = "TM-bump"; change.details.tmKg = tm; }
      } else { change.action = "advanceWave"; }
      change.details.nextWeek = st.cycleWeek;
      break;
    }
    default: {
      if (allHit(repsMax)) { st.workingKg = roundToEquipment((curWorking || 0) + incKg, cat); change.action = "increment"; }
      else st.workingKg = curWorking;
    }
  }

  // Record session memory.
  const topReps = work.length ? Math.max.apply(null, work.map((s) => s.reps || 0)) : null;
  st.lastSession = { reps: work.map((s) => s.reps), rir: work.length ? work[work.length - 1].rir : null, topReps, date: opts.date || new Date().toISOString().slice(0, 10) };
  if (st.workingKg == null && curWorking != null) st.workingKg = curWorking;
  up.exerciseState[slug] = st;

  return { userProfile: up, change };
}

export default { getPrescription, applyProgression };
