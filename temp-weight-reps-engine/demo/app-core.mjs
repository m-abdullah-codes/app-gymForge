/**
 * app-core.mjs — pure, testable app logic for the demo (no DOM).
 * Builds on the real engine. The browser bundle inlines this (exports stripped);
 * node tests import it directly.
 */
import { getPrescription, applyProgression } from "../weight-rep-prescription.mjs";
import { estimate1RM, roundToEquipment, classifyEquipment } from "../weight-rep-engine.js";

const r2 = (x) => Math.round(x * 100) / 100;
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["the", "for", "a", "of", "program", "workout", "routine", "day", "week", "cycle", "lifters", "novice", "intermediate", "advanced", "beginners", "adults"]);

/** Map a quiz plan name to the matching enriched plan by distinctive-token overlap. */
export function mapQuizToEnriched(quizName, enrichedPlans) {
  const qt = norm(quizName).split(" ").filter((t) => t && !STOP.has(t));
  let best = null, bestScore = -1;
  for (const p of enrichedPlans) {
    const et = new Set(norm(p.plan).split(" ").filter((t) => t && !STOP.has(t)));
    let overlap = 0;
    for (const t of qt) if (et.has(t)) overlap++;
    const score = overlap - Math.abs(qt.length - et.size) * 0.01;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

/** estimate1RM passthrough for a known lift (kg). */
export function knownLiftE1RM(weightKg, reps) {
  if (!(weightKg > 0) || !(reps >= 1)) return null;
  return r2(estimate1RM(weightKg, reps));
}

/** Build a userProfile from onboarding input. knownLifts: [{slug, weightKg, reps}]. */
export function buildProfile(input) {
  const lifts = {};
  for (const k of input.knownLifts || []) {
    const e = knownLiftE1RM(k.weightKg, k.reps);
    if (e) lifts[k.slug] = { e1rmKg: e, trainingMaxKg: r2(e * 0.9), source: "tested", updatedAt: today() };
  }
  return {
    units: input.units || "kg",
    bodyweightKg: input.bodyweightKg || 80,
    sex: input.sex || "male",
    ageYears: input.ageYears || 30,
    experience: input.experience || "beginner",
    equipment: input.equipment || ["barbell", "dumbbell", "machine", "cable", "bodyweight"],
    lifts,
    exerciseState: {},
    weeksSinceDeload: 0,
  };
}

function today() { return new Date().toISOString().slice(0, 10); }

/** "Hit the targets" logged sets for forward projection. */
export function simulateLoggedSets(ex, setsForEx) {
  return setsForEx.filter((s) => !s.isWarmup).map((s) => {
    let reps;
    if (s.repsText && /AMRAP/i.test(s.repsText)) reps = (ex.repsMax || ex.repsMin || 5) + 2;
    else if (typeof s.reps === "number") reps = ex.loadMode === "rir" ? (ex.repsMax || s.reps) : s.reps;
    else reps = ex.repsMax || ex.repsMin || 5;
    return { weightKg: s.weightKg == null ? 0 : s.weightKg, reps, rir: s.targetRIR == null ? 1 : s.targetRIR };
  });
}

/** Project the program over `weeks`, assuming the user hits targets each session. */
export function projectProgram(plan, profile, weeks, opts) {
  const clone = JSON.parse(JSON.stringify(profile));
  const out = [];
  for (let w = 0; w < weeks; w++) {
    const week = { week: w + 1, days: [] };
    for (let di = 0; di < plan.days.length; di++) {
      const rx = getPrescription(plan, di, clone, opts);
      week.days.push({ dayIndex: di, day: rx.day, sets: rx.sets, messages: rx.messages, deloadDue: rx.deloadDue });
      for (const ex of plan.days[di].exercises) {
        const setsForEx = rx.sets.filter((s) => s.slug === ex.slug);
        const logged = simulateLoggedSets(ex, setsForEx);
        if (logged.length) applyProgression(plan, ex, logged, clone, opts);
      }
    }
    clone.weeksSinceDeload = (clone.weeksSinceDeload || 0) + 1;
    out.push(week);
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Auto-calibration from in-workout feedback.
 * ------------------------------------------------------------------------- */
export const FEEDBACK = { tooEasy: "tooEasy", good: "good", hard: "hard", failed: "failed" };

/** Translate a feedback chip (+ optional actual reps) into a logged set for applyProgression. */
export function feedbackToLoggedSet(ex, set, feedback, actualReps) {
  const base = typeof set.reps === "number" ? set.reps : (ex.repsMin || 5);
  let reps = actualReps != null ? actualReps : base;
  let rir;
  switch (feedback) {
    case "tooEasy": rir = 4; if (actualReps == null) reps = (ex.repsMax || base) + 2; break;
    case "good": rir = set.targetRIR == null ? 2 : set.targetRIR; break;
    case "hard": rir = 0; break;
    case "failed": rir = 0; if (actualReps == null) reps = Math.max(1, (ex.repsMin || 5) - 2); break;
    default: rir = set.targetRIR == null ? 2 : set.targetRIR;
  }
  return { weightKg: set.weightKg == null ? 0 : set.weightKg, reps, rir };
}

/** Immediate weight adjustment for the REMAINING sets of an exercise (in-session). */
export function adjustWeightForFeedback(currentKg, feedback, cat) {
  let f = 1;
  if (feedback === "failed") f = 0.9;
  else if (feedback === "hard") f = 0.95;
  else if (feedback === "tooEasy") f = 1.05;
  if (f === 1) return currentKg;
  return Math.max(0, roundToEquipment(currentKg * f, cat));
}

/** Suggested set-count nudge from session-level feedback ("automatic calibration of sets"). */
export function adjustSetsForFeedback(currentSets, feedback, setsMin, setsMax) {
  if (feedback === "tooEasy" && currentSets < (setsMax || currentSets) + 1) return currentSets + 1;
  if ((feedback === "failed" || feedback === "hard") && currentSets > (setsMin || 1)) return currentSets - 1;
  return currentSets;
}

/** Explicit recalibration: a fresh near-failure set re-estimates e1RM for a lift. */
export function recalibrateLift(profile, slug, weightKg, reps) {
  const e = knownLiftE1RM(weightKg, reps);
  if (!e) return profile;
  profile.lifts = profile.lifts || {};
  profile.lifts[slug] = { e1rmKg: e, trainingMaxKg: r2(e * 0.9), source: "tested", updatedAt: today() };
  // Clear any stored working weight so it re-derives from the new e1RM.
  if (profile.exerciseState && profile.exerciseState[slug]) profile.exerciseState[slug].workingKg = null;
  return profile;
}

/** Commit a finished exercise: apply progression from the user's logged sets. */
export function finishExercise(plan, ex, loggedSets, profile, opts) {
  return applyProgression(plan, ex, loggedSets, profile, opts);
}

export const _helpers = { r2, norm, today };
