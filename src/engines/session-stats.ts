/**
 * Session-level stats: calories (MET formula), total volume, credit rule.
 */
import type { LoggedSet, WorkoutSession } from "./types";

/**
 * kcal = minutes × MET × 3.5 × bodyweight_kg ÷ 200 (always "est.")
 *  MET 3.5 default · 5.0 if avg rest < 90s · 6.0 if ≥70% of working sets ≤6 reps
 */
export function estimateKcal(opts: {
  minutes: number;
  bodyweightKg: number;
  workingSets: LoggedSet[];
  avgRestSec?: number;
  isHiit?: boolean;
}): number {
  const { minutes, bodyweightKg, workingSets, avgRestSec, isHiit } = opts;
  let met = 3.5;
  if (avgRestSec !== undefined && avgRestSec < 90) met = 5.0;
  const repSets = workingSets.filter((s) => s.reps !== null);
  if (repSets.length && repSets.filter((s) => (s.reps ?? 99) <= 6).length / repSets.length >= 0.7) met = 6.0;
  if (isHiit) met = 6.0;
  return Math.round((minutes * met * 3.5 * bodyweightKg) / 200);
}

/**
 * Total volume = Σ(weight × reps) over working sets.
 * Bodyweight sets (weightKg 0) contribute added weight only → 0; flag "+BW".
 */
export function totalVolume(sets: LoggedSet[]): { volumeKg: number; hasBodyweightWork: boolean } {
  let vol = 0;
  let bw = false;
  for (const s of sets) {
    if (s.isWarmup || s.weightKg === null) continue;
    if (s.weightKg === 0) {
      if (s.reps) bw = true;
      continue;
    }
    vol += s.weightKg * (s.reps ?? 0);
  }
  return { volumeKg: Math.round(vol), hasBodyweightWork: bw };
}

const MIN_SESSION_SEC = 5 * 60;

/**
 * Credit rule (generous, spec §Streak): a finished session with roughly ≥50%
 * of the day's scheduled working sets — or a handful (5) if unscheduled —
 * and a sensible amount of time (≥5 min). One credit/day is enforced by the
 * streak engine, not here.
 */
export function isCredited(opts: { workingSetCount: number; scheduledWorkingSets: number; durationSec: number }): boolean {
  const { workingSetCount, scheduledWorkingSets, durationSec } = opts;
  if (durationSec < MIN_SESSION_SEC) return false;
  const enough =
    scheduledWorkingSets > 0
      ? workingSetCount >= Math.ceil(scheduledWorkingSets * 0.5)
      : workingSetCount >= 5;
  return enough || workingSetCount >= 5;
}

export function sessionWorkingSets(session: WorkoutSession): LoggedSet[] {
  return session.sets.filter((s) => !s.isWarmup && s.weightKg !== null);
}
