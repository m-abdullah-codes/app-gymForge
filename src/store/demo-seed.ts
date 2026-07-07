/**
 * Demo-history seeder: generates ~4 weeks of plausible, engine-consistent
 * training history for the assigned plan so every screen (rings, heat map,
 * streak, progress report, trends) demonstrates itself in a pitch.
 *
 * Sessions are generated through the real prescription/progression engine so
 * weights evolve exactly as they would for a real user.
 */
// @ts-ignore plain-JS engine
import { getPrescription, applyProgression } from "@/engines/wre";
import { EXERCISE_LIBRARY, LOAD_CONFIG, dayAtCursor, planByName } from "@/engines/catalog";
import { estimateKcal, isCredited, totalVolume } from "@/engines/session-stats";
import { addDays, toISODate, weekStart } from "@/engines/dates";
import type { EngineUserProfile, LoggedSet, WorkoutSession } from "@/engines/types";

const WEEKDAY_PATTERNS: Record<number, number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

// Small deterministic RNG so the demo is stable run-to-run.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DemoSeedResult {
  sessions: WorkoutSession[];
  engineProfile: EngineUserProfile;
  dayCursor: number;
  planStartISO: string;
}

export function seedDemoHistory(
  planName: string,
  baseProfile: EngineUserProfile,
  weeks = 4,
  bodyweightKg = 80
): DemoSeedResult {
  const plan = planByName(planName);
  const rand = rng(20260705);
  const profile: EngineUserProfile = JSON.parse(JSON.stringify(baseProfile));
  const sessions: WorkoutSession[] = [];

  // Start on the Monday `weeks` full weeks back so every seeded week closes.
  const thisMonday = weekStart(toISODate(new Date()));
  const startISO = addDays(thisMonday, -7 * weeks);
  const weekdays = WEEKDAY_PATTERNS[Math.min(plan.daysPerWeek, 7)] ?? WEEKDAY_PATTERNS[3];

  let cursor = 0;
  for (let w = 0; w < weeks; w++) {
    profile.programWeek = w + 1;
    profile.weeksSinceDeload = w;
    for (const wd of weekdays) {
      const dateISO = addDays(startISO, w * 7 + wd);
      const { day, dayIndex } = dayAtCursor(plan, cursor);
      const rx = getPrescription(plan, dayIndex, profile, {
        exerciseLibrary: EXERCISE_LIBRARY,
        loadConfig: LOAD_CONFIG,
      });

      const logged: LoggedSet[] = [];
      let cardioMin = 0;
      for (const s of rx.sets) {
        if (s.loadMode === "duration") {
          cardioMin += 12;
          logged.push({ slug: s.slug, name: s.name, weightKg: null, reps: null, isWarmup: false });
          continue;
        }
        // Simulate hitting the target (occasionally one rep shy on the last set)
        const target = s.reps ?? Math.max(5, Math.round(6 + rand() * 4));
        const reps = s.isWarmup ? s.reps ?? 5 : rand() < 0.12 ? Math.max(1, target - 1) : target;
        logged.push({
          slug: s.slug,
          name: s.name,
          weightKg: s.weightKg,
          reps,
          isWarmup: s.isWarmup,
          isBackoff: s.isBackoff,
          isPR: s.isPR,
          targetReps: s.targetReps,
        });
      }

      // Progress each exercise with its logged working sets
      let prCount = 0;
      for (const ex of day.exercises) {
        if (ex.loadMode === "duration") continue;
        const exSets = logged
          .filter((l) => l.slug === ex.slug && !l.isWarmup && l.weightKg !== null)
          .map((l) => ({
            weightKg: l.weightKg as number,
            reps: l.reps ?? 0,
            isBackoff: l.isBackoff,
            isPR: l.isPR,
            targetReps: l.targetReps,
          }));
        if (!exSets.length) continue;
        const { change } = applyProgression(plan, ex, exSets, profile, {
          exerciseLibrary: EXERCISE_LIBRARY,
          date: dateISO,
        });
        if (/increment|bigJump|smallJump|TM-bump|addWeight/.test(change.action)) prCount++;
      }

      const durationSec = Math.round((42 + rand() * 22) * 60);
      const working = logged.filter((l) => !l.isWarmup && l.weightKg !== null);
      const { volumeKg, hasBodyweightWork } = totalVolume(logged);
      const startedAt = new Date(`${dateISO}T18:00:00`).getTime();
      sessions.push({
        id: `demo-${dateISO}`,
        dateISO,
        startedAt,
        durationSec,
        planName,
        dayName: day.day,
        dayIndex,
        sets: logged,
        scheduledWorkingSets: working.length,
        credited: isCredited({ workingSetCount: working.length, scheduledWorkingSets: working.length, durationSec }),
        kcalEst: estimateKcal({ minutes: durationSec / 60, bodyweightKg, workingSets: working }),
        volumeKg,
        hasBodyweightWork,
        prCount,
        cardioMinutes: cardioMin,
      });
      cursor++;
    }
  }

  // One short uncredited extra (half-dot in the calendar) for realism.
  const extraISO = addDays(startISO, 7 * (weeks - 1) + 6);
  sessions.push({
    id: `demo-extra-${extraISO}`,
    dateISO: extraISO,
    startedAt: new Date(`${extraISO}T10:00:00`).getTime(),
    durationSec: 9 * 60,
    planName,
    dayName: "Quick pump — unscheduled",
    dayIndex: 0,
    sets: [
      { slug: "barbell-curl", name: "Barbell Curl", weightKg: 20, reps: 12, isWarmup: false },
      { slug: "barbell-curl", name: "Barbell Curl", weightKg: 20, reps: 10, isWarmup: false },
    ],
    scheduledWorkingSets: 0,
    credited: false,
    kcalEst: 40,
    volumeKg: 440,
    hasBodyweightWork: false,
    prCount: 0,
    cardioMinutes: 0,
    manual: true,
  });

  return { sessions, engineProfile: profile, dayCursor: cursor, planStartISO: startISO };
}
