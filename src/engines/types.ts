/** Shared data-model types for sessions, plans and engine state. */
import type { LoadCategory, LoadImplement, LoadMode, ProgressionModel, Role, SetScheme } from "./wre";
import type { Level } from "./plan-picker";

export interface LoggedSet {
  slug: string;
  name: string;
  weightKg: number | null; // null = duration/cardio; 0 = bodyweight
  reps: number | null;
  isWarmup: boolean;
  /** Reps in reserve at set end (engine v2 credits this toward e1RM). */
  rir?: number | null;
  isBackoff?: boolean;
  /** Bill Starr Friday PR triple — echoed from PrescribedSet.isPR. */
  isPR?: boolean;
  targetReps?: number | null;
}

export interface WorkoutSession {
  id: string;
  dateISO: string; // local YYYY-MM-DD
  startedAt: number; // epoch ms
  durationSec: number;
  planName: string;
  dayName: string;
  dayIndex: number;
  sets: LoggedSet[];
  scheduledWorkingSets: number;
  credited: boolean;
  kcalEst: number;
  volumeKg: number;
  hasBodyweightWork: boolean;
  prCount: number;
  cardioMinutes: number;
  manual?: boolean;
  /** Difficulty ratings per exercise slug, 1 (easy) … 5 (too hard). */
  ratings?: Record<string, number>;
}

/** Engine-facing user profile (weight-rep engine shape). */
export interface EngineUserProfile {
  units: "kg" | "lb";
  bodyweightKg: number;
  sex: "male" | "female";
  ageYears: number;
  experience: Level;
  equipment: string[];
  lifts: Record<string, { e1rmKg: number; trainingMaxKg: number; source: string; updatedAt: string }>;
  exerciseState: Record<string, any>;
  weeksSinceDeload?: number;
  /** 1-based week within the current program — drives the 40+ plans' phases. */
  programWeek?: number;
  /** 40+ pyramid plans: 'ascend' (strength/muscle goal) | 'flat' (fitness goal). */
  pyramidMode?: "ascend" | "flat";
}

export interface EnrichedExercise {
  name: string;
  slug: string;
  sets: string;
  reps: string;
  setsMin: number | null;
  setsMax: number | null;
  repsMin: number | null;
  repsMax: number | null;
  repsPerSet: number[] | null;
  loadCategory: LoadCategory;
  role: Role;
  loadMode: LoadMode;
  setScheme: SetScheme;
  targetRIR: number | null;
  restSec: number;
  increment: { kg: number };
  referenceLift: string | null;
  referencePct: number | null;
  referencePctBasis: string | null;
  unilateral: boolean;
  bodyweight: boolean;
  special: "amrap" | "perSide" | "duration" | null;
  /** Per-exercise progression label (informational — plan.progressionModel drives the engine). */
  progression: ProgressionModel;
  alternates: string[];
  /** ICF Workout-B row etc. — a lighter row that never drives the shared working weight. */
  loadOffsetPct?: number;
}

export interface PlanDay {
  day: string;
  exercises: EnrichedExercise[];
}

export interface EnrichedPlan {
  plan: string;
  level: string;
  daysPerWeek: number;
  split: string;
  goals: string[];
  planSource: string;
  progressionModel: "M1" | "M2" | "M3" | "M4" | "M5";
  progressionParams: Record<string, any>;
  deload: { everyWeeks: number | null; trigger: string; method: string; factor: number; builtIn?: boolean };
  restByRole: { mainSec: number; accessorySec: number; isolationSec: number };
  defaultRIR: { strength: number; hypertrophy: number };
  days: PlanDay[];
  loadScheme?: Record<string, any>;
  /** Full-Body-style mains where the listed sets already include a ramp. */
  rampScheme?: { includedRampSets: number; pcts: number[]; note?: string };
  /** 3-Day PPL / 12-Wk PPL W: sub-max lead-in sets before the working weight. */
  rampAcrossSets?: boolean;
  phased?: boolean;
  /** 40+ plans: phase-based target RIR, gated on userProfile.programWeek. */
  phases?: { untilWeek: number; targetRIR: number; label?: string }[];
  pyramidDefaultMode?: "ascend" | "flat";
}

export interface LibraryEntry {
  name: string;
  fitbodUrl?: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string[];
  instructions: string[];
  videoUrl?: string;
}

export interface PrescribedSet {
  slug: string;
  name: string;
  role: Role;
  loadMode: LoadMode;
  /** Rep-band key (exercise × anchor rep target) — working weights are stored per band. */
  band: string;
  isWarmup: boolean;
  setIndex: number;
  weightKg: number | null;
  /** Already rounded loadable IN THE USER'S UNITS — render verbatim, never re-round. */
  weightDisplay: number | null;
  unit: "kg" | "lb";
  /** Classified once per exercise — feed into getLoadingInstructions() (from "@/engines/wre") at render time. */
  implement?: LoadImplement;
  reps: number | null;
  repsText: string;
  targetReps: number | null;
  targetRIR: number | null;
  restSec: number;
  isRamp?: boolean;
  isLeadIn?: boolean;
  isTopSet?: boolean;
  isBackoff?: boolean;
  /** Bill Starr Friday PR triple — celebrate it in the UI. */
  isPR?: boolean;
  note?: string;
}

export interface Prescription {
  planName: string;
  day: string;
  dayIndex: number;
  units: string;
  model: ProgressionModel;
  deloadDue: boolean;
  deloadApplied: boolean;
  deloadFactor: number;
  /** 'percent' (scale + re-prescribe) | 'restWeek' (suggest time off) | 'builtIn' (5/3/1 wave D). */
  deloadMethod: string;
  messages: { slug?: string; type: string; text: string }[];
  sets: PrescribedSet[];
}
