/**
 * repro-sweep.mjs — reproduces the v1 realism loopholes documented in
 * engine-audit.md. Runs against the FROZEN v1 engine in ../../../temp-meals-engine.
 *
 *   node 01-source-audit/repro-sweep.mjs
 *
 * It intentionally imports the old engine so the numbers in the audit stay
 * verifiable. The v2 engine (03-algorithms/) must drive every count below to ~0;
 * engine.test.mjs enforces that.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const engDir = path.resolve(here, '../../../temp-meals-engine');
const MealEngine = require(path.join(engDir, 'meal-engine.js'));
const DB = require(path.join(engDir, 'pakistani_food_db.js'));
const engine = MealEngine.createEngine(DB);

const genders = ['male', 'female'];
const goals = ['reduce', 'lean', 'fitness', 'muscle', 'stronger', 'powerlifting'];
const paces = ['relaxed', 'standard', 'aggressive'];
const meals = ['3', '3+1', '3+2', '2', 'ramadan'];
const acts = ['sedentary', 'light', 'active'];

const STAPLE = /roti|chapati|naan|paratha|puri|kulcha/i;
const stat = { staple4: 0, staple3: 0, halfCounts: 0, riceCups: 0, bigSitting: 0, dupMain: 0, proteinMiss: 0, kcalMiss: 0 };
let N = 0;

for (const g of genders) for (const goal of goals) for (const pace of paces)
for (const m of meals) for (const act of acts) for (let w = 48; w <= 105; w += 19) {
  const p = { userId: `u${w}${act}`, gender: g, age: 27, weightKg: w, heightCm: g === 'female' ? 160 : 174,
    goal, pace, trainingDays: 4, cardio: 'none', activity: act, mealsPerDay: m, dietExclusions: [], chai: true };
  let plan; try { plan = engine.generateDayPlan(p, { date: '2026-07-07' }); } catch { continue; }
  N++;
  if (plan.totals.protein_g < plan.targets.protein_g * 0.8) stat.proteinMiss++;
  if (Math.abs(plan.totals.kcal - plan.targets.kcal) > plan.targets.kcal * 0.12) stat.kcalMiss++;
  const dayMain = {};
  for (const s of plan.slots) {
    let grams = 0;
    for (const it of s.items) {
      grams += (it.item.serving_g || 0) * it.portions;
      if (STAPLE.test(it.item.name)) { if (it.portions >= 4) stat.staple4++; else if (it.portions >= 3) stat.staple3++; }
      if (it.item.category === 'Rice' && /rice/i.test(it.item.name) && it.portions >= 2.5) stat.riceCups++;
      if (it.portions % 1 !== 0 && it.portions >= 2.5) stat.halfCounts++;
      if (it.role === 'main' || it.role === 'complete') dayMain[it.item.id] = (dayMain[it.item.id] || 0) + 1;
    }
    if (grams > 1050) stat.bigSitting++;
  }
  for (const c of Object.values(dayMain)) if (c >= 2) stat.dupMain++;
}

console.log(`Profiles tested: ${N}\n`);
for (const [k, v] of Object.entries(stat)) {
  console.log(`  ${k.padEnd(12)} ${String(v).padStart(5)}  (${(100 * v / N).toFixed(1)}%)`);
}
console.log('\nExpected on v1: staple4 ~22%, staple3 ~17%, halfCounts ~44%, riceCups ~14%.');
console.log('Goal for v2: every realism counter at 0 (protein/kcal misses stay ~0).');
