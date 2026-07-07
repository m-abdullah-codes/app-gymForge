/**
 * index.d.ts — TypeScript surface for the weight × reps engine (v2).
 * The implementation lives in dependency-free .mjs modules (index.mjs).
 */

/* ----------------------------- shared types ------------------------------ */
export type Units = "kg" | "lb";
export type LoadCategory = "barbell" | "dumbbellPair" | "machine" | "cable" | "bodyweight";
/** Finer than LoadCategory — for loading instructions only (which barbell subtype, etc.). */
export type LoadImplement = "standardBarbell" | "ezBar" | "trapBar" | "smithMachine" | "tBar"
  | "kettlebell" | "dumbbellPair" | "machine" | "cable" | "bodyweight";
export type Role = "main" | "accessory" | "isolation";
export type LoadMode = "percent1RM" | "rir" | "linear" | "ramped" | "pyramid" | "repGoal" | "bodyweight" | "duration";
export type SetScheme = "straight" | "ramped" | "pyramid";
export type ProgressionModel = "M1" | "M2" | "M3" | "M4" | "M5";
export type Sex = "male" | "female";
export type Experience = "untrained" | "beginner" | "intermediate" | "advanced";
export type PyramidMode = "ascend" | "flat";

export interface LiftRecord {
  e1rmKg: number;
  trainingMaxKg: number;
  /** 'user' = onboarding known-RM; 'tested' = explicit calibration set; 'estimated' = from logging */
  source: "user" | "tested" | "estimated" | string;
  updatedAt: string;
}

export interface ExerciseState {
  /** Working weight per rep band, e.g. { b5: 100, b20: 55 }. "_any" = migrated v1 value. */
  working?: Record<string, number>;
  /** Next session's rep target per band (double progression / bodyweight). */
  nextReps?: Record<string, number>;
  stallCount?: number;
  cycleWeek?: number;      // M5 wave position
  curReps?: number;        // M3
  curSets?: number;        // M3
  lastBumpWeek?: string;   // ISO week gate for weekly progression
  lastSession?: { reps: (number | null)[]; rir: number | null; topReps: number | null; band?: string; date: string };
  /** v1 legacy — migrated automatically. */
  workingKg?: number | null;
}

export interface UserProfile {
  units: Units;
  bodyweightKg: number;
  sex: Sex;
  ageYears: number;
  experience: Experience;
  equipment: string[];
  lifts: Record<string, LiftRecord>;
  exerciseState: Record<string, ExerciseState>;
  weeksSinceDeload?: number;
  /** 1-based week within the current program (drives 40+ phases). */
  programWeek?: number;
  /** 40+ pyramid plans: 'ascend' (strength goal) | 'flat' (fitness goal). */
  pyramidMode?: PyramidMode;
}

export interface EnrichedExercise {
  name: string; slug: string;
  sets: string; reps: string;
  setsMin: number | null; setsMax: number | null;
  repsMin: number | null; repsMax: number | null;
  repsPerSet: number[] | null;
  loadCategory: LoadCategory; role: Role; loadMode: LoadMode; setScheme: SetScheme;
  targetRIR: number | null; restSec: number;
  increment: { kg: number };
  referenceLift: string | null; referencePct: number | null; referencePctBasis: string | null;
  unilateral: boolean; bodyweight: boolean;
  special: "amrap" | "perSide" | "duration" | null;
  progression: ProgressionModel;
  alternates: string[];
  /** e.g. 0.9 = ICF Workout-B row at 90 % of the shared working weight. */
  loadOffsetPct?: number;
  note?: string;
}

export interface EnrichedDay { day: string; exercises: EnrichedExercise[]; }

export interface EnrichedPlan {
  plan: string; level: string; daysPerWeek: number; split: string;
  goals: string[]; planSource: string;
  progressionModel: ProgressionModel;
  progressionParams: Record<string, unknown>;
  deload: { everyWeeks: number | null; trigger: string; method: string; factor: number; builtIn?: boolean };
  restByRole: { mainSec: number; accessorySec: number; isolationSec: number };
  defaultRIR: { strength: number; hypertrophy: number };
  loadScheme?: Record<string, any>;
  rampScheme?: { includedRampSets: number; pcts: number[]; note?: string };
  rampAcrossSets?: boolean;
  phased?: boolean;
  phases?: { untilWeek: number; targetRIR: number; label?: string }[];
  pyramidDefaultMode?: PyramidMode;
  days: EnrichedDay[];
  exerciseLibrary?: ExerciseLibrary;
}

export type ExerciseLibrary = Record<string, {
  name: string; primaryMuscles: string[]; secondaryMuscles: string[];
  equipment: string[]; instructions?: string[]; fitbodUrl?: string;
}>;

export interface PrescribedSet {
  slug: string; name: string; role: Role; loadMode: LoadMode; band: string;
  setIndex: number;
  isWarmup: boolean; isRamp?: boolean; isBackoff?: boolean; isLeadIn?: boolean;
  isTopSet?: boolean; isPR?: boolean;
  weightKg: number | null;
  /** Already unit-aware and loadable — render as `${weightDisplay} ${unit}`. */
  weightDisplay: number | null;
  unit: Units;
  /** Classified once per exercise — feed into getLoadingInstructions() at render time. */
  implement?: LoadImplement;
  reps: number | null;         // null = AMRAP / duration
  repsText: string;
  targetReps: number | null;
  targetRIR: number | null;
  restSec: number;
  note?: string;
}

export interface SessionMessage { type: "calibration" | "deload" | "phase" | string; slug?: string; text: string; }

export interface Session {
  planName: string; day: string; dayIndex: number;
  units: Units; model: ProgressionModel;
  deloadDue: boolean; deloadApplied: boolean; deloadFactor: number; deloadMethod: string;
  messages: SessionMessage[];
  sets: PrescribedSet[];
}

/** What the app passes back after the user logs a set. Echo targetReps from the prescription. */
export interface LoggedSet {
  weightKg: number | null;
  reps: number | null;
  rir?: number | null;
  isWarmup?: boolean;
  isBackoff?: boolean;
  /** Echo from PrescribedSet.isPR (Bill Starr Friday triple) — feedbackToLoggedSet does this automatically. */
  isPR?: boolean;
  targetReps?: number | null;
}

export interface ProgressionChange {
  slug: string; model: ProgressionModel; band: string;
  action: string;
  details: Record<string, any>;
}

export interface GetPrescriptionOpts {
  exerciseLibrary?: ExerciseLibrary;
  loadConfig?: Record<string, any>;
  warmupRamp?: { sets: { pct: number; reps: number }[] };
  applyDeload?: boolean;
  pyramidMode?: PyramidMode;
  date?: string;
}

/* ------------------------------- e1RM math ------------------------------- */
export function estimate1RM(weightKg: number, reps: number, rir?: number | null): number;
export function effectiveReps(reps: number, rir?: number | null): number;
export function weightForReps(e1rmKg: number, reps: number): number;
export function epley1RM(w: number, r: number): number;
export function brzycki1RM(w: number, r: number): number;
export function repsToPercent(reps: number): number;
export const TRUST_REPS_MAX: number;

/* -------------------------------- seeding -------------------------------- */
export function seedE1RM(p: { sex: Sex; ageYears: number; bodyweightKg: number; liftSlug: string; experience?: Experience }): {
  e1rmKg: number | null; confidence: "low"; recommendTest: true; pattern: string | null; note: string;
};
export function ageFactor(ageYears: number): number;

/* --------------------------- equipment + units ---------------------------- */
export function classifyEquipment(equipmentArr?: string[]): LoadCategory;
export function roundLoadable(weightKg: number, equipment?: LoadCategory | string[], units?: Units, micro?: boolean): { kg: number; display: number; unit: Units };
export function roundToEquipment(weightKg: number, equipment?: LoadCategory | string[], micro?: boolean): number;
export function lbToKg(lb: number): number;
export function kgToLb(kg: number): number;
export const CATEGORY_FLOOR_KG: Record<LoadCategory, number>;

/* ------------------------- loading instructions ---------------------------
 * Presentation-only companion to roundLoadable(): turns an already-rounded
 * weightDisplay into what to actually put on the implement. Never affects
 * weightKg/weightDisplay, progression, or e1RM math. */
export interface LoadingInstructions {
  kind: "perSide" | "perDumbbell" | "passthrough";
  /** Bar/implement weight used (symmetric barbell-family implements only). */
  bar?: number;
  /** Per-side plate weight (barbell family) or per-dumbbell weight (dumbbellPair). */
  perSide?: number;
  /** True when the total is at/under bar weight — "empty bar", not a negative plate number. */
  emptyBar?: boolean;
  /** Ready-to-render caption, e.g. "21.25 kg per side (+ 20 kg bar)". */
  text: string;
}
export function classifyImplement(equipmentArr?: string[]): LoadImplement;
/** weightDisplay is the already-rounded number in `units` (e.g. PrescribedSet.weightDisplay) — not kg. */
export function getLoadingInstructions(weightDisplay: number | null, implement: LoadImplement | string[], units?: Units, opts?: { barWeight?: number }): LoadingInstructions | null;
/** Default implement weight by unit system — native values, not kg-converted. */
export const IMPLEMENT_WEIGHT: Record<Units, Partial<Record<LoadImplement, number>>>;

/* --------------------------- parsing + state ------------------------------ */
export function parseRange(str: string | null | undefined): { min: number | null; max: number | null; repsPerSet: number[] | null; special: "amrap" | "perSide" | "duration" | null };
export function bandKey(anchorReps: number | null | undefined): string;
export function migrateExerciseState(st: ExerciseState): ExerciseState;
export function readWorking(st: ExerciseState, band: string): number | null;
export function writeWorking(st: ExerciseState, band: string, kg: number): ExerciseState;
export function isoWeekKey(dateLike?: string | Date): string;

/* ------------------------------ core engine ------------------------------- */
export function getPrescription(plan: EnrichedPlan, dayIndex: number, userProfile: UserProfile, opts?: GetPrescriptionOpts): Session;
export function applyProgression(plan: EnrichedPlan, exercise: EnrichedExercise, loggedSets: LoggedSet[], userProfile: UserProfile, opts?: { exerciseLibrary?: ExerciseLibrary; date?: string }): { userProfile: UserProfile; change: ProgressionChange };

/* ------------------------------ calibration ------------------------------- */
export interface KnownLiftEntry { slug: string; weight: number; unit: Units; reps: number; rir?: number | null; }
export function getCalibrationLifts(plan: EnrichedPlan, exerciseLibrary?: ExerciseLibrary, maxLifts?: number): { slug: string; name: string; prompt: string }[];
export function knownLiftToE1RM(entry: KnownLiftEntry): { ok: true; e1rmKg: number } | { ok: false; reason: string };
export function applyKnownLifts(profile: UserProfile, entries: KnownLiftEntry[], opts?: { tmFactor?: number; date?: string }): { profile: UserProfile; applied: { slug: string; e1rmKg: number }[]; rejected: { slug?: string; reason: string }[] };
export function recalibrateLift(profile: UserProfile, slug: string, weightKg: number, reps: number, rir?: number | null, opts?: { tmFactor?: number; date?: string }): { profile: UserProfile; ok: boolean; reason?: string; e1rmKg?: number };
export const FEEDBACK: { tooEasy: "tooEasy"; good: "good"; hard: "hard"; failed: "failed" };
export function feedbackToLoggedSet(ex: EnrichedExercise, set: PrescribedSet, feedback: string, actualReps?: number | null): LoggedSet;
export function adjustWeightForFeedback(currentKg: number, feedback: string, cat: LoadCategory): number;
export function adjustSetsForFeedback(currentSets: number, feedback: string, setsMin?: number | null, setsMax?: number | null): number;
export function buildProfile(input?: Partial<UserProfile> & { bodyweightLb?: number; goal?: string; knownLifts?: KnownLiftEntry[] }): { profile: UserProfile; applied: { slug: string; e1rmKg: number }[]; rejected: { slug?: string; reason: string }[] };
