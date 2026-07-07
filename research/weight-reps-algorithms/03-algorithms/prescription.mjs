/**
 * prescription.mjs — v2 getPrescription(plan, dayIndex, userProfile, opts)
 * ---------------------------------------------------------------------------
 * Supersedes the prescription half of temp-weight-reps-engine/
 * weight-rep-prescription.mjs. Consumes ENRICHED plans (plans.enriched.v2.json).
 *
 * v2 fixes (audited against the 16 live M&S pages, see 01-source-audit/):
 *   F1  Working weights are keyed by (slug × rep band) — the same movement at
 *       5 reps and 20 reps is two different loads (Full Body squats, A/B days).
 *   F2  M3 (SHUL) reads curReps/curSets back into the prescription; added
 *       sets cap at the page's setsMax.
 *   F3  Bill Starr day structures: Mon ramp→top 5, Wed capped squat + repeat,
 *       Fri +2.5 % triple + 1×8 back-off, 10 %/set ramp jumps.
 *   F4  Full-Body-style "(Ramped)" lifts: the LISTED sets include the ramp
 *       (60 %, 80 % × target reps); no generic warm-up stacked on top.
 *   F5  rampAcrossSets plans (3-Day PPL, 12-Wk PPL W): 2 sub-max lead-in sets
 *       (85 / 92.5 %), remaining sets at the working weight.
 *   F6  M2 prescribes a moving rep target (last achieved + 1 within range),
 *       not a frozen repsMin. Bodyweight work gets the same rep targeting.
 *   F7  loadOffsetPct (ICF Workout-B row @ 90 %).
 *   F8  Pyramids: 'ascend' (default) or 'flat' mode (10-Wk W40+ fitness goal);
 *       phase-based target RIR via plan.phases + userProfile.programWeek.
 *   F9  All emitted loads are rounded loadable IN THE USER'S UNITS.
 *
 * Pure function: never mutates plan/userProfile. All math in kg.
 * ===========================================================================
 */
import {
  estimate1RM, weightForReps, seedE1RM, classifyEquipment, classifyImplement, roundLoadable,
  parseRange, bandKey, migrateExerciseState, readWorking,
  CATEGORY_FLOOR_KG,
} from "./engine-core.mjs";

const r2 = (x) => Math.round(x * 100) / 100;

/* ------------------------------ helpers --------------------------------- */
function equipmentFor(ex, lib) {
  const entry = lib && lib[ex.slug];
  return (entry && entry.equipment) || [];
}
function categoryFor(ex, lib) {
  if (IMPLEMENT_OVERRIDE[ex.slug] === "bodyweight") return "bodyweight";
  const fromEquip = classifyEquipment(equipmentFor(ex, lib));
  // Stale enricher data tagged pull-up/chin-up as barbell before the "Pull Up Bar"
  // regex fix — trust equipment unless the plan explicitly says "Weighted …".
  if (fromEquip === "bodyweight" && !/\bweighted\b/i.test(ex.name || "")) return "bodyweight";
  return ex.loadCategory || fromEquip;
}
/**
 * Slug-keyed override for movements the raw `equipment` tag (or, for a
 * couple of these, an outright empty tag with a stale `loadCategory:
 * "barbell"` default from the enricher) gets wrong. Found by scanning every
 * exercise actually used across the 16 plans against classifyImplement, not
 * just the one case that was reported — see CHANGELOG v2.1.1. Hand-curated
 * like LIFT_PATTERN/referencePct elsewhere in this engine; extend this table
 * if more turn up. Don't hand-edit plans.enriched.v2.json (generated) or
 * excercises.json (frozen ref) — this is the sanctioned patch point.
 */
const IMPLEMENT_OVERRIDE = {
  skullcrusher: "ezBar",           // ["Barbell"] tag, but an EZ-bar exercise in virtually every gym
  "chest-dip": "bodyweight",       // ["Dip (Parallel) Bar"] — a dip-bar bodyweight movement, not a bar
  "tricep-push-up": "bodyweight",  // equipment [] (empty) → enricher defaulted to "barbell"; it's a push-up
  "reverse-grip-pull-down": "machine", // ["Lat Pulldown"] — its sibling pulldown exercises are all machine/cable
};

/**
 * Finer implement type for loading instructions (getLoadingInstructions),
 * e.g. "standardBarbell" vs "ezBar" vs "trapBar". Defers to the SAME
 * category categoryFor() already resolved (including any pre-baked
 * `ex.loadCategory` override) for every non-barbell bucket, so the UI can
 * never disagree with the engine about what a set's number means — only
 * when that resolves to the coarse "barbell" bucket do we run the finer
 * equipment-string classifier to pick which barbell subtype it is.
 */
function implementFor(ex, lib) {
  if (IMPLEMENT_OVERRIDE[ex.slug]) return IMPLEMENT_OVERRIDE[ex.slug];
  const cat = categoryFor(ex, lib);
  if (cat !== "barbell") return cat; // dumbbellPair | machine | cable | bodyweight — already unambiguous
  return classifyImplement(equipmentFor(ex, lib));
}
/** Round for the user + package {weightKg, weightDisplay, unit}. */
function loadable(weightKg, cat, units, micro) {
  const { kg, display, unit } = roundLoadable(weightKg, cat, units, micro);
  return { weightKg: kg, weightDisplay: display, unit };
}

/* -------------------- strength-reference resolution ---------------------- */
/** Working weight (~5RM) of a REFERENCE lift, memoized per session. */
function refWorkingKg(refSlug, userProfile, cache) {
  const st = userProfile.exerciseState && userProfile.exerciseState[refSlug];
  const stored = st ? readWorking(migrateExerciseState({ ...st, working: { ...(st.working || {}) } }), "b5") : null;
  if (stored > 0) return stored;
  if (cache.refWorking[refSlug] != null) return cache.refWorking[refSlug];
  const lift = userProfile.lifts && userProfile.lifts[refSlug];
  if (lift && lift.e1rmKg > 0) {
    const w = weightForReps(lift.e1rmKg, 5);
    cache.refWorking[refSlug] = w;
    return w;
  }
  const seed = seedE1RM({ sex: userProfile.sex, ageYears: userProfile.ageYears,
    bodyweightKg: userProfile.bodyweightKg, liftSlug: refSlug, experience: userProfile.experience });
  if (seed.e1rmKg > 0) {
    const w = weightForReps(seed.e1rmKg, 5);
    cache.refWorking[refSlug] = w;
    return w;
  }
  return null;
}

/** e1RM for a lift's own history/standard (no reference seeding). */
function resolveE1RM(slug, userProfile) {
  const lift = userProfile.lifts && userProfile.lifts[slug];
  if (lift && lift.e1rmKg > 0) {
    return { e1rmKg: lift.e1rmKg, source: lift.source || "stored", confidence: "high", recommendTest: false };
  }
  const seed = seedE1RM({ sex: userProfile.sex, ageYears: userProfile.ageYears,
    bodyweightKg: userProfile.bodyweightKg, liftSlug: slug, experience: userProfile.experience });
  if (seed.e1rmKg > 0) {
    return { e1rmKg: seed.e1rmKg, source: "seed:bodyweight", confidence: "low", recommendTest: true, note: seed.note };
  }
  return { e1rmKg: null, source: "none", confidence: "low", recommendTest: true, note: seed.note };
}

/**
 * Starting WORKING weight (kg) for an exercise at an anchor rep target.
 * Priority: stored band weight → own e1RM → reference lift → bodyweight
 * standard → category floor. Memoized per (slug × band) so an exercise and
 * its dependents stay consistent within the session.  [F1]
 */
function resolveWorking(slug, ex, userProfile, lib, anchorReps, cache) {
  const band = bandKey(anchorReps);
  const key = slug + "|" + band;
  const stRaw = userProfile.exerciseState && userProfile.exerciseState[slug];
  if (stRaw) {
    const st = migrateExerciseState({ ...stRaw, working: { ...(stRaw.working || {}) }, workingKg: stRaw.workingKg });
    const stored = readWorking(st, band);
    if (stored > 0) return { workingKg: stored, confidence: "high", recommendTest: false, source: "stored" };
  }
  if (cache.workingRes[key]) return cache.workingRes[key];

  const cat = categoryFor(ex, lib);
  const floor = CATEGORY_FLOOR_KG[cat] != null ? CATEGORY_FLOOR_KG[cat] : 0;
  const reps = Math.max(anchorReps || 5, 1);
  let res = null;

  const lift = userProfile.lifts && userProfile.lifts[slug];
  if (lift && lift.e1rmKg > 0) {
    const wk = Math.max(weightForReps(lift.e1rmKg, reps), floor);
    res = { workingKg: wk, confidence: "high", recommendTest: false, source: "stored-e1rm" };
  } else if (ex.referenceLift && ex.referenceLift !== slug && ex.referencePct) {
    const rw = refWorkingKg(ex.referenceLift, userProfile, cache);
    if (rw > 0) {
      // referencePct is calibrated against the reference's ~5RM working weight;
      // re-derive for the actual rep target via the implied e1RM.
      const atFive = rw * ex.referencePct;
      const wk = Math.max(reps === 5 ? atFive : weightForReps(estimate1RM(atFive, 5), reps), floor);
      res = { workingKg: wk, confidence: "low", recommendTest: true,
        source: "reference:" + ex.referenceLift,
        note: "Seeded from " + ex.referenceLift + " at " + Math.round(ex.referencePct * 100) + "% — log a set to calibrate." };
    }
  }
  if (!res) {
    const e = resolveE1RM(slug, userProfile);
    if (e.e1rmKg > 0) {
      let ideal = weightForReps(e.e1rmKg, reps);
      if (cat === "dumbbellPair") ideal *= 0.5; // standards are bilateral; loads are per hand
      res = { workingKg: Math.max(ideal, floor), confidence: e.confidence,
        recommendTest: e.recommendTest, source: e.source, note: e.note };
    }
  }
  if (!res) {
    res = { workingKg: floor || 20, confidence: "low", recommendTest: true, source: "floor:" + cat,
      note: "No history or reference — starting at the lightest sensible load; the first sessions will autoregulate." };
  }
  cache.workingRes[key] = res;
  return res;
}

/** Training Max for M5 main lifts. */
function resolveTrainingMax(slug, ex, userProfile, lib, tmFactor) {
  const lift = userProfile.lifts && userProfile.lifts[slug];
  if (lift && lift.trainingMaxKg > 0) return { tmKg: lift.trainingMaxKg, confidence: "high", recommendTest: false, source: "stored" };
  const e = resolveE1RM(slug, userProfile);
  if (e.e1rmKg > 0) return { tmKg: e.e1rmKg * (tmFactor || 0.9), confidence: e.confidence, recommendTest: e.recommendTest, source: e.source, note: e.note };
  const cat = categoryFor(ex, lib);
  return { tmKg: (CATEGORY_FLOOR_KG[cat] || 20) * (tmFactor || 0.9), confidence: "low", recommendTest: true, source: "floor" };
}

/* --------------------------- warm-up ramp -------------------------------- */
function buildWarmups(topKg, cat, ramp, units, restSec) {
  const out = [];
  if (!(topKg > 30) || cat === "bodyweight") return out;
  const sets = (ramp && ramp.sets) || [{ pct: 0.5, reps: 5 }, { pct: 0.7, reps: 3 }, { pct: 0.85, reps: 2 }];
  for (const s of sets) {
    const L = loadable(topKg * s.pct, cat, units);
    if (L.weightKg <= 0 || L.weightKg >= topKg) continue;
    out.push({ isWarmup: true, ...L, reps: s.reps, repsText: String(s.reps),
      targetReps: s.reps, targetRIR: null, restSec: Math.min(restSec || 90, 90) });
  }
  return out;
}

/* ------------------------------ deload ----------------------------------- */
function deloadStatus(plan, userProfile) {
  const policy = plan.deload || {};
  const weeksSince = userProfile.weeksSinceDeload != null ? userProfile.weeksSinceDeload : 0;
  let due = false;
  const reasons = [];
  if (policy.everyWeeks && weeksSince >= policy.everyWeeks) { due = true; reasons.push("scheduled: " + weeksSince + "w since last deload"); }
  if (policy.trigger === "onStall" || /Stall/.test(policy.trigger || "")) {
    const states = (userProfile.exerciseState && Object.values(userProfile.exerciseState)) || [];
    const stallAt = (plan.progressionParams && plan.progressionParams.stallSessions) || 3;
    const stalled = states.filter((s) => (s.stallCount || 0) >= stallAt);
    if (stalled.length) { due = true; reasons.push(stalled.length + " lift(s) stalled"); }
  }
  return { due, factor: policy.factor || 0.9, method: policy.method || "percent",
    builtIn: !!policy.builtIn, restWeek: policy.method === "restWeek", reasons };
}

/* -------------------------- phase target RIR ------------------------------ */
/** 40+ plans: {phases:[{untilWeek,targetRIR,label}]}, programWeek is 1-based. [F8] */
function phaseRIR(plan, userProfile) {
  if (!plan.phases || !plan.phases.length) return null;
  const wk = userProfile.programWeek || 1;
  for (const p of plan.phases) if (wk <= p.untilWeek) return p;
  return plan.phases[plan.phases.length - 1];
}

/* ===========================================================================
 * getPrescription
 * ========================================================================= */
export function getPrescription(plan, dayIndex, userProfile, opts = {}) {
  const lib = opts.exerciseLibrary || plan.exerciseLibrary || {};
  const units = (userProfile && userProfile.units) === "lb" ? "lb" : "kg";
  const warmupCfg = opts.warmupRamp || (opts.loadConfig && opts.loadConfig.warmupRamp);
  const day = (plan.days || [])[dayIndex];
  if (!day) throw new Error("getPrescription: no day at index " + dayIndex);

  const model = plan.progressionModel;
  const pp = plan.progressionParams || {};
  const deload = deloadStatus(plan, userProfile);
  const applyDeload = !!opts.applyDeload && deload.due && !deload.builtIn && !deload.restWeek;
  const phase = phaseRIR(plan, userProfile);
  const isTopSetPlan = plan.loadScheme && plan.loadScheme.repsAre === "topSetTarget"; // Bill Starr
  const dayName = String(day.day || "").toLowerCase();
  const messages = [];
  const flagged = new Set();
  const sets = [];
  const cache = { refWorking: {}, workingRes: {} };

  for (const ex of day.exercises) {
    const cat = categoryFor(ex, lib);
    const implement = implementFor(ex, lib);
    const restSec = ex.restSec || 90;
    const repsMin = ex.repsMin != null ? ex.repsMin : 5;
    const repsMax = ex.repsMax != null ? ex.repsMax : repsMin;
    const anchorReps = ex.repsPerSet && ex.repsPerSet.length ? Math.min(...ex.repsPerSet) : repsMin;
    const band = bandKey(anchorReps);
    const nWork = Math.max(1, ex.setsMin || ex.setsMax || 3);
    const offset = ex.loadOffsetPct || 1; // [F7]
    const stRaw = (userProfile.exerciseState && userProfile.exerciseState[ex.slug]) || {};
    const nextReps = stRaw.nextReps && stRaw.nextReps[band];
    // Phase (40+ plans) REPLACES the exercise default: foundation trains further
    // from failure, the late phase closer to it.
    const exTargetRIR = phase ? phase.targetRIR : ex.targetRIR;

    const push = (s) => sets.push(Object.assign(
      { slug: ex.slug, name: ex.name, role: ex.role, loadMode: ex.loadMode, band, implement }, s));
    const calib = (res) => {
      if (res && res.recommendTest && !flagged.has(ex.slug)) {
        flagged.add(ex.slug);
        messages.push({ slug: ex.slug, type: "calibration",
          text: (ex.name || ex.slug) + ": " + (res.note || "log a calibration set (or enter a known rep max) for accuracy.") });
      }
    };
    const scale = (w) => (applyDeload && w != null ? w * deload.factor : w);
    const L = (w, micro) => loadable(cat === "bodyweight" ? 0 : w, cat, units, micro);

    /* ---- non-loaded modes -------------------------------------------- */
    if (ex.loadMode === "duration") {
      push({ isWarmup: false, setIndex: 0, weightKg: null, weightDisplay: null, unit: units,
        reps: null, repsText: String(ex.reps), targetReps: null, targetRIR: null, restSec,
        note: "Duration/distance — not load-bearing." });
      continue;
    }
    const bodyweightReps = ex.loadMode === "bodyweight"
      || (cat === "bodyweight" && (ex.loadMode === "rir" || ex.loadMode === "linear"));
    if (bodyweightReps) {
      const amrap = ex.special === "amrap";
      const target = amrap ? null : Math.min(Math.max(nextReps || repsMin, repsMin), repsMax); // [F6]
      for (let i = 0; i < nWork; i++) {
        push({ isWarmup: false, setIndex: i, weightKg: 0, weightDisplay: 0, unit: units,
          reps: target, repsText: amrap ? "AMRAP" : String(target) + (ex.unilateral ? " /side" : ""),
          targetReps: target, targetRIR: amrap ? 0 : exTargetRIR, restSec,
          note: i === 0 ? "Bodyweight — beat your last rep count; add a vest/belt only past the top of range." : undefined });
      }
      continue;
    }

    /* ---- M5: % of Training Max wave (5/3/1) --------------------------- */
    if (ex.loadMode === "percent1RM") {
      const tmRes = resolveTrainingMax(ex.slug, ex, userProfile, lib, pp.tmFactor || 0.9);
      calib(tmRes);
      const week = ((stRaw.cycleWeek || 0)) % 4;
      const wave = plan.loadScheme && plan.loadScheme.waves
        ? [plan.loadScheme.waves.A, plan.loadScheme.waves.B, plan.loadScheme.waves.C, plan.loadScheme.waves.D_deload][week]
        : { pct: (pp.wave || [[0.75, 0.8, 0.85]])[week] || pp.wave[0], reps: (pp.waveReps || [5, 3, [5, 3, 1], 5])[week] };
      const pcts = wave.pct || [0.75, 0.8, 0.85];
      const repsArr = Array.isArray(wave.reps) ? wave.reps : pcts.map(() => wave.reps);
      const isDeloadWave = week === (pp.deloadWaveIndex != null ? pp.deloadWaveIndex : 3);
      const top = L(tmRes.tmKg * pcts[pcts.length - 1]);
      buildWarmups(top.weightKg, cat, warmupCfg, units, restSec).forEach(push);
      pcts.forEach((p, i) => {
        const lastSet = i === pcts.length - 1;
        const amrap = lastSet && pp.amrapLastSet && !isDeloadWave;
        const w = L(tmRes.tmKg * p);
        push({ isWarmup: false, setIndex: i, ...w,
          reps: amrap ? null : repsArr[i],
          repsText: amrap ? repsArr[i] + "+ (AMRAP)" : String(repsArr[i]),
          targetReps: repsArr[i], targetRIR: amrap ? 0 : 1, restSec, isTopSet: lastSet,
          note: amrap ? "Last set: as many quality reps as possible (drives your e1RM)." : undefined });
      });
      continue;
    }

    /* ---- Bill Starr weekly-undulating top-set structure [F3] -----------
     * Working weight = Monday's top set of 5. Structures per the page:
     *   Mon (5 listed):  ramp 60/70/80/90 % ×5  → 1 top set @ 100 %.
     *   Wed squat (4):   Monday's first 3 ramp sets (60/70/80 %) + set 4
     *                    repeats set 3 (top = 80 %, not a PR).
     *   Wed others (4):  ramp 70/80/90 % → own top @ 100 %.
     *   Fri (6 listed, reps "5/3/8"): Monday's 4 ramp sets + 1×3 PR triple
     *                    @ +2.5 % + 1×8 back-off @ the 3rd ramp set (80 %).
     * The FRIDAY triple is the progression driver (see progression.mjs). */
    if (isTopSetPlan && (ex.loadMode === "ramped" || ex.setScheme === "ramped")) {
      const wRes = resolveWorking(ex.slug, ex, userProfile, lib, 5, cache);
      calib(wRes);
      const workKg = scale(wRes.workingKg * offset);
      const step = (plan.loadScheme.rampJumpPct && plan.loadScheme.rampJumpPct[0]) || 0.10;
      const isWed = /wednesday/.test(dayName) || dayIndex === 1;
      const isFri = /friday/.test(dayName) || dayIndex === 2;
      const rampPcts = (n) => Array.from({ length: n }, (_, i) => 1 - step * (n - i));
      const emitRamp = (pcts) => pcts.forEach((p, i) => {
        const w = L(workKg * p);
        push({ isWarmup: true, isRamp: true, setIndex: i, ...w, reps: 5, repsText: "5",
          targetReps: 5, targetRIR: null, restSec: Math.min(restSec, 120) });
      });

      if (isFri) {
        const rampN = Math.max(1, nWork - 2);          // listed 6 → 4 ramp sets: 60/70/80/90 %
        emitRamp(rampPcts(rampN));
        const triplePct = 1 + ((plan.loadScheme.weekly && plan.loadScheme.weekly.fridayTriple &&
          plan.loadScheme.weekly.fridayTriple.pctOverMondayTopSet) || 0.025);
        const triple = L(workKg * triplePct);
        push({ isWarmup: false, setIndex: rampN, ...triple, reps: 3, repsText: "3 (PR)",
          targetReps: 3, targetRIR: 0, restSec, isTopSet: true, isPR: true,
          note: "PR triple at +2.5% over Monday's top set — succeed and it becomes next Monday's top set of 5." });
        const back = L(workKg * (1 - 2 * step));       // 3rd ramp set's weight (80 %)
        push({ isWarmup: false, isBackoff: true, setIndex: rampN + 1, ...back, reps: 8, repsText: "8",
          targetReps: 8, targetRIR: 1, restSec, note: "Back-off set of 8 with the 3rd ramp set's weight." });
      } else if (isWed && /squat/.test(ex.slug)) {
        const mondayRampN = 4;                          // Monday has 5 listed sets → 4 ramp sets
        const monPcts = rampPcts(mondayRampN);          // 60/70/80/90 %
        const firstThree = monPcts.slice(0, 3);         // 60/70/80 %
        emitRamp(firstThree);
        const topW = L(workKg * firstThree[2]);         // set 4 repeats set 3 (80 %)
        push({ isWarmup: false, setIndex: 3, ...topW, reps: 5, repsText: "5",
          targetReps: 5, targetRIR: 2, restSec, isTopSet: true,
          note: "Light squat day — set 4 repeats the 3rd ramp set. Not a PR attempt." });
      } else {
        const rampN = Math.max(1, nWork - 1);           // Mon 5→4 ramps; Wed others 4→3 ramps
        emitRamp(rampPcts(rampN));
        const topW = L(workKg);
        push({ isWarmup: false, setIndex: rampN, ...topW, reps: 5, repsText: "5",
          targetReps: 5, targetRIR: 1, restSec, isTopSet: true,
          note: "Top working set of 5." });
      }
      continue;
    }

    /* ---- Pyramid ladders (40+ plans) [F8] ------------------------------ */
    if (ex.loadMode === "pyramid" && ex.repsPerSet && ex.repsPerSet.length) {
      const minReps = Math.min(...ex.repsPerSet);
      const maxReps = Math.max(...ex.repsPerSet);
      const wRes = resolveWorking(ex.slug, ex, userProfile, lib, minReps, cache);
      calib(wRes);
      const mode = opts.pyramidMode || userProfile.pyramidMode || "ascend";
      const rir = exTargetRIR != null ? exTargetRIR : 2;
      // Floor: when a movement has no history/reference (e.g. isolation flys),
      // resolveWorking returns the category floor. Feeding that tiny load through
      // estimate1RM→weightForReps lands in the non-monotonic k-floor regime of the
      // Fitbod curve, whose inversion yields a spurious sub-kg root that rounds to
      // 0. Clamp every emitted set to the lightest sensible load (F1 floor).
      const floorKg = CATEGORY_FLOOR_KG[cat] != null ? CATEGORY_FLOOR_KG[cat] : 0;
      const e1 = estimate1RM(wRes.workingKg, minReps, rir); // anchor = heaviest set
      ex.repsPerSet.forEach((reps, i) => {
        const idealRaw = mode === "flat" ? weightForReps(e1, maxReps + rir) : weightForReps(e1, reps + rir);
        const ideal = Math.max(idealRaw, floorKg);
        const w = L(scale(ideal * offset));
        const heaviest = mode !== "flat" && reps === minReps && i === ex.repsPerSet.lastIndexOf(minReps);
        push({ isWarmup: false, setIndex: i, ...w, reps, repsText: String(reps) + (ex.unilateral ? " /side" : ""),
          targetReps: reps, targetRIR: rir, restSec, isTopSet: heaviest,
          note: heaviest ? "Heaviest set — drives progression. Never to failure (leave " + rir + " in reserve)." : undefined });
      });
      continue;
    }

    /* ---- M4: rep-goal / total volume (6-Day Powerbuilding) ------------- */
    if (ex.loadMode === "repGoal") {
      const total = ex.repsMax != null ? ex.repsMax : repsMin; // `reps` = TOTAL goal
      const perSet = Math.max(1, Math.round(total / nWork));
      const wRes = resolveWorking(ex.slug, ex, userProfile, lib, perSet, cache);
      calib(wRes);
      const workKg = scale(wRes.workingKg * offset);
      const firstMainIdx = day.exercises.findIndex((e) => e.role === "main");
      const isFirst = ex.role === "main" && day.exercises.indexOf(ex) === firstMainIdx;
      if (isFirst) buildWarmups(workKg, cat, warmupCfg, units, restSec).forEach(push);
      const w = L(workKg);
      for (let i = 0; i < nWork; i++) {
        push({ isWarmup: false, setIndex: i, ...w, reps: perSet,
          repsText: String(perSet) + (ex.unilateral ? " /side" : ""), targetReps: perSet,
          targetRIR: exTargetRIR, restSec,
          note: i === 0 ? "Rep-goal: " + total + " total reps across " + nWork + " sets" + (ex.unilateral ? " (per side)" : "") + "." : undefined });
      }
      if (isFirst && plan.loadScheme && plan.loadScheme.firstExerciseEachDay) {
        const bo = plan.loadScheme.firstExerciseEachDay.backoffSet;
        const pct = (bo && bo.loadPctOfWorking) || pp.backoffPct || 0.8;
        const bw = L(scale(wRes.workingKg * pct));
        push({ isWarmup: false, isBackoff: true, setIndex: nWork, ...bw, reps: null, repsText: "AMQRAP",
          targetReps: null, targetRIR: 0, restSec,
          note: "Back-off set at " + Math.round(pct * 100) + "% — as many QUALITY reps as possible; record them." });
      }
      continue;
    }

    /* ---- Full-Body-style ramped mains (listed sets include ramp) [F4] -- */
    if (ex.loadMode === "ramped" || ex.setScheme === "ramped") {
      const wRes = resolveWorking(ex.slug, ex, userProfile, lib, repsMin, cache);
      calib(wRes);
      const workKg = scale(wRes.workingKg * offset);
      const rs = plan.rampScheme || { includedRampSets: 2, pcts: [0.6, 0.8] };
      const rampN = Math.min(rs.includedRampSets != null ? rs.includedRampSets : 2, Math.max(0, nWork - 1));
      for (let i = 0; i < rampN; i++) {
        const w = L(workKg * (rs.pcts[i] != null ? rs.pcts[i] : 0.6 + 0.2 * i));
        push({ isWarmup: true, isRamp: true, setIndex: i, ...w, reps: repsMin, repsText: String(repsMin),
          targetReps: repsMin, targetRIR: null, restSec: Math.min(restSec, 120) });
      }
      const w = L(workKg);
      for (let i = rampN; i < nWork; i++) {
        push({ isWarmup: false, setIndex: i, ...w, reps: repsMin, repsText: String(repsMin),
          targetReps: repsMin, targetRIR: ex.targetRIR != null ? ex.targetRIR : 1, restSec,
          isTopSet: i === rampN, note: i === rampN ? "Working sets — same weight; add " +
            (units === "lb" ? "5-10 lb" : "2.5-5 kg") + " once these feel manageable." : undefined });
      }
      continue;
    }

    /* ---- Default: rir / linear / M3 straight sets (+ rampAcrossSets [F5]) */
    // M3 (SHUL): the reps→sets→weight ladder state feeds back into what we
    // prescribe; added sets never exceed the page's setsMax. [F2]
    const m3 = model === "M3";
    const m3Sets = m3 && stRaw.curSets != null
      ? Math.min(stRaw.curSets, ex.setsMax || stRaw.curSets) : null;
    const m3Reps = m3 && stRaw.curReps != null
      ? Math.min(Math.max(stRaw.curReps, repsMin), repsMax) : null;
    const nSets = m3Sets != null ? Math.max(1, m3Sets) : nWork;

    const wRes = resolveWorking(ex.slug, ex, userProfile, lib, repsMin, cache);
    calib(wRes);
    const workKg = scale(wRes.workingKg * offset);
    if (ex.role === "main" && !plan.rampAcrossSets) {
      buildWarmups(workKg, cat, warmupCfg, units, restSec).forEach(push);
    }
    const amrap = ex.special === "amrap";
    const target = amrap ? null
      : m3Reps != null ? m3Reps
      : Math.min(Math.max(nextReps || repsMin, repsMin), repsMax); // [F6]
    const leadIns = plan.rampAcrossSets && !amrap && nSets >= 2 ? Math.min(2, nSets - 1) : 0;
    const leadPcts = [0.85, 0.925];
    for (let i = 0; i < nSets; i++) {
      const isLead = i < leadIns;
      const w = L(isLead ? workKg * leadPcts[i] : workKg);
      push({ isWarmup: false, isLeadIn: isLead || undefined, setIndex: i, ...w,
        reps: target, repsText: (amrap ? "AMRAP" : String(target)) + (ex.unilateral ? " /side" : ""),
        targetReps: target, targetRIR: amrap ? 0 : exTargetRIR, restSec,
        isTopSet: !isLead && (i === leadIns),
        note: isLead && i === 0 ? "Lead-in sets build to the day's working weight (last set is the hard one)." : undefined });
    }
  }

  if (deload.due) {
    messages.push({ type: "deload",
      text: deload.builtIn ? "Deload is built into this week's wave."
        : deload.restWeek ? "This plan schedules a FULL REST WEEK about now (" + deload.reasons.join("; ") + "). Suggest a week off, then resume."
        : "Deload recommended (" + deload.reasons.join("; ") + "). " +
          (applyDeload ? "Applied at " + Math.round(deload.factor * 100) + "% of working weights."
            : "Pass opts.applyDeload to generate the lighter session (~" + Math.round(deload.factor * 100) + "%).") });
  }
  if (phase) {
    messages.push({ type: "phase", text: "Program phase: " + (phase.label || "phase") +
      " (week " + (userProfile.programWeek || 1) + ") — target RIR " + phase.targetRIR + "." });
  }

  return {
    planName: plan.plan, day: day.day, dayIndex, units, model,
    deloadDue: deload.due, deloadApplied: applyDeload, deloadFactor: deload.factor,
    deloadMethod: deload.method,
    messages, sets,
  };
}

export default { getPrescription };
