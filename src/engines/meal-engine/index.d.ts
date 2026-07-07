/**
 * TypeScript types for meal engine v2. Mirrors the runtime shape of index.mjs.
 * The app can `import type { MealEngine } from './index'`.
 */

export type Gender = 'male' | 'female';
export type Goal = 'reduce' | 'lean' | 'fitness' | 'muscle' | 'stronger' | 'powerlifting';
export type Pace = 'relaxed' | 'standard' | 'aggressive';
export type Activity = 'sedentary' | 'light' | 'active';
export type Cardio = 'none' | '2x' | '3x';
export type MealsPerDay = '3' | '3+1' | '3+2' | '2' | 'ramadan';
export type ProteinSource = 'chicken' | 'beef' | 'mutton' | 'fish' | 'egg' | 'dairy' | 'plant';
export type FoodRole = 'staple' | 'main' | 'complete' | 'side' | 'extra' | 'drink';
export type GoalMode = 'cut' | 'maintain' | 'bulk';

export interface Profile {
  userId: string;
  gender: Gender;
  age: number;
  weightKg: number;
  heightCm: number | null;
  goal: Goal;
  pace: Pace;
  trainingDays: number;
  cardio: Cardio;
  activity: Activity;
  mealsPerDay: MealsPerDay;
  dietExclusions: string[];
  dislikedFoodIds?: number[];
  chai: boolean;
  targetWeightKg?: number | null;
}

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

/** Realistic serving envelope for one food (new in v2). */
export interface PortionEnvelope {
  unit: string;       // household unit: roti, cup, plate, egg, katori, glass…
  typical: number;    // servings a normal person eats at a meal
  max: number;        // realistic ceiling at ONE meal
  bfMax: number;      // ceiling at breakfast (staples lower)
  step: number;       // 1 = discrete/whole only, 0.5 = divisible
}

export interface FoodItem {
  id: number;
  name: string;
  category: string;
  meal_times: Array<'breakfast' | 'lunch' | 'dinner' | 'snack'>;
  serving: string;
  serving_g: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  protein_source: ProteinSource;
  portion: PortionEnvelope;
  tags: string[];
  _role?: FoodRole;
  _norm?: string;
}

export interface Targets extends Macros {
  profile: Profile;
  goalMode: GoalMode;
  goalLabel: string;
  bmr: number;
  activityFactor: number;
  tdee: number;
  waterMl: number;
  adjPct: number;
  expectedWeeklyChangeKg: number;
  etaWeeks: number | null;
  rationale: string[];
}

export interface PlanItem {
  item: FoodItem;
  role: FoodRole;
  portions: number;
  macros: Macros;
  filler?: boolean;
  swapped?: boolean;
}

export interface PlanSlot {
  index: number;
  name: string;
  mealTime: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  ramadan: 'iftar' | 'suhoor' | null;
  share: number;
  budget: Macros;
  items: PlanItem[];
  totals: Macros;
  added?: boolean;    // true for an engine-added Top-up snack
}

export interface DayPlan {
  date: string;
  goalMode: GoalMode;
  mealsPerDay: MealsPerDay;
  slots: PlanSlot[];
  totals: Macros;
  targets: Macros;
  fit: { kcalPct: number; proteinPct: number };
}

export interface DayLog {
  date: string;
  entries: Array<{
    id: number; time: string; slot: number | null; source: string;
    itemId: number | null; name: string; portions: number; serving: string; macros: Macros;
  }>;
  nextId: number;
}

export interface SwapOption {
  item: FoodItem; portions: number; macros: Macros; role: FoodRole;
  deltaKcal: number; deltaProtein: number; score: number;
}

export interface MacroStatus {
  label: string; consumed: number; target: number; remaining: number; pct: number;
  status: 'under' | 'on-track' | 'over' | 'in-progress';
}

export interface DaySummary {
  date: string; entries: number;
  kcal: MacroStatus; protein: MacroStatus; carbs: MacroStatus; fat: MacroStatus; fiber: MacroStatus;
}

export interface WeighIn { date: string; weightKg: number; }

export interface AdjustResult {
  adjusted: boolean; reason: string; targets: Targets;
  deltaKcal?: number; actualPerWeek?: number; expectedPerWeek?: number;
}

export interface DayPlanOpts {
  date?: string;
  targets?: Targets;
  recentItemUse?: Record<number, number>;
  seedSalt?: number;
}

export interface MealEngine {
  db: { version: string; items: FoodItem[] };
  version: string;
  computeTargets(profile: Partial<Profile>): Targets;
  generateDayPlan(profile: Partial<Profile>, opts?: DayPlanOpts): DayPlan;
  generateWeekPlan(profile: Partial<Profile>, opts?: { startDate?: string; targets?: Targets }): { startDate: string; days: DayPlan[] };
  swapOptions(profile: Partial<Profile>, plan: DayPlan, slotIndex: number, itemIndex: number, n?: number): SwapOption[];
  applySwap(plan: DayPlan, slotIndex: number, itemIndex: number, replacement: SwapOption): DayPlan;
  swapOptionFor(plan: DayPlan, slotIndex: number, itemIndex: number, foodId: number): SwapOption | null;
  setPortions(plan: DayPlan, slotIndex: number, itemIndex: number, portions: number): DayPlan;
  addItem(plan: DayPlan, slotIndex: number, foodId: number, portionsOverride?: number): DayPlan;
  removeItem(plan: DayPlan, slotIndex: number, itemIndex: number): DayPlan;
  createDayLog(date?: string): DayLog;
  logFood(log: DayLog, entry: Record<string, unknown>): DayLog['entries'][number];
  logPlanned(log: DayLog, plan: DayPlan, slotIndex: number, itemIndex?: number, portionsOverride?: number): DayLog['entries'];
  removeLogEntry(log: DayLog, entryId: number): DayLog;
  daySummary(targets: Targets, log: DayLog): DaySummary;
  suggestForRemaining(profile: Partial<Profile>, targets: Targets, log: DayLog, n?: number, mealTime?: string): { remaining: Macros; suggestions: Array<{ item: FoodItem; portions: number; macros: Macros }> };
  adjustFromWeighIns(profile: Partial<Profile>, weighIns: WeighIn[], lastAdjustISO?: string): AdjustResult;
  searchFoods(query: string, n?: number): FoodItem[];
}

export const version: string;
export function createEngine(db: { version?: string; items: FoodItem[] }): MealEngine;
declare const _default: { createEngine: typeof createEngine; version: string };
export default _default;
