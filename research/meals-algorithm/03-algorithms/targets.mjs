/**
 * targets.mjs — daily calorie & macro targets (BMR → TDEE → goal adjust).
 *
 * Carried over from v1 (which the audit found reliable) with ONE addition:
 * a fiber target (14 g / 1000 kcal). Math: Mifflin-St Jeor BMR, conservative
 * activity factor, ISSN-aligned protein, safety floors/caps.
 */
import { clamp, round } from './engine-core.mjs';

const ACTIVITY_BASE = { sedentary: 1.2, light: 1.35, active: 1.5 };
const CARDIO_BUMP = { none: 0, '2x': 0.025, '3x': 0.04 };

export const GOAL_CONFIG = {
  reduce: { mode: 'cut', adj: { relaxed: -0.12, standard: -0.20, aggressive: -0.25 }, proteinGkg: 2.0, label: 'Weight loss' },
  lean: { mode: 'cut', adj: { relaxed: -0.10, standard: -0.15, aggressive: -0.20 }, proteinGkg: 2.2, label: 'Get lean' },
  fitness: { mode: 'maintain', adj: { relaxed: 0, standard: 0, aggressive: 0 }, proteinGkg: 1.6, label: 'General fitness' },
  muscle: { mode: 'bulk', adj: { relaxed: 0.08, standard: 0.12, aggressive: 0.18 }, proteinGkg: 1.8, label: 'Muscle gain' },
  stronger: { mode: 'bulk', adj: { relaxed: 0.05, standard: 0.08, aggressive: 0.12 }, proteinGkg: 1.8, label: 'Strength' },
  powerlifting: { mode: 'bulk', adj: { relaxed: 0.05, standard: 0.10, aggressive: 0.15 }, proteinGkg: 1.8, label: 'Powerlifting' },
};

const DEFAULTS = {
  gender: 'male', age: 25, weightKg: 70, heightCm: null, goal: 'fitness',
  trainingDays: 3, cardio: 'none', activity: 'sedentary', mealsPerDay: '3+1',
  dietExclusions: [], dislikedFoodIds: [], pace: 'standard', chai: true,
  targetWeightKg: null, userId: 'user',
};

export function normalizeProfile(p) {
  const prof = Object.assign({}, DEFAULTS, p || {});
  prof.age = clamp(Number(prof.age) || DEFAULTS.age, 13, 90);
  prof.weightKg = clamp(Number(prof.weightKg) || DEFAULTS.weightKg, 30, 250);
  if (!prof.heightCm) prof.heightCm = prof.gender === 'female' ? 157 : 170;
  prof.heightCm = clamp(Number(prof.heightCm), 120, 220);
  prof.trainingDays = clamp(parseInt(prof.trainingDays, 10) || 3, 0, 7);
  if (!GOAL_CONFIG[prof.goal]) prof.goal = 'fitness';
  if (!ACTIVITY_BASE[prof.activity]) prof.activity = 'sedentary';
  if (!(prof.pace in GOAL_CONFIG[prof.goal].adj)) prof.pace = 'standard';
  prof.dietExclusions = (prof.dietExclusions || []).map(s => String(s).toLowerCase());
  prof.dislikedFoodIds = prof.dislikedFoodIds || [];
  return prof;
}

export function mifflinStJeor(gender, weightKg, heightCm, age) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (gender === 'female' ? -161 : 5);
}

export function activityFactor(activity, trainingDays, cardio) {
  const base = ACTIVITY_BASE[activity] || 1.2;
  return clamp(base + 0.035 * (trainingDays || 0) + (CARDIO_BUMP[cardio] || 0), 1.2, 1.9);
}

export function computeTargets(rawProfile) {
  const p = normalizeProfile(rawProfile);
  const cfg = GOAL_CONFIG[p.goal];
  const bmr = mifflinStJeor(p.gender, p.weightKg, p.heightCm, p.age);
  const af = activityFactor(p.activity, p.trainingDays, p.cardio);
  const tdee = bmr * af;

  let adjPct = cfg.adj[p.pace];
  if (p.targetWeightKg) {
    if (p.targetWeightKg < p.weightKg - 1 && adjPct >= 0) adjPct = -0.15;
    if (p.targetWeightKg > p.weightKg + 1 && adjPct <= 0) adjPct = 0.10;
  }
  let kcal = tdee * (1 + adjPct);

  const floor = p.gender === 'female' ? 1200 : 1500;
  kcal = Math.max(kcal, floor);
  kcal = Math.max(kcal, tdee * 0.75);
  kcal = Math.min(kcal, tdee * 1.25);

  const proteinBasis = (cfg.mode === 'cut' && p.targetWeightKg && p.targetWeightKg < p.weightKg)
    ? (p.targetWeightKg + p.weightKg) / 2 : p.weightKg;
  let protein_g = cfg.proteinGkg * proteinBasis;
  protein_g = Math.min(protein_g, (kcal * 0.35) / 4);
  protein_g = Math.max(protein_g, 0.8 * p.weightKg);

  const fatPct = cfg.mode === 'maintain' ? 0.28 : 0.25;
  const fat_g = Math.max((kcal * fatPct) / 9, 0.5 * p.weightKg);
  const carbs_g = Math.max((kcal - protein_g * 4 - fat_g * 9) / 4, 50);

  const realKcalAdj = kcal - tdee;
  const expectedWeeklyChangeKg = (realKcalAdj * 7) / 7700;
  let etaWeeks = null;
  if (p.targetWeightKg && Math.abs(expectedWeeklyChangeKg) > 0.01) {
    const delta = p.targetWeightKg - p.weightKg;
    if ((delta < 0) === (expectedWeeklyChangeKg < 0)) etaWeeks = Math.ceil(Math.abs(delta / expectedWeeklyChangeKg));
  }

  return {
    profile: p,
    goalMode: cfg.mode, goalLabel: cfg.label,
    bmr: Math.round(bmr), activityFactor: round(af, 3), tdee: Math.round(tdee),
    kcal: Math.round(kcal),
    protein_g: Math.round(protein_g),
    carbs_g: Math.round(carbs_g),
    fat_g: Math.round(fat_g),
    fiber_g: Math.round(14 * (kcal / 1000)),        // IOM: 14 g / 1000 kcal
    waterMl: Math.round((35 * p.weightKg + (p.trainingDays >= 4 ? 350 : 0)) / 50) * 50,
    adjPct: round(adjPct * 100, 1),
    expectedWeeklyChangeKg: round(expectedWeeklyChangeKg, 2),
    etaWeeks,
    rationale: [
      'BMR (Mifflin-St Jeor): ' + Math.round(bmr) + ' kcal',
      'TDEE = BMR x ' + round(af, 2) + ' activity = ' + Math.round(tdee) + ' kcal',
      cfg.label + ' -> ' + (adjPct >= 0 ? '+' : '') + round(adjPct * 100) + '% = ' + Math.round(kcal) + ' kcal/day',
      'Protein ' + round(cfg.proteinGkg, 1) + ' g/kg = ' + Math.round(protein_g) + ' g, fat ' + Math.round(fatPct * 100) + '% kcal = ' + Math.round(fat_g) + ' g, carbs = ' + Math.round(carbs_g) + ' g, fiber ' + Math.round(14 * (kcal / 1000)) + ' g',
    ],
  };
}
