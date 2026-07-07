/**
 * index.mjs — meal engine v2 entry point.
 *
 * createEngine(db) returns the SAME `engine.*` API surface as v1 (so the app's
 * src/engines/meal.ts needs no call-site changes), now backed by the realistic
 * portion model. All functions are pure; safe client- or server-side.
 *
 *   import { createEngine } from './index.mjs';
 *   const engine = createEngine(FOOD_DB_V2);          // parsed food-db.v2.json
 *   const targets = engine.computeTargets(profile);
 *   const plan    = engine.generateDayPlan(profile, { date: '2026-07-07' });
 */
import { annotateDb, classifyRole, normTxt } from './engine-core.mjs';
import { computeTargets, normalizeProfile, mifflinStJeor, activityFactor, GOAL_CONFIG } from './targets.mjs';
import { generateDayPlan, generateWeekPlan, MEAL_PATTERNS } from './planner.mjs';
import {
  swapOptions, applySwap, setPortions, createDayLog, logFood, logPlanned,
  removeLogEntry, daySummary, suggestForRemaining, adjustFromWeighIns, searchFoods,
} from './interactions.mjs';

export const version = '2.0.0';

export function createEngine(db) {
  if (!db || !db.items || !db.items.length) {
    throw new Error('MealEngine: pass the food DB (food-db.v2.json contents)');
  }
  const engineDb = annotateDb(db);

  return {
    db: engineDb,
    version,
    computeTargets,
    generateDayPlan: (profile, opts) => generateDayPlan(engineDb, profile, opts),
    generateWeekPlan: (profile, opts) => generateWeekPlan(engineDb, profile, opts),
    swapOptions: (profile, plan, si, ii, n) => swapOptions(engineDb, profile, plan, si, ii, n),
    applySwap,
    setPortions,
    createDayLog,
    logFood: (log, entry) => logFood(engineDb, log, entry),
    logPlanned: (log, plan, si, ii, po) => logPlanned(engineDb, log, plan, si, ii, po),
    removeLogEntry,
    daySummary,
    suggestForRemaining: (profile, targets, log, n, mealTime) => suggestForRemaining(engineDb, profile, targets, log, n, mealTime),
    adjustFromWeighIns,
    searchFoods: (q, n) => searchFoods(engineDb, q, n),
    _internals: { mifflinStJeor, activityFactor, classifyRole, normalizeProfile, normTxt, MEAL_PATTERNS, GOAL_CONFIG },
  };
}

export default { createEngine, version };
