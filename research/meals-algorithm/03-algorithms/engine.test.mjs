/**
 * engine.test.mjs — node --test suite for meal engine v2.
 *
 *   node --test          (from this folder)
 *
 * The suite is the spec. Its core is a REALISM SWEEP that fails if any plan
 * reintroduces a v1 loophole (staple over its cap, oversized sitting, duplicate
 * main, fractional discrete food) or drifts off the calorie/protein target.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createEngine } from './index.mjs';
import { portionEnvelope, sittingMass, maxSittingGrams } from './engine-core.mjs';

const require = createRequire(import.meta.url);
const DB = require('./food-db.v2.json');
const engine = createEngine(DB);
// Chapati-type flatbreads: the "<=3 per meal, <=2 at breakfast" realism rule.
// (Bread slices and puri are small and governed by their own envelope max.)
const FLATBREAD = new Set(['roti', 'paratha', 'naan', 'kulcha']);

// ---------------------------------------------------------------- DB integrity
test('food DB v2: every item has portion{} + fiber, macros Atwater-consistent', () => {
  assert.ok(DB.items.length >= 180, 'expected 180+ foods');
  for (const it of DB.items) {
    assert.ok(it.portion && it.portion.max > 0 && it.portion.step > 0, `portion block missing: ${it.name}`);
    assert.ok(it.portion.bfMax <= it.portion.max, `bfMax>max: ${it.name}`);
    assert.ok(typeof it.fiber_g === 'number', `fiber missing: ${it.name}`);
    // DB defines kcal by standard Atwater (4/4/9); allow 15% prep variance.
    const atwater = 4 * it.protein_g + 4 * it.carbs_g + 9 * it.fat_g;
    if (it.kcal > 40) assert.ok(Math.abs(atwater - it.kcal) / it.kcal <= 0.15, `Atwater off: ${it.name}`);
  }
});

// ---------------------------------------------------------------- targets math
test('computeTargets: BMR/TDEE/protein/fiber sane and floors respected', () => {
  const t = engine.computeTargets({ gender: 'male', age: 30, weightKg: 80, heightCm: 178, goal: 'muscle', pace: 'standard', trainingDays: 4 });
  assert.ok(t.bmr > 1400 && t.bmr < 2100, 'BMR range');
  assert.ok(t.tdee > t.bmr, 'TDEE > BMR');
  assert.ok(t.protein_g >= 1.6 * 80 - 5 && t.protein_g <= 2.2 * 80 + 5, 'protein g/kg range');
  assert.equal(t.fiber_g, Math.round(14 * t.kcal / 1000), 'fiber = 14g/1000kcal');
  const macroKcal = t.protein_g * 4 + t.carbs_g * 4 + t.fat_g * 9;
  assert.ok(Math.abs(macroKcal - t.kcal) / t.kcal < 0.06, 'macros reconcile to kcal');
  const fFloor = engine.computeTargets({ gender: 'female', age: 25, weightKg: 45, heightCm: 150, goal: 'reduce', pace: 'aggressive', trainingDays: 2 });
  assert.ok(fFloor.kcal >= 1200, 'female calorie floor');
});

// ---------------------------------------------------------------- REALISM SWEEP
test('realism sweep: no loopholes, targets met across a profile grid', () => {
  const genders = ['male', 'female'];
  const goals = ['reduce', 'lean', 'fitness', 'muscle', 'stronger', 'powerlifting'];
  const meals = ['3', '3+1', '3+2', '2', 'ramadan'];
  const paces = ['relaxed', 'aggressive'];
  const weights = [52, 72, 95];
  let n = 0;
  for (const gender of genders) for (const goal of goals) for (const mealsPerDay of meals)
  for (const pace of paces) for (const weightKg of weights) {
    const profile = { userId: `sweep-${gender}-${weightKg}`, gender, age: 28, weightKg,
      heightCm: gender === 'female' ? 160 : 175, goal, pace, trainingDays: 5, cardio: 'none',
      activity: 'light', mealsPerDay, dietExclusions: [], chai: true };
    const plan = engine.generateDayPlan(profile, { date: '2026-07-07' });
    n++;
    const label = `${gender}/${goal}/${mealsPerDay}/${weightKg}kg`;

    // targets
    const kcalPct = 100 * plan.totals.kcal / plan.targets.kcal;
    assert.ok(kcalPct >= 88 && kcalPct <= 120, `kcal off (${kcalPct.toFixed(0)}%) ${label}`);
    assert.ok(plan.totals.protein_g >= plan.targets.protein_g * 0.85, `protein short ${label}`);

    // realism
    const dayMain = {};
    for (const s of plan.slots) {
      let mass = 0;
      for (const it of s.items) {
        mass += sittingMass(it.item, it.portions);
        const env = portionEnvelope(it.item, s);
        assert.ok(it.portions <= env.max + 1e-9, `portion over envelope: ${it.portions}x ${it.item.name} @${s.name} ${label}`);
        if (FLATBREAD.has(it.item.portion.unit)) {
          assert.ok(it.portions <= 3 + 1e-9, `flatbread > 3: ${it.portions}x ${it.item.name} ${label}`);
          if (s.mealTime === 'breakfast') assert.ok(it.portions <= 2 + 1e-9, `breakfast flatbread > 2: ${it.portions}x ${it.item.name} ${label}`);
        }
        if (env.step === 1) assert.ok(it.portions % 1 === 0, `discrete food fractional: ${it.portions}x ${it.item.name} ${label}`);
        if (it.role === 'main' || it.role === 'complete') dayMain[it.item.id] = (dayMain[it.item.id] || 0) + 1;
      }
      const cap = maxSittingGrams(profile, plan.goalMode, s.share || 0.15);
      assert.ok(mass <= cap + 40, `sitting mass ${Math.round(mass)}g > cap ${Math.round(cap)}g @${s.name} ${label}`);
    }
    for (const [id, c] of Object.entries(dayMain)) assert.ok(c < 2, `duplicate main id=${id} ${label}`);
  }
  assert.ok(n >= 300, `sweep ran ${n} profiles`);
});

// ------------------------------------------------------------ specific reported bug
test('the reported bug is gone: no 4-roti breakfast', () => {
  const p = { userId: 'demo', gender: 'male', age: 30, weightKg: 86, heightCm: 175, goal: 'reduce',
    pace: 'relaxed', trainingDays: 3, cardio: 'none', activity: 'light', mealsPerDay: '3', dietExclusions: [], chai: true };
  for (let salt = 0; salt < 40; salt++) {
    const plan = engine.generateDayPlan(p, { date: '2026-07-07', seedSalt: salt });
    const bfast = plan.slots[0];
    for (const it of bfast.items) {
      if (FLATBREAD.has(it.item.portion.unit)) assert.ok(it.portions <= 2 + 1e-9, `breakfast flatbread ${it.portions}x ${it.item.name} (salt ${salt})`);
    }
  }
});

// ---------------------------------------------------------------- exclusions / veg
test('dietary exclusions respected in suggestions', () => {
  const noBeef = engine.generateDayPlan({ userId: 'nb', gender: 'male', weightKg: 75, heightCm: 175, goal: 'muscle', mealsPerDay: '3+1', dietExclusions: ['beef', 'mutton'] }, { date: '2026-07-07' });
  for (const s of noBeef.slots) for (const it of s.items) assert.ok(!['beef', 'mutton'].includes(it.item.protein_source), `excluded meat surfaced: ${it.item.name}`);

  const veg = engine.generateDayPlan({ userId: 'veg', gender: 'female', weightKg: 60, heightCm: 162, goal: 'lean', mealsPerDay: '3', dietExclusions: ['beef', 'mutton', 'chicken', 'fish'] }, { date: '2026-07-07' });
  for (const s of veg.slots) for (const it of s.items) assert.ok(!['beef', 'mutton', 'chicken', 'fish'].includes(it.item.protein_source), `meat in veg plan: ${it.item.name}`);
  assert.ok(veg.totals.protein_g > 0.8 * 60, 'veg plan still hits reasonable protein');
});

// ---------------------------------------------------------------- Ramadan
test('Ramadan: iftar is a small ritual; day still hits target', () => {
  const plan = engine.generateDayPlan({ userId: 'r', gender: 'male', weightKg: 80, heightCm: 176, goal: 'fitness', mealsPerDay: 'ramadan' }, { date: '2026-07-07' });
  const names = plan.slots.map(s => s.name);
  assert.ok(names.includes('Iftar') && names.includes('Suhoor'), 'has Iftar + Suhoor');
  const iftar = plan.slots.find(s => s.ramadan === 'iftar');
  assert.ok(iftar.items.length <= 3, 'iftar is small');
  const kcalPct = 100 * plan.totals.kcal / plan.targets.kcal;
  assert.ok(kcalPct >= 88, `ramadan kcal ${kcalPct.toFixed(0)}%`);
});

// ---------------------------------------------------------------- swap / setPortions
test('swap and manual portions respect the realistic envelope', () => {
  const p = { userId: 's', gender: 'male', weightKg: 78, heightCm: 175, goal: 'muscle', mealsPerDay: '3+1' };
  const plan = engine.generateDayPlan(p, { date: '2026-07-07' });
  const opts = engine.swapOptions(p, plan, 1, 0, 6);
  for (const o of opts) {
    const env = portionEnvelope(o.item, plan.slots[1]);
    assert.ok(o.portions <= env.max + 1e-9, `swap portion over cap: ${o.portions}x ${o.item.name}`);
  }
  engine.setPortions(plan, 1, 0, 99);          // absurd request
  const it0 = plan.slots[1].items[0];
  assert.ok(it0.portions <= portionEnvelope(it0.item, plan.slots[1]).max + 1e-9, 'setPortions clamps to envelope');
});

// ---------------------------------------------------------------- logging / summary
test('logging + daySummary + suggestForRemaining', () => {
  const p = { userId: 'l', gender: 'male', weightKg: 80, heightCm: 178, goal: 'fitness', mealsPerDay: '3' };
  const targets = engine.computeTargets(p);
  const plan = engine.generateDayPlan(p, { date: '2026-07-07', targets });
  const log = engine.createDayLog('2026-07-07');
  engine.logPlanned(log, plan, 0);
  engine.logFood(log, { name: 'Ghar ka salan', kcal: 350, protein_g: 20, carbs_g: 15, fat_g: 20 });
  const sum = engine.daySummary(targets, log);
  assert.ok(sum.kcal.consumed > 0 && sum.protein.consumed > 0, 'summary accumulates');
  assert.ok('fiber' in sum, 'summary includes fiber');
  const s = engine.suggestForRemaining(p, targets, log, 5, 'dinner');
  for (const x of s.suggestions) assert.ok(x.macros.kcal <= s.remaining.kcal * 1.16, 'suggestion fits remaining');
});

// ---------------------------------------------------------------- weigh-in adjust
test('adjustFromWeighIns nudges within safety rails', () => {
  const p = { userId: 'w', gender: 'male', weightKg: 90, heightCm: 180, goal: 'reduce', pace: 'standard', trainingDays: 4 };
  const base = [
    { date: '2026-06-01', weightKg: 90 }, { date: '2026-06-08', weightKg: 89.9 },
    { date: '2026-06-15', weightKg: 89.8 }, { date: '2026-06-22', weightKg: 89.8 },
  ];
  const r = engine.adjustFromWeighIns(p, base);
  assert.ok(typeof r.adjusted === 'boolean', 'returns result');
  if (r.adjusted) assert.ok(r.targets.kcal >= 1500, 'stays above male floor');
});

// ---------------------------------------------------------------- search
test('searchFoods is Roman-Urdu tolerant', () => {
  assert.ok(engine.searchFoods('anda').some(i => /egg|anda|omelette/i.test(i.name)), 'anda -> egg');
  assert.ok(engine.searchFoods('chawal').some(i => /rice/i.test(i.name)), 'chawal -> rice');
  assert.ok(engine.searchFoods('daal').some(i => /daal/i.test(i.name)), 'daal found');
});
