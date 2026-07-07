/**
 * calibration.mjs — onboarding known-RM intake + in-session auto-calibration.
 * ---------------------------------------------------------------------------
 * THE missing onboarding piece: the quiz never asks whether the user already
 * KNOWS a rep max ("what do you bench for 5?"). Every source page that deals
 * with loading assumes one exists (5/3/1 requires a 1RM; Bill Starr says to
 * know your 5RM; 6-Day starts from a 5–6RM; SHUL starts from %-of-max).
 * This module turns those answers into high-confidence e1RMs so the first
 * session is right instead of conservatively wrong.
 *
 * See 04-integration/INTEGRATION_GUIDE.md §3 for the exact onboarding UX.
 * ===========================================================================
 */
import {
  estimate1RM, lbToKg, roundToEquipment, classifyEquipment,
  TRUST_REPS_MAX, RIR_CREDIT_MAX,
} from "./engine-core.mjs";

const r2 = (x) => Math.round(x * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

/* ---------------------------------------------------------------------------
 * 1) Which lifts should onboarding ask about, for a given (already selected)
 *    plan? → the plan's distinct MAIN lifts + any reference lifts its
 *    accessories seed from, most-used first, capped (default 4 questions).
 * ------------------------------------------------------------------------- */
export function getCalibrationLifts(plan, exerciseLibrary = {}, maxLifts = 4) {
  const counts = new Map();
  const addWeighted = (slug, w) => counts.set(slug, (counts.get(slug) || 0) + w);
  for (const day of plan.days || []) {
    for (const ex of day.exercises || []) {
      if (ex.role === "main" && ex.loadMode !== "bodyweight" && ex.loadMode !== "duration") {
        addWeighted(ex.slug, 2);
      }
      if (ex.referenceLift && ex.referenceLift !== ex.slug) addWeighted(ex.referenceLift, 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxLifts)
    .map(([slug]) => ({
      slug,
      name: (exerciseLibrary[slug] && exerciseLibrary[slug].name) || slug,
      prompt: "Do you know a recent " + ((exerciseLibrary[slug] && exerciseLibrary[slug].name) || slug) +
        " set? e.g. “60 kg × 5 reps” — skip if unsure.",
    }));
}

/* ---------------------------------------------------------------------------
 * 2) Validate + convert ONE onboarding answer into an e1RM.
 *    entry: { slug, weight, unit: 'kg'|'lb', reps, rir? }
 *    Returns { ok:true, e1rmKg } | { ok:false, reason }.
 * ------------------------------------------------------------------------- */
export function knownLiftToE1RM(entry) {
  if (!entry || !entry.slug) return { ok: false, reason: "missing slug" };
  const weightKg = entry.unit === "lb" ? lbToKg(entry.weight) : entry.weight;
  if (!(weightKg > 0) || weightKg > 500) return { ok: false, reason: "weight out of range" };
  if (!(entry.reps >= 1) || entry.reps > 30) return { ok: false, reason: "reps out of range" };
  if (entry.rir != null && (entry.rir < 0 || entry.rir > 6)) return { ok: false, reason: "rir out of range" };
  // Trust check must use RAW effective reps (reps + credited RIR). engine-core's
  // effectiveReps() CLAMPS its result to TRUST_REPS_MAX, so `effectiveReps(...) >
  // TRUST_REPS_MAX` is unreachable and would let every high-rep entry through.
  const rawEffReps = entry.reps + (entry.rir == null ? 0 : Math.max(0, Math.min(RIR_CREDIT_MAX, entry.rir)));
  if (rawEffReps > TRUST_REPS_MAX) {
    return { ok: false, reason: "set too high-rep to estimate a 1RM reliably (ask for a heavier set of ≤10 reps)" };
  }
  return { ok: true, e1rmKg: r2(estimate1RM(weightKg, entry.reps, entry.rir)) };
}

/* ---------------------------------------------------------------------------
 * 3) Apply validated answers to a user profile. Marks source 'user' so
 *    progression never silently lowers it (it flags recalibration instead).
 * ------------------------------------------------------------------------- */
export function applyKnownLifts(profile, entries, { tmFactor = 0.9, date } = {}) {
  profile.lifts = profile.lifts || {};
  const applied = [];
  const rejected = [];
  for (const entry of entries || []) {
    const res = knownLiftToE1RM(entry);
    if (!res.ok) { rejected.push({ slug: entry && entry.slug, reason: res.reason }); continue; }
    profile.lifts[entry.slug] = {
      e1rmKg: res.e1rmKg,
      trainingMaxKg: r2(res.e1rmKg * tmFactor),
      source: "user",
      updatedAt: date || today(),
    };
    applied.push({ slug: entry.slug, e1rmKg: res.e1rmKg });
  }
  return { profile, applied, rejected };
}

/* ---------------------------------------------------------------------------
 * 4) Explicit recalibration — a fresh near-failure set re-seeds a lift and
 *    clears its derived working weights so they re-derive from the new e1RM.
 * ------------------------------------------------------------------------- */
export function recalibrateLift(profile, slug, weightKg, reps, rir, { tmFactor = 0.9, date } = {}) {
  const res = knownLiftToE1RM({ slug, weight: weightKg, unit: "kg", reps, rir });
  if (!res.ok) return { profile, ok: false, reason: res.reason };
  profile.lifts = profile.lifts || {};
  profile.lifts[slug] = { e1rmKg: res.e1rmKg, trainingMaxKg: r2(res.e1rmKg * tmFactor), source: "tested", updatedAt: date || today() };
  if (profile.exerciseState && profile.exerciseState[slug]) {
    profile.exerciseState[slug].working = {};   // re-derive every band from the new e1RM
    delete profile.exerciseState[slug].workingKg; // clear any legacy field too
  }
  return { profile, ok: true, e1rmKg: res.e1rmKg };
}

/* ---------------------------------------------------------------------------
 * 5) In-session feedback chips -> logged-set shape + immediate adjustments.
 *    (Ported from the demo's app-core with unchanged semantics.)
 * ------------------------------------------------------------------------- */
export const FEEDBACK = { tooEasy: "tooEasy", good: "good", hard: "hard", failed: "failed" };

/** Translate a feedback chip (+ optional actual reps) into a logged set. */
export function feedbackToLoggedSet(ex, set, feedback, actualReps) {
  const base = typeof set.reps === "number" ? set.reps : (ex.repsMin || 5);
  let reps = actualReps != null ? actualReps : base;
  let rir;
  switch (feedback) {
    case "tooEasy": rir = 4; if (actualReps == null) reps = (ex.repsMax || base) + 2; break;
    case "good":    rir = set.targetRIR == null ? 2 : set.targetRIR; break;
    case "hard":    rir = 0; break;
    case "failed":  rir = 0; if (actualReps == null) reps = Math.max(1, (ex.repsMin || 5) - 2); break;
    default:        rir = set.targetRIR == null ? 2 : set.targetRIR;
  }
  return { weightKg: set.weightKg == null ? 0 : set.weightKg, reps, rir,
    targetReps: set.targetReps != null ? set.targetReps : (typeof set.reps === "number" ? set.reps : null),
    isBackoff: !!set.isBackoff, isPR: !!set.isPR, isWarmup: !!set.isWarmup };
}

/** Immediate weight adjustment for the REMAINING sets of an exercise. */
export function adjustWeightForFeedback(currentKg, feedback, cat) {
  let f = 1;
  if (feedback === "failed") f = 0.9;
  else if (feedback === "hard") f = 0.95;
  else if (feedback === "tooEasy") f = 1.05;
  if (f === 1) return currentKg;
  return Math.max(0, roundToEquipment(currentKg * f, cat));
}

/** Session-level set-count nudge (auto set calibration). */
export function adjustSetsForFeedback(currentSets, feedback, setsMin, setsMax) {
  if (feedback === "tooEasy" && currentSets < (setsMax || currentSets)) return currentSets + 1;
  if ((feedback === "failed" || feedback === "hard") && currentSets > (setsMin || 1)) return currentSets - 1;
  return currentSets;
}

/* ---------------------------------------------------------------------------
 * 6) Build a full profile from onboarding input (units/bodyweight/sex/age/
 *    experience + known lifts). The app's onboarding maps its answers here.
 * ------------------------------------------------------------------------- */
export function buildProfile(input = {}) {
  const profile = {
    units: input.units === "lb" ? "lb" : "kg",
    bodyweightKg: input.bodyweightKg || (input.bodyweightLb ? r2(lbToKg(input.bodyweightLb)) : 75),
    sex: input.sex === "female" ? "female" : "male",
    ageYears: input.ageYears || 30,
    experience: input.experience || "beginner",
    equipment: input.equipment || ["barbell", "dumbbell", "machine", "cable", "bodyweight"],
    pyramidMode: input.goal === "fitness" ? "flat" : "ascend", // 40+ pyramid plans
    programWeek: 1,
    weeksSinceDeload: 0,
    lifts: {},
    exerciseState: {},
  };
  const { applied, rejected } = applyKnownLifts(profile, input.knownLifts || []);
  return { profile, applied, rejected };
}

export { classifyEquipment };
export default {
  getCalibrationLifts, knownLiftToE1RM, applyKnownLifts, recalibrateLift,
  feedbackToLoggedSet, adjustWeightForFeedback, adjustSetsForFeedback,
  buildProfile, FEEDBACK,
};
