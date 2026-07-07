/**
 * Meal-engine singleton + profile adapter from onboarding answers.
 * The engine itself lives in meal-engine/ (v2 research deliverable).
 */
// @ts-ignore — plain-JS engine, ported verbatim from temp-meals-engine
import { createEngine } from "./meal-engine";
import type { Goal } from "./plan-picker";

const foodDb = require("../data/food-db.json");

export const mealEngine = createEngine(foodDb);

export interface MealProfile {
  userId: string;
  gender: "male" | "female";
  age: number;
  weightKg: number;
  heightCm: number | null;
  goal: Goal;
  trainingDays: number;
  cardio: "none" | "2x" | "3x";
  activity: "sedentary" | "light" | "active";
  mealsPerDay: "3" | "3+1" | "3+2" | "2" | "ramadan";
  dietExclusions: string[];
  dislikedFoodIds: number[];
  pace: "relaxed" | "standard" | "aggressive";
  chai: boolean;
  targetWeightKg: number | null;
}

/** Realistic serving envelope for one food — caps portions per sitting/meal. */
export interface PortionEnvelope {
  unit: string;
  typical: number;
  max: number;
  bfMax: number;
  step: number;
}

export interface FoodItem {
  id: number;
  name: string;
  category: string;
  meal_times: string[];
  serving: string;
  serving_g: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  protein_source: string;
  portion: PortionEnvelope;
  tags: string[];
}

export const ALL_FOODS: FoodItem[] = mealEngine.db.items;

export const FOOD_CATEGORIES: string[] = [...new Set(ALL_FOODS.map((i) => i.category))];
