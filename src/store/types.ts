import type { Goal, Level, Split } from "@/engines/plan-picker";
import type { EngineUserProfile, WorkoutSession } from "@/engines/types";
import type { StreakState } from "@/engines/streak";

export interface KnownLiftEntry {
  slug: string;
  weight: number;
  unit: "kg" | "lb";
  reps: number;
  rir?: number;
}

export interface OnboardingAnswers {
  name: string;
  gender: "male" | "female";
  age: number;
  adultProgram: boolean; // wants a 40+ specific program
  goal: Goal;
  days: number;
  level: Level;
  split: Split;
  cardio: "none" | "2x" | "3x";
  stretch: boolean;
  weightKg: number;
  heightCm: number;
  targetWeightKg: number | null;
  activity: "sedentary" | "light" | "active";
  mealsPerDay: "3" | "3+1" | "3+2" | "2" | "ramadan";
  dietExclusions: string[];
  chai: boolean;
  pace: "relaxed" | "standard" | "aggressive";
  /** Optional known rep maxes collected after plan selection (engine v2 calibration). */
  knownLifts?: KnownLiftEntry[];
}

export interface Settings {
  units: "kg" | "lb";
  cardio: boolean;
  stretching: boolean;
  warmupSets: boolean;
}

export interface PlanProgress {
  engineProfile: EngineUserProfile;
  dayCursor: number; // completed scheduled workouts on this plan
  startedISO: string;
  rev: number; // bumped after each progression write (memo key)
  /** Original slug → active slug for the workout at swapDayCursor. */
  exerciseSwaps?: Record<string, string>;
  swapDayCursor?: number;
}

export interface ActiveSet {
  isWarmup: boolean;
  weightKg: number | null;
  /** Already rounded loadable in the user's unit system — render verbatim. */
  weightDisplay: number | null;
  unit: "kg" | "lb";
  /** Implement classification (e.g. "standardBarbell", "dumbbellPair") — feed to
   *  getLoadingInstructions() from "@/engines/wre" at render time for a per-side/
   *  per-dumbbell caption. Loosely typed here like loadMode below (plain-JS engine). */
  implement?: string;
  reps: number | null;
  repsText: string;
  targetRIR: number | null;
  targetReps: number | null;
  isBackoff?: boolean;
  isPR?: boolean;
  isLeadIn?: boolean;
  isTopSet?: boolean;
  done: boolean;
}

export interface ActiveExercise {
  slug: string;
  /** Original plan exercise slug — stable key for alternates and progression. */
  planSlug?: string;
  name: string;
  role: string;
  loadMode: string;
  restSec: number;
  note?: string;
  sets: ActiveSet[];
  /** Post-exercise difficulty rating, 1 (easy) … 5 (too hard). */
  rating?: number;
}

export interface ActiveSession {
  startedAt: number;
  planName: string;
  dayIndex: number;
  dayName: string;
  scheduledWorkingSets: number;
  exercises: ActiveExercise[];
}

export interface MealLogEntry {
  id: number;
  time: string;
  slot: number | null;
  source: string;
  itemId: number | null;
  name: string;
  portions: number;
  serving: string;
  macros: { kcal: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number };
}

export interface MealDayLog {
  date: string;
  entries: MealLogEntry[];
  nextId: number;
}

export interface AppState {
  onboarded: boolean;
  answers: OnboardingAnswers | null;
  settings: Settings;

  assignedPlanName: string | null;
  assignedRationale: string | null;
  activePlanName: string | null;
  planProgress: Record<string, PlanProgress>;

  sessions: WorkoutSession[];
  streak: StreakState | null;
  activeSession: ActiveSession | null;

  mealPlans: Record<string, any>; // dateISO → generated/edited day plan
  mealLogs: Record<string, MealDayLog>;
  mealSeedSalt: number;

  demoSeeded: boolean;
}
