import type { PrescribedSet } from "@/engines/types";
import type { ActiveExercise, ActiveSet } from "./types";

function toActiveSet(s: PrescribedSet): ActiveSet {
  return {
    isWarmup: s.isWarmup,
    weightKg: s.weightKg,
    weightDisplay: s.weightDisplay,
    unit: s.unit,
    implement: s.implement,
    reps: s.reps,
    repsText: s.repsText,
    targetRIR: s.targetRIR,
    targetReps: s.targetReps,
    isBackoff: s.isBackoff,
    isPR: s.isPR,
    isLeadIn: s.isLeadIn,
    isTopSet: s.isTopSet,
    done: false,
  };
}

/** Group prescribed sets into active-session exercises (order preserved). */
export function buildActiveExercises(
  sets: PrescribedSet[],
  warmupSets: boolean,
  planSlugByActive?: Record<string, string>
): ActiveExercise[] {
  const bySlug = new Map<string, ActiveExercise>();
  const order: string[] = [];
  for (const s of sets) {
    if (s.isWarmup && !warmupSets) continue;
    if (!bySlug.has(s.slug)) {
      bySlug.set(s.slug, {
        slug: s.slug,
        planSlug: planSlugByActive?.[s.slug] ?? s.slug,
        name: s.name,
        role: s.role,
        loadMode: s.loadMode,
        restSec: s.restSec,
        note: s.note,
        sets: [],
      });
      order.push(s.slug);
    }
    bySlug.get(s.slug)!.sets.push(toActiveSet(s));
  }
  return order.map((slug) => bySlug.get(slug)!);
}

export function countScheduledWorkingSets(exercises: ActiveExercise[]): number {
  return exercises.reduce(
    (n, ex) => n + ex.sets.filter((s) => !s.isWarmup && ex.loadMode !== "duration").length,
    0
  );
}

/** Map active slug → original plan slug (for swap UI + progression). */
export function planSlugMapFromSwaps(swaps: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [planSlug, activeSlug] of Object.entries(swaps)) {
    out[activeSlug] = planSlug;
  }
  return out;
}
