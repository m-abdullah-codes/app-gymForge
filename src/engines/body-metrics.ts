/**
 * Body-page math: 7-day fractional-volume heat map + recovery model (spec).
 *
 * Fractional volume per working set: primary 1.0, strong secondary 0.5,
 * minor synergist 0.25. The library carries primary/secondary lists; the
 * first two secondaries count as "strong" (0.5), the rest as minor (0.25).
 */
import { EXERCISE_LIBRARY } from "./catalog";
import { ALL_MUSCLES, T_BASE_HOURS, type Muscle } from "./muscles";
import type { WorkoutSession } from "./types";

export interface MuscleVolume {
  sets: number; // fractional working sets, 7-day window
  lastTrainedAt: number | null; // epoch ms of last hard session (fraction ≥ 0.5)
  lastHardSets: number; // fractional sets of that muscle in that session
}

const STRONG_SECONDARIES = 2;

/** Fraction of one set credited to each muscle for an exercise. */
export function muscleFractions(slug: string): Partial<Record<Muscle, number>> {
  const entry = EXERCISE_LIBRARY[slug];
  if (!entry) return {};
  const out: Partial<Record<Muscle, number>> = {};
  for (const m of entry.primaryMuscles ?? []) out[m as Muscle] = 1.0;
  (entry.secondaryMuscles ?? []).forEach((m, i) => {
    const f = i < STRONG_SECONDARIES ? 0.5 : 0.25;
    out[m as Muscle] = Math.max(out[m as Muscle] ?? 0, f);
  });
  return out;
}

/** Aggregate per-muscle volume over sessions within the last `windowDays`. */
export function muscleVolumes(sessions: WorkoutSession[], now = Date.now(), windowDays = 7): Record<Muscle, MuscleVolume> {
  const res = {} as Record<Muscle, MuscleVolume>;
  for (const m of ALL_MUSCLES) res[m] = { sets: 0, lastTrainedAt: null, lastHardSets: 0 };
  const cutoff = now - windowDays * 86400000;

  for (const s of sessions) {
    // Per-session fractional sets per muscle (working sets only)
    const perMuscle: Partial<Record<Muscle, number>> = {};
    for (const set of s.sets) {
      if (set.isWarmup || set.weightKg === null) continue; // skip warmups + cardio/duration
      const fr = muscleFractions(set.slug);
      for (const [m, f] of Object.entries(fr)) perMuscle[m as Muscle] = (perMuscle[m as Muscle] ?? 0) + (f as number);
    }
    for (const [m, sets] of Object.entries(perMuscle)) {
      const mv = res[m as Muscle];
      if (s.startedAt >= cutoff) mv.sets += sets as number;
      // "hard session" = the muscle took ≥0.5 fractional sets that day
      if ((sets as number) >= 0.5 && (mv.lastTrainedAt === null || s.startedAt > mv.lastTrainedAt)) {
        mv.lastTrainedAt = s.startedAt;
        mv.lastHardSets = sets as number;
      }
    }
  }
  for (const m of ALL_MUSCLES) res[m].sets = Math.round(res[m].sets * 4) / 4;
  return res;
}

/** Heat buckets: 0 / 0.5–3 / 3.5–7 / 7.5–12 / 12.5–19 / 20+ (darkest). */
export function volumeBucket(sets: number): number {
  if (sets < 0.5) return 0;
  if (sets <= 3) return 1;
  if (sets <= 7) return 2;
  if (sets <= 12) return 3;
  if (sets < 20) return 4;
  return 5;
}

export const BUCKET_LABELS = ["0", "0.5–3", "3.5–7", "7.5–12", "12.5–19", "20+"];

/** Human-readable tier names for the body-map legend. */
export const BUCKET_TIERS = [
  { label: "Rest", range: "0 sets" },
  { label: "Light", range: "1–7 sets" },
  { label: "Moderate", range: "8–12 sets" },
  { label: "Optimal", range: "13–19 sets" },
  { label: "High", range: "20+ sets" },
] as const;

export type RecoveryStateName = "fresh" | "recovering" | "fatigued" | "untrained";

export interface RecoveryInfo {
  state: RecoveryStateName;
  pct: number; // 0–100
  tRecHours: number;
  hoursSince: number | null;
  /** Hours until ≥85% (Fresh); 0 when already fresh/untrained. */
  etaHours: number;
}

/**
 * Recovery% = min(100, 100 × hours_since_last_hard_session / T_rec)
 * T_rec = T_base × V_factor × A_factor
 * V_factor = clamp(0.8 + 0.1 × hard_sets/5, 0.8, 1.5); A = 1.25 for ≥40y.
 */
export function recoveryFor(muscle: Muscle, mv: MuscleVolume, ageYears: number, now = Date.now()): RecoveryInfo {
  const tBase = T_BASE_HOURS[muscle];
  if (mv.lastTrainedAt === null || now - mv.lastTrainedAt > 7 * 86400000) {
    return { state: "untrained", pct: 100, tRecHours: tBase, hoursSince: mv.lastTrainedAt ? (now - mv.lastTrainedAt) / 3600000 : null, etaHours: 0 };
  }
  const vFactor = Math.min(1.5, Math.max(0.8, 0.8 + (0.1 * mv.lastHardSets) / 5));
  const aFactor = ageYears >= 40 ? 1.25 : 1.0;
  const tRec = tBase * vFactor * aFactor;
  const hoursSince = (now - mv.lastTrainedAt) / 3600000;
  const pct = Math.min(100, (100 * hoursSince) / tRec);
  const state: RecoveryStateName = pct >= 85 ? "fresh" : pct >= 40 ? "recovering" : "fatigued";
  return { state, pct: Math.round(pct), tRecHours: tRec, hoursSince, etaHours: Math.max(0, 0.85 * tRec - hoursSince) };
}

/** Top exercises for a muscle across recent sessions (by working sets). */
export function topExercisesFor(muscle: Muscle, sessions: WorkoutSession[], limit = 3): { slug: string; name: string; sets: number }[] {
  const counts = new Map<string, { name: string; sets: number }>();
  for (const s of sessions) {
    for (const set of s.sets) {
      if (set.isWarmup || set.weightKg === null) continue;
      const f = muscleFractions(set.slug)[muscle];
      if (!f || f < 0.5) continue;
      const cur = counts.get(set.slug) ?? { name: set.name, sets: 0 };
      cur.sets += 1;
      counts.set(set.slug, cur);
    }
  }
  return [...counts.entries()]
    .map(([slug, v]) => ({ slug, name: v.name, sets: v.sets }))
    .sort((a, b) => b.sets - a.sets)
    .slice(0, limit);
}

/** Epley e1RM series for sparklines (smoothness over accuracy, per spec). */
export function e1rmSeries(slug: string, sessions: WorkoutSession[]): { dateISO: string; e1rm: number }[] {
  const out: { dateISO: string; e1rm: number }[] = [];
  const sorted = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
  for (const s of sorted) {
    let best = 0;
    for (const set of s.sets) {
      if (set.isWarmup || !set.weightKg || !set.reps) continue;
      if (set.slug !== slug) continue;
      best = Math.max(best, set.weightKg * (1 + set.reps / 30));
    }
    if (best > 0) out.push({ dateISO: s.dateISO, e1rm: Math.round(best * 10) / 10 });
  }
  return out;
}
