/**
 * Single persisted app store (zustand + AsyncStorage).
 *
 * Persistence decision: demo progress DOES persist between launches — the app
 * should feel like a real product in a gym owner's hands. Settings offers
 * "Reset demo data" (fresh start or re-seeded history) for replaying a pitch.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

// @ts-ignore plain-JS engine (ported verbatim, test-covered)
import { getPrescription, applyProgression, buildProfile, recalibrateLift } from "@/engines/wre";
import { EXERCISE_LIBRARY, LOAD_CONFIG, dayAtCursor, planByName } from "@/engines/catalog";
import { pickPlan, fitSummary, type PickerInput } from "@/engines/plan-picker";
import { closeElapsedWeeks, initialStreakState, type StreakState } from "@/engines/streak";
import { estimateKcal, isCredited, totalVolume } from "@/engines/session-stats";
import { todayISO, programWeekFromStart } from "@/engines/dates";
import { mealEngine, type MealProfile } from "@/engines/meal";
import { getPrescriptionWithSwaps, exerciseWithAlternate } from "@/engines/exercise-swap";
import type { EngineUserProfile, LoggedSet, WorkoutSession } from "@/engines/types";
import { seedDemoHistory } from "./demo-seed";
import { buildActiveExercises, countScheduledWorkingSets, planSlugMapFromSwaps } from "./recording";
import type {
  ActiveSession,
  AppState,
  MealDayLog,
  OnboardingAnswers,
  PlanProgress,
  Settings,
} from "./types";

export type { OnboardingAnswers } from "./types";

function engineProfileFrom(a: OnboardingAnswers, units: "kg" | "lb"): EngineUserProfile {
  const { profile } = buildProfile({
    units,
    bodyweightKg: a.weightKg,
    sex: a.gender,
    ageYears: a.age,
    experience: a.level,
    goal: a.goal,
    knownLifts: a.knownLifts ?? [],
  });
  return profile as EngineUserProfile;
}

/**
 * Live copy of the profile with app-owned counters refreshed for "now".
 * `programWeek`/`weeksSinceDeload` are derived from the plan's start date
 * rather than persisted+incremented — simpler and can't drift out of sync.
 */
export function profileForToday(progress: PlanProgress): EngineUserProfile {
  const programWeek = programWeekFromStart(progress.startedISO, todayISO());
  return { ...progress.engineProfile, programWeek, weeksSinceDeload: programWeek - 1 };
}

export function mealProfileFrom(a: OnboardingAnswers): MealProfile {
  return {
    userId: a.name || "you",
    gender: a.gender,
    age: a.age,
    weightKg: a.weightKg,
    heightCm: a.heightCm,
    goal: a.goal,
    trainingDays: a.days,
    cardio: a.cardio,
    activity: a.activity,
    mealsPerDay: a.mealsPerDay,
    dietExclusions: a.dietExclusions,
    dislikedFoodIds: [],
    pace: a.pace,
    chai: a.chai,
    targetWeightKg: a.targetWeightKg,
  };
}

function pickerInputFrom(a: OnboardingAnswers): PickerInput {
  return { gender: a.gender, goal: a.goal, days: a.days, level: a.level, split: a.split, adult: a.adultProgram };
}

function freshProgress(a: OnboardingAnswers, units: "kg" | "lb"): PlanProgress {
  return { engineProfile: engineProfileFrom(a, units), dayCursor: 0, startedISO: todayISO(), rev: 0 };
}

function swapsForProgress(progress: PlanProgress): Record<string, string> {
  if (progress.swapDayCursor != null && progress.swapDayCursor !== progress.dayCursor) return {};
  return progress.exerciseSwaps ?? {};
}

function withExerciseSwap(progress: PlanProgress, planSlug: string, alternateSlug: string): PlanProgress {
  const swaps = { ...swapsForProgress(progress) };
  if (alternateSlug === planSlug) delete swaps[planSlug];
  else swaps[planSlug] = alternateSlug;
  return {
    ...progress,
    exerciseSwaps: Object.keys(swaps).length ? swaps : undefined,
    swapDayCursor: progress.dayCursor,
  };
}

interface Actions {
  completeOnboarding(answers: OnboardingAnswers, seedDemo: boolean): void;
  switchPlan(planName: string): void;
  updateAnswers(patch: Partial<OnboardingAnswers>): void;
  setSettings(patch: Partial<Settings>): void;

  startRecording(): void;
  swapExercise(planSlug: string, alternateSlug: string): void;
  updateActiveSet(
    exIdx: number,
    setIdx: number,
    patch: { weightKg?: number | null; weightDisplay?: number | null; reps?: number | null; done?: boolean }
  ): void;
  addActiveSet(exIdx: number): void;
  rateExercise(exIdx: number, rating: number): void;
  discardRecording(): void;
  finishRecording(): WorkoutSession | null;
  recalibrateExercise(slug: string, weightKg: number, reps: number, rir?: number): boolean;

  closeWeeks(): void;
  setStreakPaused(paused: boolean): void;

  getMealPlan(dateISO: string): any;
  regenerateMealPlan(dateISO: string): void;
  applyMealSwap(dateISO: string, slotIdx: number, itemIdx: number, replacement: any): void;
  addMealItem(dateISO: string, slotIdx: number, foodId: number): void;
  removeMealItem(dateISO: string, slotIdx: number, itemIdx: number): void;
  logPlannedSlot(dateISO: string, slotIdx: number, itemIdx?: number): void;
  logCustomFood(dateISO: string, entry: any): void;
  removeMealLogEntry(dateISO: string, entryId: number): void;

  resetDemo(): void;
}

const initialState: AppState = {
  onboarded: false,
  answers: null,
  settings: { units: "kg", cardio: false, stretching: false, warmupSets: true },
  assignedPlanName: null,
  assignedRationale: null,
  activePlanName: null,
  planProgress: {},
  sessions: [],
  streak: null,
  activeSession: null,
  mealPlans: {},
  mealLogs: {},
  mealSeedSalt: 0,
  demoSeeded: false,
};

export const useStore = create<AppState & Actions>()(
  persist(
    (set, get) => ({
      ...initialState,

      completeOnboarding(answers, seedDemo) {
        const units = get().settings.units;
        const pick = pickPlan(pickerInputFrom(answers));
        const planName = pick.plan.name;
        const settings: Settings = {
          units,
          cardio: answers.cardio !== "none",
          stretching: answers.stretch,
          warmupSets: true,
        };

        let progress = freshProgress(answers, units);
        let sessions: WorkoutSession[] = [];
        let streak: StreakState = initialStreakState(answers.days, todayISO());

        if (seedDemo) {
          const seeded = seedDemoHistory(planName, progress.engineProfile, 4, answers.weightKg);
          sessions = seeded.sessions;
          progress = {
            engineProfile: seeded.engineProfile,
            dayCursor: seeded.dayCursor,
            startedISO: seeded.planStartISO,
            rev: seeded.dayCursor,
          };
          streak = closeElapsedWeeks(initialStreakState(answers.days, seeded.planStartISO), sessions);
        }

        set({
          onboarded: true,
          answers,
          settings,
          assignedPlanName: planName,
          assignedRationale: pick.rationale,
          activePlanName: planName,
          planProgress: { [planName]: progress },
          sessions,
          streak,
          demoSeeded: seedDemo,
        });
      },

      switchPlan(planName) {
        const { planProgress, answers, settings } = get();
        if (!answers) return;
        const progress = planProgress[planName] ?? freshProgress(answers, settings.units);
        set({
          activePlanName: planName,
          planProgress: { ...planProgress, [planName]: progress },
        });
      },

      updateAnswers(patch) {
        const answers = get().answers;
        if (!answers) return;
        set({ answers: { ...answers, ...patch } });
      },

      setSettings(patch) {
        set({ settings: { ...get().settings, ...patch } });
      },

      startRecording() {
        const { activePlanName, planProgress, settings, activeSession } = get();
        if (!activePlanName || activeSession) return;
        const plan = planByName(activePlanName);
        const progress = planProgress[activePlanName];
        const { day, dayIndex } = dayAtCursor(plan, progress.dayCursor);
        const swaps = swapsForProgress(progress);
        const rx = getPrescriptionWithSwaps(plan, dayIndex, profileForToday(progress), swaps, {
          exerciseLibrary: EXERCISE_LIBRARY,
          loadConfig: LOAD_CONFIG,
        });

        const exercises = buildActiveExercises(rx.sets, settings.warmupSets, planSlugMapFromSwaps(swaps));
        const scheduledWorkingSets = countScheduledWorkingSets(exercises);
        set({
          activeSession: {
            startedAt: Date.now(),
            planName: activePlanName,
            dayIndex,
            dayName: day.day,
            scheduledWorkingSets,
            exercises,
          },
        });
      },

      swapExercise(planSlug, alternateSlug) {
        const state = get();
        if (!state.activePlanName) return;
        const plan = planByName(state.activePlanName);
        const progress = state.planProgress[state.activePlanName];
        if (!progress) return;
        const { day, dayIndex } = dayAtCursor(plan, progress.dayCursor);
        const planEx = day.exercises.find((e) => e.slug === planSlug);
        if (!planEx) return;

        const nextProgress = withExerciseSwap(progress, planSlug, alternateSlug);
        const swaps = swapsForProgress(nextProgress);
        const rx = getPrescriptionWithSwaps(plan, dayIndex, profileForToday(nextProgress), swaps, {
          exerciseLibrary: EXERCISE_LIBRARY,
          loadConfig: LOAD_CONFIG,
        });
        const activeSlug = swaps[planSlug] ?? planSlug;
        const rxSets = rx.sets.filter((s) => s.slug === activeSlug);

        let activeSession = state.activeSession;
        if (activeSession && activeSession.dayIndex === dayIndex) {
          const exIdx = activeSession.exercises.findIndex((e) => (e.planSlug ?? e.slug) === planSlug);
          if (exIdx >= 0) {
            const rebuilt = buildActiveExercises(rxSets, state.settings.warmupSets, { [activeSlug]: planSlug })[0];
            if (rebuilt) {
              const exercises = [...activeSession.exercises];
              exercises[exIdx] = rebuilt;
              activeSession = {
                ...activeSession,
                exercises,
                scheduledWorkingSets: countScheduledWorkingSets(exercises),
              };
            }
          }
        }

        set({
          planProgress: { ...state.planProgress, [state.activePlanName]: nextProgress },
          activeSession,
        });
      },

      updateActiveSet(exIdx, setIdx, patch) {
        const s = get().activeSession;
        if (!s) return;
        const exercises = s.exercises.map((ex, i) =>
          i !== exIdx
            ? ex
            : { ...ex, sets: ex.sets.map((st, j) => (j !== setIdx ? st : { ...st, ...patch })) }
        );
        set({ activeSession: { ...s, exercises } });
      },

      addActiveSet(exIdx) {
        const s = get().activeSession;
        if (!s) return;
        const exercises = s.exercises.map((ex, i) => {
          if (i !== exIdx) return ex;
          const last = ex.sets[ex.sets.length - 1];
          return {
            ...ex,
            sets: [...ex.sets, { ...last, isWarmup: false, done: false }],
          };
        });
        set({ activeSession: { ...s, exercises } });
      },

      rateExercise(exIdx, rating) {
        const s = get().activeSession;
        if (!s) return;
        const exercises = s.exercises.map((ex, i) =>
          i !== exIdx ? ex : { ...ex, rating: ex.rating === rating ? undefined : rating }
        );
        set({ activeSession: { ...s, exercises } });
      },

      discardRecording() {
        set({ activeSession: null });
      },

      finishRecording() {
        const state = get();
        const s = state.activeSession;
        if (!s || !state.answers) return null;
        const plan = planByName(s.planName);
        const progress = state.planProgress[s.planName];
        const durationSec = Math.max(1, Math.round((Date.now() - s.startedAt) / 1000));

        const logged: LoggedSet[] = [];
        let cardioMin = 0;
        for (const ex of s.exercises) {
          for (const st of ex.sets) {
            if (ex.loadMode === "duration") {
              if (st.done) {
                cardioMin += 12;
                logged.push({ slug: ex.slug, name: ex.name, weightKg: null, reps: null, isWarmup: false });
              }
              continue;
            }
            if (!st.done) continue;
            logged.push({
              slug: ex.slug,
              name: ex.name,
              weightKg: st.weightKg ?? 0,
              reps: st.reps ?? 0,
              isWarmup: st.isWarmup,
              isBackoff: st.isBackoff,
              isPR: st.isPR,
              targetReps: st.targetReps,
            });
          }
        }

        // Progress the engine per exercise on its logged working sets.
        // Difficulty ratings (1 easy … 5 too hard) map to RIR on the logged
        // sets; the RIR-aware e1RM update and per-model stall/deload logic
        // handle autoregulation at the extremes natively (no app-side nudge).
        const RATING_RIR: Record<number, number> = { 1: 4, 2: 3, 3: 2, 4: 1, 5: 0 };
        const ratings: Record<string, number> = {};
        for (const ex of s.exercises) if (ex.rating) ratings[ex.slug] = ex.rating;

        const engineProfile: EngineUserProfile = JSON.parse(JSON.stringify(progress.engineProfile));
        const { day } = dayAtCursor(plan, progress.dayCursor);
        const swaps = swapsForProgress(progress);
        let prCount = 0;
        let progressed = false;
        for (const ex of day.exercises) {
          if (ex.loadMode === "duration") continue;
          const activeEx = swaps[ex.slug] ? exerciseWithAlternate(ex, swaps[ex.slug]) : ex;
          const rating = ratings[activeEx.slug];
          const exSets = logged
            .filter((l) => l.slug === activeEx.slug && !l.isWarmup && l.weightKg !== null)
            .map((l) => ({
              weightKg: l.weightKg as number,
              reps: l.reps ?? 0,
              rir: rating ? RATING_RIR[rating] : undefined,
              isBackoff: l.isBackoff,
              isPR: l.isPR,
              targetReps: l.targetReps,
            }));
          if (!exSets.length) continue;
          const { change } = applyProgression(plan, activeEx, exSets, engineProfile, {
            exerciseLibrary: EXERCISE_LIBRARY,
          });
          progressed = true;
          if (/increment|bigJump|smallJump|TM-bump|addWeight/.test(change.action)) prCount++;
        }

        const working = logged.filter((l) => !l.isWarmup && l.weightKg !== null);
        const { volumeKg, hasBodyweightWork } = totalVolume(logged);
        const session: WorkoutSession = {
          id: `s-${Date.now()}`,
          dateISO: todayISO(),
          startedAt: s.startedAt,
          durationSec,
          planName: s.planName,
          dayName: s.dayName,
          dayIndex: s.dayIndex,
          sets: logged,
          scheduledWorkingSets: s.scheduledWorkingSets,
          ratings,
          credited: isCredited({
            workingSetCount: working.length,
            scheduledWorkingSets: s.scheduledWorkingSets,
            durationSec,
          }),
          kcalEst: estimateKcal({
            minutes: durationSec / 60,
            bodyweightKg: state.answers.weightKg,
            workingSets: working,
          }),
          volumeKg,
          hasBodyweightWork,
          prCount,
          cardioMinutes: cardioMin,
        };

        set({
          sessions: [...state.sessions, session],
          activeSession: null,
          planProgress: {
            ...state.planProgress,
            [s.planName]: {
              ...progress,
              engineProfile,
              dayCursor: progressed ? progress.dayCursor + 1 : progress.dayCursor,
              rev: progress.rev + 1,
              exerciseSwaps: undefined,
              swapDayCursor: undefined,
            },
          },
        });
        return session;
      },

      recalibrateExercise(slug, weightKg, reps, rir) {
        const state = get();
        if (!state.activePlanName) return false;
        const progress = state.planProgress[state.activePlanName];
        if (!progress) return false;
        if (!(weightKg > 0) || !(reps >= 1)) return false;
        const engineProfile: EngineUserProfile = JSON.parse(JSON.stringify(progress.engineProfile));
        const next = recalibrateLift(engineProfile, slug, weightKg, reps, rir);
        if (!next?.ok) return false;
        set({
          planProgress: {
            ...state.planProgress,
            [state.activePlanName]: {
              ...progress,
              engineProfile: next.profile as EngineUserProfile,
              rev: progress.rev + 1,
            },
          },
        });
        return true;
      },

      closeWeeks() {
        const { streak, sessions } = get();
        if (!streak) return;
        const next = closeElapsedWeeks(streak, sessions);
        if (next !== streak) set({ streak: next });
      },

      setStreakPaused(paused) {
        const streak = get().streak;
        if (streak) set({ streak: { ...streak, paused } });
      },

      getMealPlan(dateISO) {
        const { mealPlans, answers, mealSeedSalt } = get();
        if (mealPlans[dateISO]) return mealPlans[dateISO];
        if (!answers) return null;
        // Yesterday's items feed cross-day variety.
        const prev = Object.keys(mealPlans).sort().pop();
        const recentItemUse: Record<number, number> = {};
        if (prev && mealPlans[prev]) {
          for (const slot of mealPlans[prev].slots) for (const it of slot.items) recentItemUse[it.item.id] = 1;
        }
        const plan = mealEngine.generateDayPlan(mealProfileFrom(answers), {
          date: dateISO,
          seedSalt: mealSeedSalt,
          recentItemUse,
        });
        // Keep only the last 14 day-plans.
        const keys = Object.keys(mealPlans).sort();
        const pruned = { ...mealPlans };
        while (keys.length > 13) delete pruned[keys.shift()!];
        set({ mealPlans: { ...pruned, [dateISO]: plan } });
        return plan;
      },

      regenerateMealPlan(dateISO) {
        const { answers, mealSeedSalt, mealPlans } = get();
        if (!answers) return;
        const salt = mealSeedSalt + 1;
        const plan = mealEngine.generateDayPlan(mealProfileFrom(answers), { date: dateISO, seedSalt: salt });
        set({ mealSeedSalt: salt, mealPlans: { ...mealPlans, [dateISO]: plan } });
      },

      applyMealSwap(dateISO, slotIdx, itemIdx, replacement) {
        const { mealPlans } = get();
        const plan = mealPlans[dateISO];
        if (!plan) return;
        const next = JSON.parse(JSON.stringify(plan));
        mealEngine.applySwap(next, slotIdx, itemIdx, replacement);
        set({ mealPlans: { ...mealPlans, [dateISO]: next } });
      },

      addMealItem(dateISO, slotIdx, foodId) {
        const { mealPlans } = get();
        const plan = mealPlans[dateISO];
        if (!plan) return;
        const next = JSON.parse(JSON.stringify(plan));
        mealEngine.addItem(next, slotIdx, foodId);
        set({ mealPlans: { ...mealPlans, [dateISO]: next } });
      },

      removeMealItem(dateISO, slotIdx, itemIdx) {
        const { mealPlans } = get();
        const plan = mealPlans[dateISO];
        if (!plan) return;
        const next = JSON.parse(JSON.stringify(plan));
        mealEngine.removeItem(next, slotIdx, itemIdx);
        set({ mealPlans: { ...mealPlans, [dateISO]: next } });
      },

      logPlannedSlot(dateISO, slotIdx, itemIdx) {
        const { mealLogs, mealPlans } = get();
        const plan = mealPlans[dateISO];
        if (!plan) return;
        const log: MealDayLog = mealLogs[dateISO]
          ? JSON.parse(JSON.stringify(mealLogs[dateISO]))
          : mealEngine.createDayLog(dateISO);
        if (itemIdx != null) {
          mealEngine.logPlanned(log, plan, slotIdx, itemIdx);
        } else {
          // Whole-slot log: skip items already logged individually.
          const already = new Set(
            log.entries.filter((e) => e.slot === slotIdx && e.itemId != null).map((e) => e.itemId)
          );
          plan.slots[slotIdx].items.forEach((it: any, i: number) => {
            if (!already.has(it.item.id)) mealEngine.logPlanned(log, plan, slotIdx, i);
          });
        }
        set({ mealLogs: { ...mealLogs, [dateISO]: log } });
      },

      logCustomFood(dateISO, entry) {
        const { mealLogs } = get();
        const log: MealDayLog = mealLogs[dateISO]
          ? JSON.parse(JSON.stringify(mealLogs[dateISO]))
          : mealEngine.createDayLog(dateISO);
        mealEngine.logFood(log, entry);
        set({ mealLogs: { ...mealLogs, [dateISO]: log } });
      },

      removeMealLogEntry(dateISO, entryId) {
        const { mealLogs } = get();
        if (!mealLogs[dateISO]) return;
        const log: MealDayLog = JSON.parse(JSON.stringify(mealLogs[dateISO]));
        mealEngine.removeLogEntry(log, entryId);
        set({ mealLogs: { ...mealLogs, [dateISO]: log } });
      },

      resetDemo() {
        // Full wipe: back to a first-launch state so onboarding runs from the top.
        set({ ...initialState });
        require("./social").useSocialStore.getState().reset();
      },
    }),
    {
      name: "gym-app-v1",
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
    }
  )
);

/** Today's prescription for the active plan (memoize on rev in components). */
export function prescriptionForActivePlan(state: AppState) {
  if (!state.activePlanName) return null;
  const plan = planByName(state.activePlanName);
  const progress = state.planProgress[state.activePlanName];
  if (!progress) return null;
  const { day, dayIndex } = dayAtCursor(plan, progress.dayCursor);
  const swaps = swapsForProgress(progress);
  const rx = getPrescriptionWithSwaps(plan, dayIndex, profileForToday(progress), swaps, {
    exerciseLibrary: EXERCISE_LIBRARY,
    loadConfig: LOAD_CONFIG,
  });
  return { plan, progress, day, dayIndex, rx, swaps };
}

export function rationaleForPlan(state: AppState, planName: string): string {
  if (!state.answers) return "";
  if (planName === state.assignedPlanName && state.assignedRationale) return state.assignedRationale;
  const meta = require("@/engines/plan-picker").PLAN_META.find((p: any) => p.name === planName);
  return meta ? fitSummary(meta, pickerInputFrom(state.answers)) : "";
}
