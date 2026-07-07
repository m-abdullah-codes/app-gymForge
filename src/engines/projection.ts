/**
 * Multi-week program projection for the Full Week tab.
 *
 * Replays the real prescription/progression engine forward from the user's
 * current state, assuming each session hits its targets — so future weeks show
 * exactly the weights the engine will prescribe (progressive overload, rep
 * ladders, 5/3/1 waves, weekly linear bumps, deload flags all included).
 * Difficulty ratings logged during workouts change the underlying state, so
 * the projection recalibrates automatically after every session.
 */
// @ts-ignore plain-JS engine
import { getPrescription, applyProgression } from "./wre";
import { EXERCISE_LIBRARY, LOAD_CONFIG, dayAtCursor, planByName } from "./catalog";
import type { EngineUserProfile, PrescribedSet } from "./types";

export interface ProjectedExercise {
  slug: string;
  name: string;
  sets: PrescribedSet[]; // working + warmups, same shape lists already use
}

export interface ProjectedDay {
  label: string;
  dayIndex: number;
  exercises: ProjectedExercise[];
}

export interface ProjectedWeek {
  week: number; // 1-based; week 1 = the upcoming week from the current cursor
  days: ProjectedDay[];
}

export function projectWeeks(
  planName: string,
  engineProfile: EngineUserProfile,
  dayCursor: number,
  weeks = 8
): ProjectedWeek[] {
  const plan = planByName(planName);
  const profile: EngineUserProfile = JSON.parse(JSON.stringify(engineProfile));
  const startWeek = profile.programWeek || 1;
  const opt = { exerciseLibrary: EXERCISE_LIBRARY, loadConfig: LOAD_CONFIG };
  const out: ProjectedWeek[] = [];
  let cursor = dayCursor;

  for (let w = 0; w < weeks; w++) {
    // Advance the app-owned week counters so 40+ phase plans project their
    // foundation → overload → strength RIR transitions, not a frozen week 1.
    profile.programWeek = startWeek + w;
    profile.weeksSinceDeload = (profile.weeksSinceDeload || 0) + (w > 0 ? 1 : 0);
    const days: ProjectedDay[] = [];
    for (let i = 0; i < plan.daysPerWeek; i++) {
      const { day, dayIndex } = dayAtCursor(plan, cursor);
      const rx = getPrescription(plan, dayIndex, profile, opt);

      // Group prescribed sets by exercise, preserving order.
      const groups: ProjectedExercise[] = [];
      for (const s of rx.sets as PrescribedSet[]) {
        const last = groups[groups.length - 1];
        if (last && last.slug === s.slug) last.sets.push(s);
        else groups.push({ slug: s.slug, name: s.name, sets: [s] });
      }
      days.push({ label: day.day, dayIndex, exercises: groups });

      // Simulate a successful session so next week progresses. "Success" means
      // the top of the rep range for straight sets (that's what advances
      // double-progression models); ladder/goal/wave modes keep their
      // prescribed reps. Phantom stalls are cleared so a projection never
      // deloads — real stalls only come from real logged sessions.
      for (const ex of day.exercises) {
        if (ex.loadMode === "duration") continue;
        const straight = !["pyramid", "repGoal", "percent1RM"].includes(ex.loadMode);
        const logged = (rx.sets as PrescribedSet[])
          .filter((s) => s.slug === ex.slug && !s.isWarmup && s.weightKg !== null)
          .map((s) => ({
            weightKg: s.weightKg as number,
            reps: straight
              ? ex.repsMax ?? s.reps ?? ex.repsMin ?? 8
              : s.reps ?? ex.repsMax ?? ex.repsMin ?? 8, // AMRAPs: assume target met
            rir: s.targetRIR ?? undefined,
          }));
        if (logged.length) {
          applyProgression(plan, ex, logged, profile, opt);
          const st = profile.exerciseState[ex.slug];
          if (st?.stallCount) st.stallCount = 0;
        }
      }
      cursor++;
    }
    out.push({ week: w + 1, days });
  }
  return out;
}
