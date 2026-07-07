/**
 * Exercise alternate swapping — re-prescriptions via getPrescription with a
 * modified day. Keeps plan role/loadMode/sets/reps; re-resolves slug, name,
 * and equipment from exerciseLibrary (per integration guide).
 */
import { classifyEquipment } from "@/engines/wre";
import { EXERCISE_LIBRARY } from "@/engines/catalog";
import type { EnrichedExercise, EnrichedPlan, EngineUserProfile, PrescribedSet } from "@/engines/types";
// @ts-ignore plain-JS engine
import { getPrescription } from "@/engines/wre";

/** Original plan slug → active slug for the upcoming workout. */
export type ExerciseSwaps = Record<string, string>;

export function swapCandidates(ex: EnrichedExercise): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const slug of [ex.slug, ...ex.alternates]) {
    if (!EXERCISE_LIBRARY[slug] || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

/** Apply an alternate slug while keeping the plan's loading structure. */
export function exerciseWithAlternate(ex: EnrichedExercise, alternateSlug: string): EnrichedExercise {
  const entry = EXERCISE_LIBRARY[alternateSlug];
  if (!entry || alternateSlug === ex.slug) return ex;
  const loadCategory = classifyEquipment(entry.equipment ?? []);
  const bodyweight = loadCategory === "bodyweight";
  return {
    ...ex,
    slug: alternateSlug,
    name: entry.name,
    loadCategory,
    bodyweight,
    referenceLift: ex.referenceLift === ex.slug ? alternateSlug : ex.referenceLift,
  };
}

export function applySwapsToExercises(exercises: EnrichedExercise[], swaps: ExerciseSwaps): EnrichedExercise[] {
  if (!Object.keys(swaps).length) return exercises;
  return exercises.map((ex) => {
    const alt = swaps[ex.slug];
    return alt && alt !== ex.slug ? exerciseWithAlternate(ex, alt) : ex;
  });
}

export function planWithSwaps(plan: EnrichedPlan, dayIndex: number, swaps: ExerciseSwaps): EnrichedPlan {
  if (!Object.keys(swaps).length) return plan;
  return {
    ...plan,
    days: plan.days.map((d, i) =>
      i === dayIndex ? { ...d, exercises: applySwapsToExercises(d.exercises, swaps) } : d
    ),
  };
}

export function getPrescriptionWithSwaps(
  plan: EnrichedPlan,
  dayIndex: number,
  profile: EngineUserProfile,
  swaps: ExerciseSwaps,
  opts: Parameters<typeof getPrescription>[3] = {}
) {
  const modified = planWithSwaps(plan, dayIndex, swaps);
  return getPrescription(modified, dayIndex, profile, opts);
}

/** Find the plan exercise row that produced a (possibly swapped) prescription slug. */
export function planExerciseForActiveSlug(
  exercises: EnrichedExercise[],
  activeSlug: string,
  swaps: ExerciseSwaps
): EnrichedExercise | undefined {
  return exercises.find((ex) => (swaps[ex.slug] ?? ex.slug) === activeSlug);
}

export function setsForExercise(sets: PrescribedSet[], slug: string): PrescribedSet[] {
  return sets.filter((s) => s.slug === slug);
}
