/**
 * index.mjs — public API of the weight × reps engine (v2).
 * ---------------------------------------------------------------------------
 * import { getPrescription, applyProgression, buildProfile, ... } from ".../index.mjs";
 * Types for TS consumers: ./index.d.ts
 * ===========================================================================
 */
export {
  // e1RM math
  estimate1RM, effectiveReps, weightForReps, epley1RM, brzycki1RM, repsToPercent,
  // seeding
  seedE1RM, ageFactor,
  // equipment + units
  classifyEquipment, roundLoadable, roundToEquipment, lbToKg, kgToLb, CATEGORY_FLOOR_KG,
  // loading instructions (per-side barbell, per-dumbbell)
  classifyImplement, getLoadingInstructions, IMPLEMENT_WEIGHT,
  // parsing + state helpers
  parseRange, bandKey, migrateExerciseState, readWorking, writeWorking, isoWeekKey,
  TRUST_REPS_MAX,
} from "./engine-core.mjs";

export { getPrescription } from "./prescription.mjs";
export { applyProgression } from "./progression.mjs";
export {
  getCalibrationLifts, knownLiftToE1RM, applyKnownLifts, recalibrateLift,
  feedbackToLoggedSet, adjustWeightForFeedback, adjustSetsForFeedback,
  buildProfile, FEEDBACK,
} from "./calibration.mjs";
