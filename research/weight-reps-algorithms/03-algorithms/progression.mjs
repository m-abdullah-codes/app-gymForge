/**
 * progression.mjs — v2 applyProgression(plan, exercise, loggedSets, userProfile, opts)
 * ---------------------------------------------------------------------------
 * Supersedes the progression half of temp-weight-reps-engine/
 * weight-rep-prescription.mjs. Reads the reps (+ optional RIR) the user
 * actually logged and updates their profile state.
 *
 * v2 fixes (see 01-source-audit/plan-page-audit.md):
 *   P1  e1RM updates credit reported RIR (a set of 8 @ RIR 2 ≈ a 10RM) —
 *       v1 under-estimated e1RM from every non-failure set.
 *   P2  Working weights write to (slug × rep band) state; legacy v1
 *       `workingKg` fields are migrated on first touch.
 *   P3  Bill Starr (loadScheme.repsAre === 'topSetTarget'): the FRIDAY PR
 *       triple drives progression; +2.5 %/wk fires at most once per ISO week;
 *       stall = missed PR; majority-stall reset = back ~3 weeks (×1.025⁻³).
 *       v1 bumped every session → +7.5 %/week.
 *   P4  Pyramid ladders progress: all per-set targets hit → +increment on the
 *       heaviest-set anchor; 3 misses → −10 %. v1 pyramids never progressed.
 *   P5  M2 keeps a moving rep target (nextReps) so the app can prescribe
 *       last-achieved + 1; `fixedTarget` variant (Whole Body Conditioning):
 *       build reps to the listed target FIRST, then add weight.
 *   P6  M3 (SHUL) added sets cap at the page's setsMax (no bonus set).
 *   P7  Entries with loadOffsetPct (ICF B-day row) never mutate the shared
 *       working weight — the full-weight day drives it.
 *   P8  Bodyweight tracks best reps and sets next session's target.
 *   P9  rampAcrossSets / mixed-weight sessions evaluate success on the
 *       TOP-WEIGHT sets only (lead-in sets always hit their reps).
 *
 * Mutates and returns userProfile (callers may clone first). All math in kg.
 * ===========================================================================
 */
import {
  estimate1RM, classifyEquipment, roundToEquipment, bandKey,
  migrateExerciseState, readWorking, writeWorking, isoWeekKey,
  TRUST_REPS_MAX, effectiveReps,
} from "./engine-core.mjs";

const r2 = (x) => Math.round(x * 100) / 100;

const LOAD_CATEGORY_OVERRIDE = {
  "chest-dip": "bodyweight",
  "tricep-push-up": "bodyweight",
  "reverse-grip-pull-down": "machine",
};

function categoryFor(ex, lib) {
  if (LOAD_CATEGORY_OVERRIDE[ex.slug]) return LOAD_CATEGORY_OVERRIDE[ex.slug];
  const entry = lib && lib[ex.slug];
  const fromEquip = classifyEquipment((entry && entry.equipment) || []);
  if (fromEquip === "bodyweight" && !/\bweighted\b/i.test(ex.name || "")) return "bodyweight";
  return ex.loadCategory || fromEquip;
}

export function applyProgression(plan, exercise, loggedSets, userProfile, opts = {}) {
  const lib = opts.exerciseLibrary || plan.exerciseLibrary || {};
  const up = userProfile;
  up.lifts = up.lifts || {};
  up.exerciseState = up.exerciseState || {};
  const slug = exercise.slug;
  const cat = categoryFor(exercise, lib);
  const pp = plan.progressionParams || {};
  const model = plan.progressionModel;
  const date = opts.date || new Date().toISOString().slice(0, 10);
  const weekKey = isoWeekKey(date);
  const isTopSetPlan = plan.loadScheme && plan.loadScheme.repsAre === "topSetTarget";
  const offsetEntry = exercise.loadOffsetPct != null && exercise.loadOffsetPct !== 1; // [P7]

  const entry = lib[slug];
  const lower = /quads|glutes|hamstrings|calves/i.test(((entry && entry.primaryMuscles) || []).join(" "));
  const incKg = exercise.increment && exercise.increment.kg != null
    ? exercise.increment.kg
    : lower ? (pp.incrementLowerKg || 5) : (pp.incrementUpperKg || 2.5);

  const repsMin = exercise.repsMin != null ? exercise.repsMin : 5;
  const repsMax = exercise.repsMax != null ? exercise.repsMax : repsMin;
  const anchorReps = exercise.repsPerSet && exercise.repsPerSet.length
    ? Math.min(...exercise.repsPerSet) : repsMin;
  const band = bandKey(anchorReps);

  const work = (loggedSets || []).filter((s) => !s.isWarmup && s.weightKg != null);
  const change = { slug, model, band, action: "none", details: {} };

  // Duration/distance entries carry no load — nothing to progress.
  if (exercise.loadMode === "duration") {
    change.action = "duration-noop";
    return { userProfile: up, change };
  }

  const st = migrateExerciseState(up.exerciseState[slug] || {});
  up.exerciseState[slug] = st;

  /* ---- e1RM update from the best set (RIR-credited) [P1] --------------- */
  if (work.length) {
    let best = 0;
    for (const s of work) {
      if (!(s.weightKg > 0) || !(s.reps >= 1)) continue;
      if (effectiveReps(s.reps, s.rir) > TRUST_REPS_MAX) continue; // too high-rep to inform 1RM
      const e = estimate1RM(s.weightKg, s.reps, s.rir);
      if (e > best) best = e;
    }
    if (best > 0) {
      const prev = up.lifts[slug] || {};
      // Never silently lower a stored max; flag when reality looks far below it.
      const newE = prev.e1rmKg ? Math.max(prev.e1rmKg, best) : best;
      if (prev.e1rmKg && best < prev.e1rmKg * 0.85 && (prev.source === "user" || prev.source === "tested")) {
        change.details.recalibrationSuggested = true;
      }
      up.lifts[slug] = {
        e1rmKg: r2(newE),
        trainingMaxKg: r2(newE * (pp.tmFactor || 0.9)),
        source: prev.source === "tested" || prev.source === "user" ? prev.source : "estimated",
        updatedAt: date,
      };
      change.details.e1rmKg = up.lifts[slug].e1rmKg;
    }
  }

  /* ---- which sets count toward success? [P9] ---------------------------- */
  const maxW = work.length ? Math.max(...work.map((s) => s.weightKg || 0)) : 0;
  const mixedLoads = work.some((s) => (s.weightKg || 0) < maxW - 0.01);
  const evalSets = (plan.rampAcrossSets || isTopSetPlan) && mixedLoads
    ? work.filter((s) => !s.isBackoff && (s.weightKg || 0) >= maxW - 0.01)
    : work.filter((s) => !s.isBackoff);
  const allHit = (target) => evalSets.length > 0 && evalSets.every((s) => (s.reps || 0) >= target);
  const setTarget = (s, fallback) => (s.targetReps != null ? s.targetReps : fallback);
  const topReps = work.length ? Math.max(...work.map((s) => s.reps || 0)) : null;

  const curWorking = readWorking(st, band) != null
    ? readWorking(st, band)
    : (evalSets[0] && evalSets[0].weightKg) || null;
  const bump = (kg, action) => {
    if (!offsetEntry) writeWorking(st, band, roundToEquipment(kg, cat));
    change.action = offsetEntry ? action + " (offset-day: shared weight unchanged)" : action;
    change.details.toKg = offsetEntry ? curWorking : readWorking(st, band);
  };
  const hold = () => { if (!offsetEntry && curWorking != null && readWorking(st, band) == null) writeWorking(st, band, curWorking); };

  switch (true) {
    /* ---- Bill Starr weekly top-set progression [P3] --------------------- */
    case isTopSetPlan && (exercise.loadMode === "ramped" || exercise.setScheme === "ramped"): {
      // The PR triple is identified by the echoed isPR flag (prescription sets
      // it; feedbackToLoggedSet copies it). Fallback: a set above the stored
      // working weight. Non-PR sessions just record state.
      const stored = readWorking(st, band);
      const prSet = work.find((s) => s.isPR && !s.isBackoff)
        || (stored != null ? work.find((s) => !s.isBackoff && s.weightKg > stored * 1.01) : null);
      const prBase = stored != null ? stored
        : prSet ? prSet.weightKg / (1 + (pp.weeklyIncrementPct || 0.025)) : curWorking;
      if (prSet) { // Friday session: the +2.5 % triple decides next week
        const target = setTarget(prSet, 3);
        if ((prSet.reps || 0) >= target) {
          if (st.lastBumpWeek !== weekKey) {
            writeWorking(st, band, roundToEquipment(prSet.weightKg, cat));
            st.lastBumpWeek = weekKey;
            st.stallCount = 0;
            change.action = "weekly+2.5%";
            change.details.toKg = readWorking(st, band);
          } else { change.action = "hold (already progressed this week)"; hold(); }
        } else {
          st.stallCount += 1; hold();
          change.action = "PR-missed"; change.details.stallCount = st.stallCount;
          if (st.stallCount >= (pp.stallSessions || 2)) {
            const back = Math.pow(1 + (pp.weeklyIncrementPct || 0.025), -(pp.resetWeeks || 3));
            writeWorking(st, band, roundToEquipment((prBase || 0) * back, cat));
            st.stallCount = 0;
            change.action = "reset-" + (pp.resetWeeks || 3) + "weeks";
            change.details.toKg = readWorking(st, band);
          }
        }
      } else { change.action = "logged (progression decided on the PR day)"; hold(); }
      break;
    }

    /* ---- Pyramid ladders [P4] ------------------------------------------- */
    case exercise.loadMode === "pyramid" && !!(exercise.repsPerSet && exercise.repsPerSet.length): {
      const ladder = exercise.repsPerSet;
      const ok = work.length >= ladder.length
        ? work.every((s, i) => (s.reps || 0) >= setTarget(s, ladder[Math.min(i, ladder.length - 1)]))
        : (() => { // fallback: heaviest set met the ladder's lowest rep target
            const heaviest = work.find((s) => (s.weightKg || 0) >= maxW - 0.01);
            return heaviest ? (heaviest.reps || 0) >= Math.min(...ladder) : false;
          })();
      if (ok) {
        bump((curWorking || 0) + incKg, "pyramid+increment");
        st.stallCount = 0;
      } else {
        st.stallCount += 1; hold();
        change.action = "pyramid-miss"; change.details.stallCount = st.stallCount;
        if (st.stallCount >= (pp.stallSessions || 3)) {
          bump((curWorking || 0) * (pp.deloadFactor || 0.9), "pyramid-deload-10%");
          st.stallCount = 0;
        }
      }
      break;
    }

    /* ---- Bodyweight [P8] -------------------------------------------------*/
    case exercise.loadMode === "bodyweight" || (cat === "bodyweight" && exercise.loadMode !== "repGoal"): {
      const bwTop = evalSets.length ? Math.max(...evalSets.map((s) => s.reps || 0)) : null;
      if (bwTop != null) {
        st.nextReps[band] = Math.min(Math.max(bwTop + 1, repsMin), Math.max(repsMax, bwTop + 1));
        change.action = "bw-repTarget"; change.details.nextReps = st.nextReps[band];
        if (repsMax > repsMin && allHit(repsMax)) {
          change.details.suggestLoad = true; // vest/belt suggestion — app decides
        }
      }
      break;
    }

    case model === "M1": { // linear (ICF, Full Body, Fat-loss linear, …)
      const weekly = pp.progressBy === "week";
      const target = evalSets[0] ? setTarget(evalSets[0], repsMin) : repsMin;
      if (allHit(target)) {
        if (weekly && st.lastBumpWeek === weekKey) { change.action = "hold (weekly cadence)"; hold(); break; }
        const inc = weekly ? (curWorking || 0) * (pp.weeklyIncrementPct || 0.025) : incKg;
        bump((curWorking || 0) + inc, "increment");
        if (weekly) st.lastBumpWeek = weekKey;
        st.stallCount = 0;
      } else {
        st.stallCount += 1; hold();
        change.action = "stall"; change.details.stallCount = st.stallCount;
        if (st.stallCount >= (pp.stallSessions || 2)) {
          bump((curWorking || 0) * (pp.deloadFactor || 0.9), "reset-10%");
          st.stallCount = 0;
        }
      }
      break;
    }

    case model === "M2": { // double progression [P5]
      const fixed = !!pp.fixedTarget; // Whole Body Conditioning: reps first, then weight
      if (allHit(repsMax)) {
        bump((curWorking || 0) + incKg, fixed ? "targetHit+increment" : "increment+resetReps");
        st.nextReps[band] = repsMin;
        st.stallCount = 0;
      } else if (!fixed && allHit(Math.min(Math.max(st.nextReps[band] || repsMin, repsMin), repsMax))) {
        hold();
        st.nextReps[band] = Math.min((topReps || repsMin) + 1, repsMax);
        change.action = "hold-addReps"; change.details.nextReps = st.nextReps[band];
        const prevTop = st.lastSession && st.lastSession.topReps;
        if (prevTop != null && topReps != null && topReps <= prevTop) {
          st.stallCount += 1; change.details.stallCount = st.stallCount;
        } else st.stallCount = 0;
      } else {
        hold();
        if (fixed) { // building reps toward the listed target is normal, not a stall
          st.nextReps[band] = Math.min((topReps || 1) + 1, repsMax);
          change.action = "buildingReps"; change.details.nextReps = st.nextReps[band];
          const prevTop = st.lastSession && st.lastSession.topReps;
          if (prevTop != null && topReps != null && topReps < prevTop) st.stallCount += 1;
        } else {
          st.stallCount += 1;
          change.action = "miss"; change.details.stallCount = st.stallCount;
        }
      }
      if (st.stallCount >= (pp.stallSessions || 3)) {
        bump((curWorking || 0) * (pp.deloadFactor || 0.9), "deload-10%");
        st.stallCount = 0;
      }
      break;
    }

    case model === "M3": { // reps -> sets -> weight (SHUL) [P6]
      const reps = st.curReps != null ? st.curReps : repsMin;
      const setsNow = st.curSets != null ? st.curSets : (exercise.setsMin || 3);
      const maxSets = exercise.setsMax || setsNow; // cap at the page's listed max
      if (allHit(reps)) {
        if (reps < repsMax) { st.curReps = reps + 1; change.action = "addRep"; change.details.nextReps = st.curReps; }
        else if (setsNow < maxSets) { st.curSets = setsNow + 1; st.curReps = repsMin; change.action = "addSet"; change.details.nextSets = st.curSets; }
        else {
          bump((curWorking || 0) + incKg, "addWeight+reset");
          st.curReps = repsMin;
          st.curSets = exercise.setsMin || 3;
        }
        st.stallCount = 0;
        hold();
      } else {
        hold(); st.stallCount += 1;
        change.action = "miss"; change.details.stallCount = st.stallCount;
        if (st.curReps == null) st.curReps = reps;
        if (st.curSets == null) st.curSets = setsNow;
      }
      break;
    }

    case model === "M4": { // rep-goal / total volume (6-Day Powerbuilding)
      const totalGoal = exercise.repsMax != null ? exercise.repsMax : repsMin;
      const achieved = work.filter((s) => !s.isBackoff).reduce((a, s) => a + (s.reps || 0), 0);
      const margin = achieved - totalGoal;
      change.details.achieved = achieved; change.details.goal = totalGoal; change.details.margin = margin;
      if (margin >= (pp.repGoalMarginBig || 4)) {
        bump((curWorking || 0) + (lower ? pp.bigJumpLowerKg || 5 : pp.bigJumpUpperKg || 5), "bigJump");
        st.stallCount = 0;
      } else if (margin >= 0) {
        bump((curWorking || 0) + (lower ? pp.smallJumpLowerKg || 2.5 : pp.smallJumpUpperKg || 2.5), "smallJump");
        st.stallCount = 0;
      } else {
        hold(); st.stallCount += 1;
        change.action = "miss"; change.details.stallCount = st.stallCount;
        if (st.stallCount >= 3) {
          bump((curWorking || 0) * (pp.deloadFactor || 0.9), "deload-10%");
          st.stallCount = 0;
        }
      }
      break;
    }

    case model === "M5": { // 5/3/1 wave / Training Max
      const lift = up.lifts[slug] || {};
      const week = (st.cycleWeek || 0) % 4;
      const last = work[work.length - 1];
      const wr = (pp.waveReps || [5, 3, [5, 3, 1], 5])[week];
      const amrapTarget = Array.isArray(wr) ? wr[wr.length - 1] : wr;
      st.cycleWeek = (week + 1) % 4;
      if (week === 2) {
        // End of the three work waves: bump or reset the TM. (Fires before the
        // deload wave so a skipped deload never blocks progression — documented.)
        const missed = last && last.reps != null && amrapTarget != null && last.reps < amrapTarget;
        const tmPrev = lift.trainingMaxKg || (lift.e1rmKg ? lift.e1rmKg * (pp.tmFactor || 0.9) : 0);
        if (missed) {
          const tm = r2(tmPrev * (pp.resetTmFactor || 0.9));
          up.lifts[slug] = { ...lift, trainingMaxKg: tm, e1rmKg: r2(tm / (pp.tmFactor || 0.9)), source: "estimated", updatedAt: date };
          change.action = "TM-reset-10%"; change.details.tmKg = tm;
        } else {
          const add = lower ? (pp.addLowerKg || 4.54) : (pp.addUpperKg || 2.27);
          const tm = r2(tmPrev + add);
          up.lifts[slug] = { ...lift, trainingMaxKg: tm, e1rmKg: r2(tm / (pp.tmFactor || 0.9)), source: "estimated", updatedAt: date };
          change.action = "TM-bump"; change.details.tmKg = tm;
        }
      } else change.action = "advanceWave";
      change.details.nextWeek = st.cycleWeek;
      break;
    }

    default: {
      if (allHit(repsMax)) bump((curWorking || 0) + incKg, "increment");
      else hold();
    }
  }

  /* ---- session memory --------------------------------------------------- */
  st.lastSession = {
    reps: work.map((s) => s.reps),
    rir: work.length ? work[work.length - 1].rir : null,
    topReps, band, date,
  };
  up.exerciseState[slug] = st;

  return { userProfile: up, change };
}

export default { applyProgression };
