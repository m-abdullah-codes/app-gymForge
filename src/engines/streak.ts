/**
 * The Streak System — shared engine (spec §Body page).
 *
 * Forgiving by design: one generous definition of a credited session, shields
 * earned every 4th successful week (bank 2), user pause, no anti-cheat tier.
 * Verification/provenance is deliberately deferred.
 */
import type { WorkoutSession } from "./types";
import { addDays, daysBetween, todayISO, weekStart } from "./dates";

export const MILESTONES = [4, 8, 12, 16, 26, 52, 104];

export type WeekOutcome = "success" | "shielded" | "broken" | "paused" | "pending";

export interface WeekRecord {
  weekStartISO: string;
  valid: number; // credited sessions (max 1/day)
  target: number;
  prorated: boolean;
  outcome: WeekOutcome;
  streakAfter: number;
  shieldsAfter: number;
  perfect: boolean;
}

export interface StreakState {
  current: number; // consecutive successful weeks
  longest: number;
  shields: number; // banked, 0–2
  successCount: number; // total successes (shield every 4th)
  paused: boolean;
  /** Monday of the last week that has been closed. */
  lastClosedWeekISO: string | null;
  weeklyTarget: number; // sessions/week committed at plan start
  planStartISO: string;
  history: WeekRecord[];
}

export function initialStreakState(weeklyTarget: number, planStartISO: string): StreakState {
  return {
    current: 0,
    longest: 0,
    shields: 0,
    successCount: 0,
    paused: false,
    lastClosedWeekISO: null,
    weeklyTarget,
    planStartISO,
    history: [],
  };
}

/** Credited sessions in a week, max 1 per day. */
export function validCount(sessions: WorkoutSession[], weekStartISO: string): number {
  const weekEnd = addDays(weekStartISO, 6);
  const days = new Set<string>();
  for (const s of sessions) {
    if (s.credited && s.dateISO >= weekStartISO && s.dateISO <= weekEnd) days.add(s.dateISO);
  }
  return days.size;
}

export function weekTarget(state: StreakState, weekStartISO: string): { target: number; prorated: boolean } {
  const start = state.planStartISO;
  if (weekStart(start) === weekStartISO && start > weekStartISO) {
    const remaining = 7 - daysBetween(weekStartISO, start);
    return { target: Math.max(1, Math.ceil((state.weeklyTarget * remaining) / 7)), prorated: true };
  }
  return { target: state.weeklyTarget, prorated: false };
}

/**
 * Close every fully-elapsed week since the last close. Idempotent: call on
 * app open / before rendering streak UI. Returns the updated state.
 */
export function closeElapsedWeeks(state: StreakState, sessions: WorkoutSession[], nowISO = todayISO()): StreakState {
  const currentWeek = weekStart(nowISO);
  let cursor = state.lastClosedWeekISO
    ? addDays(state.lastClosedWeekISO, 7)
    : weekStart(state.planStartISO);

  if (cursor >= currentWeek) return state;

  const next: StreakState = { ...state, history: [...state.history] };
  while (cursor < currentWeek) {
    const { target, prorated } = weekTarget(next, cursor);
    const valid = validCount(sessions, cursor);
    let outcome: WeekOutcome;

    if (next.paused) {
      outcome = "paused";
    } else if (valid >= target) {
      next.current += 1;
      next.successCount += 1;
      if (next.successCount % 4 === 0) next.shields = Math.min(2, next.shields + 1);
      next.longest = Math.max(next.longest, next.current);
      outcome = "success";
    } else if (next.shields >= 1) {
      next.shields -= 1;
      outcome = "shielded";
    } else {
      next.longest = Math.max(next.longest, next.current);
      next.current = 0;
      outcome = "broken";
    }

    next.history.push({
      weekStartISO: cursor,
      valid,
      target,
      prorated,
      outcome,
      streakAfter: next.current,
      shieldsAfter: next.shields,
      perfect: outcome === "success" && valid >= target && valid >= next.weeklyTarget,
    });
    next.lastClosedWeekISO = cursor;
    cursor = addDays(cursor, 7);
  }
  return next;
}

/** Live progress for the in-flight week (not yet closed). */
export function currentWeekProgress(state: StreakState, sessions: WorkoutSession[], nowISO = todayISO()) {
  const ws = weekStart(nowISO);
  const { target, prorated } = weekTarget(state, ws);
  const valid = validCount(sessions, ws);
  return { weekStartISO: ws, valid, target, prorated, met: valid >= target };
}

export function nextMilestone(current: number): number {
  for (const m of MILESTONES) if (m > current) return m;
  return current + 52;
}

export function earnedMilestones(current: number): number[] {
  return MILESTONES.filter((m) => m <= current);
}
