/**
 * Plan catalog — loads plans.enriched.v2.json once and exposes typed accessors,
 * the rotating-cycle schedule, and weekly set-target computation for the
 * Targets rings.
 */
import type { EnrichedPlan, LibraryEntry, PlanDay } from "./types";
import { MUSCLE_GROUP, type Muscle, type MuscleGroup, groupForPrimaryMuscle } from "./muscles";

// Bundled once by metro; parsed once at first import.
const raw = require("../data/plans.enriched.v2.json");

export const PLANS: EnrichedPlan[] = raw.plans;
export const EXERCISE_LIBRARY: Record<string, LibraryEntry> = raw.exerciseLibrary;
export const LOAD_CONFIG: Record<string, any> = raw.loadConfig;

const byName = new Map<string, EnrichedPlan>(PLANS.map((p) => [p.plan, p]));

export function planByName(name: string): EnrichedPlan {
  const p = byName.get(name);
  if (!p) throw new Error(`Unknown plan: ${name}`);
  return p;
}

/**
 * Client-facing rename (pitch/FORGE-plan-rename-map-INTERNAL.md). `plan.plan`
 * stays the internal id everywhere (store keys, catalog lookups, progression
 * matching, planDurationWeeks' "N Week" parse) — only the UI-facing label and
 * tagline change here.
 */
const DISPLAY_NAME: Record<string, { name: string; subtitle: string }> = {
  "PHUL — Power Hypertrophy Upper Lower": { name: "Powerhouse", subtitle: "Build real power and size" },
  "M&S Full Body Workout Routine": { name: "Kickstart", subtitle: "Your first full-body plan" },
  "Jason Blaha ICF 5x5 (Novice)": { name: "Strong Start", subtitle: "Get strong with simple 5×5" },
  "Bill Starr 5x5 (Intermediate)": { name: "Strength Engine", subtitle: "Add serious strength, 5×5" },
  "3 Day PPL for Beginners": { name: "PPL Kickoff", subtitle: "Easy push / pull / legs start" },
  "SHUL — Strength Hypertrophy Upper Lower": { name: "Titan", subtitle: "Advanced strength + size" },
  "5 Day Push/Pull/Legs Cycle": { name: "Overdrive", subtitle: "5-day muscle builder" },
  "6 Day PPL Powerbuilding": { name: "Full Throttle", subtitle: "6 days, power + muscle" },
  "Jim Wendler 5/3/1": { name: "Maximus", subtitle: "Master the big lifts" },
  "8 Week Fat Loss for Beginners": { name: "Lean Kickstart", subtitle: "Start burning fat, 8 weeks" },
  "12 Week Fat Destroyer": { name: "Meltdown", subtitle: "12 weeks of fat burning" },
  "Fat Loss Inferno (5 Day)": { name: "Inferno", subtitle: "High-burn 5-day shred" },
  "Whole Body Conditioning (Women)": { name: "Total Tone", subtitle: "Tone and condition, daily" },
  "8 Week Muscle Building 40+": { name: "Prime Build", subtitle: "Joint-friendly muscle, 40+" },
  "12 Week PPL for Women": { name: "Sculpt & Strong", subtitle: "Shape and strength for women" },
  "10 Week Lean & Strong Women 40+": { name: "Ageless Strong", subtitle: "Lean and strong, women 40+" },
};

/** The name to show a client — falls back to the internal name if unmapped. */
export function displayPlanName(planName: string): string {
  return DISPLAY_NAME[planName]?.name ?? planName;
}

/** Marketing tagline for a plan card ("Best for" in the rename map), "" if unmapped. */
export function planSubtitle(planName: string): string {
  return DISPLAY_NAME[planName]?.subtitle ?? "";
}

export function libEntry(slug: string): LibraryEntry | undefined {
  return EXERCISE_LIBRARY[slug];
}

/** Primary muscle group of an exercise (fixed), null for cardio/duration. */
export function exerciseGroup(slug: string): MuscleGroup | null {
  return groupForPrimaryMuscle(EXERCISE_LIBRARY[slug]?.primaryMuscles?.[0]);
}

export function isCardioExercise(slug: string, loadMode?: string): boolean {
  const entry = EXERCISE_LIBRARY[slug];
  return slug === "cardio" || (!entry?.primaryMuscles?.length && loadMode === "duration");
}

/**
 * Rotating schedule: plans cycle through `days` regardless of length
 * (e.g. ICF has 2 workouts at 3 days/week; the 5-Day PPL cycles 3 workouts
 * over 5 training days). `cursor` counts completed scheduled workouts.
 */
export function dayAtCursor(plan: EnrichedPlan, cursor: number): { day: PlanDay; dayIndex: number } {
  const dayIndex = ((cursor % plan.days.length) + plan.days.length) % plan.days.length;
  return { day: plan.days[dayIndex], dayIndex };
}

/** The next `daysPerWeek` scheduled workouts from the cursor — the "7-day window". */
export function weekWindow(plan: EnrichedPlan, cursor: number): { day: PlanDay; dayIndex: number }[] {
  const out: { day: PlanDay; dayIndex: number }[] = [];
  for (let i = 0; i < plan.daysPerWeek; i++) out.push(dayAtCursor(plan, cursor + i));
  return out;
}

/**
 * Weekly rest-day placement, sourced from each plan's muscleandstrength.com page
 * (`planSource`). Values are the Mon(0)…Sun(6) slots that are training days, in the
 * same chronological order as `plan.days`/`weekWindow`. Plans not listed here have no
 * single published weekly placement — e.g. the 5-Day PPL Cycle page describes "any
 * order... within the cycle" with no fixed weekday — and fall back to an even spread.
 */
const WEEK_TRAIN_SLOTS: Record<string, number[] | undefined> = {
  "PHUL — Power Hypertrophy Upper Lower": [0, 1, 3, 4], // Mon/Tue train, Wed off, Thu/Fri train, Sat/Sun off
  "M&S Full Body Workout Routine": [0, 2, 4], // Mon/Wed/Fri
  "Jason Blaha ICF 5x5 (Novice)": [0, 2, 4], // Mon/Wed/Fri, A/B alternating by week
  "Bill Starr 5x5 (Intermediate)": [0, 2, 4], // Mon/Wed/Fri
  "3 Day PPL for Beginners": [0, 2, 4], // Mon/Wed/Fri recommended
  "SHUL — Strength Hypertrophy Upper Lower": [0, 1, 3, 4],
  "6 Day PPL Powerbuilding": [0, 1, 2, 3, 4, 5], // "advanced" 6-on/1-off — the only variant matching daysPerWeek 6
  "Jim Wendler 5/3/1": [0, 2, 4, 5], // Mon/Wed/Fri/Sat
  "8 Week Fat Loss for Beginners": [0, 2, 4, 6], // Mon/Wed/Fri/Sun (page's first schedule option)
  "12 Week Fat Destroyer": [0, 1, 3, 4],
  "Fat Loss Inferno (5 Day)": [0, 1, 2, 4, 5], // Mon–Wed, Fri/Sat; Thu + Sun off
  "Whole Body Conditioning (Women)": [0, 1, 2, 3, 4, 5, 6], // trains all 7 days, no rest day
  "8 Week Muscle Building 40+": [0, 1, 3, 4],
  "12 Week PPL for Women": [0, 1, 2, 4, 5, 6], // Mon–Wed, Fri–Sun; Thu off
  "10 Week Lean & Strong Women 40+": [0, 1, 3, 4],
};

/** `true` = train, `false` = rest, one entry per Mon(0)…Sun(6) slot. */
export function weekSchedule(plan: EnrichedPlan): boolean[] {
  const n = 7;
  const out = new Array(n).fill(false);
  const slots = WEEK_TRAIN_SLOTS[plan.plan];
  if (slots) {
    for (const i of slots) out[i] = true;
    return out;
  }
  // No sourced placement — spread daysPerWeek training days evenly across the week.
  const trainDays = Math.min(Math.max(plan.daysPerWeek, 0), n);
  for (let j = 0; j < trainDays; j++) out[Math.floor(((j + 0.5) * n) / trainDays)] = true;
  return out;
}

export interface WeeklyTargets {
  /** Working-set targets per group (upper bound of set ranges). */
  groups: Record<MuscleGroup, number>;
  /** Scheduled cardio entries this week (header stamp). */
  cardioCount: number;
  /** Per-muscle scheduled fractional sets — for the coach hint (10–20 band). */
  perMuscle: Partial<Record<Muscle, number>>;
}

/** Weekly set targets for the rings, from the current 7-day window. */
export function weeklyTargets(plan: EnrichedPlan, cursor: number): WeeklyTargets {
  const groups: Record<MuscleGroup, number> = { push: 0, pull: 0, legs: 0, core: 0 };
  const perMuscle: Partial<Record<Muscle, number>> = {};
  let cardioCount = 0;

  for (const { day } of weekWindow(plan, cursor)) {
    for (const ex of day.exercises) {
      if (ex.loadMode === "duration" || isCardioExercise(ex.slug, ex.loadMode)) {
        cardioCount++;
        continue;
      }
      const nSets = ex.repsPerSet?.length ?? Math.max(ex.setsMax ?? ex.setsMin ?? 3, ex.setsMin ?? 0);
      const g = exerciseGroup(ex.slug);
      if (g) groups[g] += nSets;
      const entry = EXERCISE_LIBRARY[ex.slug];
      const primary = entry?.primaryMuscles?.[0] as Muscle | undefined;
      if (primary && MUSCLE_GROUP[primary]) perMuscle[primary] = (perMuscle[primary] ?? 0) + nSets;
    }
  }
  return { groups, cardioCount, perMuscle };
}

/** Mid-week start prorating: ceil(target × remaining_days / 7). */
export function prorate(target: number, remainingDays: number): number {
  return Math.ceil((target * Math.min(Math.max(remainingDays, 0), 7)) / 7);
}

/** Program length in weeks — parsed from the plan name, else a 12-week default. */
export function planDurationWeeks(plan: EnrichedPlan): number {
  const m = plan.plan.match(/(\d+)\s*Week/i);
  return m ? parseInt(m[1], 10) : 12;
}

/** Every unique exercise slug in a plan (for thumbnail pre-warming). */
export function planSlugs(plan: EnrichedPlan): string[] {
  const s = new Set<string>();
  for (const d of plan.days) for (const ex of d.exercises) s.add(ex.slug);
  return [...s];
}

export function allLibrarySlugs(): string[] {
  return Object.keys(EXERCISE_LIBRARY);
}
