/**
 * Muscle vocabulary shared by the whole app.
 *
 * The exercise library uses exactly these primary/secondary muscle names:
 *   Abductors, Abs, Adductors, Back, Biceps, Calves, Chest, Forearms, Glutes,
 *   Hamstrings, Lower Back, Obliques, Quads, Shoulders, Trapezius, Triceps
 *
 * From that single vocabulary we derive:
 *  - PUSH / PULL / LEGS / CORE grouping (fixed per exercise by primary muscle)
 *  - silhouette SVG regions per muscle (front/back path ids)
 *  - recovery base times (T_base hours)
 */

export type Muscle =
  | "Abductors" | "Abs" | "Adductors" | "Back" | "Biceps" | "Calves" | "Chest"
  | "Forearms" | "Glutes" | "Hamstrings" | "Lower Back" | "Obliques" | "Quads"
  | "Shoulders" | "Trapezius" | "Triceps";

export type MuscleGroup = "push" | "pull" | "legs" | "core";

export const ALL_MUSCLES: Muscle[] = [
  "Abductors", "Abs", "Adductors", "Back", "Biceps", "Calves", "Chest", "Forearms",
  "Glutes", "Hamstrings", "Lower Back", "Obliques", "Quads", "Shoulders", "Trapezius", "Triceps",
];

/** Fixed group per muscle. Deadlift (primary Hamstrings) → legs, per spec. */
export const MUSCLE_GROUP: Record<Muscle, MuscleGroup> = {
  Chest: "push", Shoulders: "push", Triceps: "push",
  Back: "pull", Biceps: "pull", Trapezius: "pull", Forearms: "pull", "Lower Back": "pull",
  Quads: "legs", Hamstrings: "legs", Glutes: "legs", Calves: "legs", Adductors: "legs", Abductors: "legs",
  Abs: "core", Obliques: "core",
};

/** Recovery base times (hours) — from the product spec. */
export const T_BASE_HOURS: Record<Muscle, number> = {
  Biceps: 36, Triceps: 36, Forearms: 36, Calves: 36, Abs: 36, Obliques: 36, Trapezius: 36,
  Chest: 48, Shoulders: 48, Back: 48,
  Quads: 60, Hamstrings: 60, Glutes: 60, Adductors: 60, Abductors: 60,
  "Lower Back": 72,
};

/** Silhouette regions for each muscle: path ids per view. */
export const MUSCLE_REGIONS: Record<Muscle, { front: string[]; back: string[] }> = {
  Abductors: { front: ["abductors"], back: [] },
  Abs: { front: ["abs"], back: [] },
  Adductors: { front: ["adductors"], back: [] },
  Back: { front: [], back: ["back", "teres"] },
  Biceps: { front: ["biceps"], back: [] },
  Calves: { front: ["calves"], back: ["calves"] },
  Chest: { front: ["chest"], back: [] },
  Forearms: { front: ["forearms"], back: ["forearms"] },
  Glutes: { front: [], back: ["glutes"] },
  Hamstrings: { front: [], back: ["hamstrings"] },
  "Lower Back": { front: [], back: ["lower-back"] },
  Obliques: { front: ["obliques"], back: ["obliques"] },
  Quads: { front: ["quadriceps"], back: [] },
  Shoulders: { front: ["shoulders"], back: ["shoulders"] },
  Trapezius: { front: ["trazepius"], back: ["trazepius"] },
  Triceps: { front: ["triceps-front"], back: ["triceps"] },
};

/** Reverse lookup: view + pathId → muscle (background paths map to null). */
export function muscleForRegion(view: "front" | "back", pathId: string): Muscle | null {
  for (const m of ALL_MUSCLES) {
    if (MUSCLE_REGIONS[m][view].includes(pathId)) return m;
  }
  return null;
}

export const GROUP_LABELS: Record<MuscleGroup, string> = {
  push: "Push", pull: "Pull", legs: "Legs", core: "Core",
};

/** Group for an exercise, fixed by its primary muscle (first entry). */
export function groupForPrimaryMuscle(primary: string | undefined): MuscleGroup | null {
  if (!primary) return null; // cardio etc.
  return MUSCLE_GROUP[primary as Muscle] ?? null;
}
