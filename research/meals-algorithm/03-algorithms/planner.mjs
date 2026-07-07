/**
 * planner.mjs — day / week plan generation with the v2 realism model.
 *
 * The important change vs v1 is in buildSlot + fillGaps: portions are fitted
 * inside each food's realistic envelope (roti <= 3, <= 2 at breakfast; rice
 * <= 2 cups; egg <= 4) and a per-sitting satiety mass cap. Calories that don't
 * fit are redistributed across the plate, then pushed to snack slots (adding up
 * to a few realistic top-up snacks), and only then accepted as a small miss —
 * never absorbed by inflating one staple.
 */
import {
  clamp, round, ZERO, addMacros, scaleMacros, mulberry32, hashStr, todayISO,
  fitPortion, portionEnvelope, sittingMass, maxSittingGrams,
  allowedForSuggestion, isVegetarian, isPlainStapleRice,
} from './engine-core.mjs';
import { computeTargets, normalizeProfile } from './targets.mjs';

export const MEAL_PATTERNS = {
  '3': [{ name: 'Breakfast', mealTime: 'breakfast', share: 0.30 },
        { name: 'Lunch', mealTime: 'lunch', share: 0.35 },
        { name: 'Dinner', mealTime: 'dinner', share: 0.35 }],
  '3+1': [{ name: 'Breakfast', mealTime: 'breakfast', share: 0.25 },
          { name: 'Lunch', mealTime: 'lunch', share: 0.30 },
          { name: 'Evening Snack', mealTime: 'snack', share: 0.15 },
          { name: 'Dinner', mealTime: 'dinner', share: 0.30 }],
  '3+2': [{ name: 'Breakfast', mealTime: 'breakfast', share: 0.22 },
          { name: 'Mid-morning Snack', mealTime: 'snack', share: 0.10 },
          { name: 'Lunch', mealTime: 'lunch', share: 0.28 },
          { name: 'Evening Snack', mealTime: 'snack', share: 0.12 },
          { name: 'Dinner', mealTime: 'dinner', share: 0.28 }],
  '2': [{ name: 'First Meal', mealTime: 'lunch', share: 0.45 },
        { name: 'Snack', mealTime: 'snack', share: 0.15 },
        { name: 'Dinner', mealTime: 'dinner', share: 0.40 }],
  // Ramadan: iftar is a small fixed ritual; calories live in dinner + suhoor
  // (post-taraweeh top-up snacks are added automatically if the day falls short).
  'ramadan': [{ name: 'Iftar', mealTime: 'snack', share: 0.15, ramadan: 'iftar' },
              { name: 'Dinner (post-Iftar)', mealTime: 'dinner', share: 0.47 },
              { name: 'Suhoor', mealTime: 'breakfast', share: 0.38, ramadan: 'suhoor' }],
};

// ---------- scoring ----------
function macroFitScore(got, budget) {
  const e = (g, b, wUnder, wOver) => {
    if (b <= 0) return 0;
    const d = (g - b) / b;
    return Math.abs(d) * (d < 0 ? wUnder : wOver);
  };
  const err =
    e(got.kcal, budget.kcal, 1.6, 1.6) +
    e(got.protein_g, budget.protein_g, 2.4, 0.85) +
    e(got.carbs_g, budget.carbs_g, 0.4, 0.7) +
    e(got.fat_g, budget.fat_g, 0.7, 1.0);
  return 100 - err * 40;
}
function healthBonus(items, goalMode) {
  const w = goalMode === 'cut' ? 6 : goalMode === 'maintain' ? 3 : 1.5;
  let b = 0;
  items.forEach(it => {
    if (it.item.tags.indexOf('healthy') >= 0) b += w;
    if (it.item.tags.indexOf('high_fiber') >= 0 && goalMode !== 'bulk') b += 1.5;
    if (goalMode === 'bulk' && it.item.tags.indexOf('fried') >= 0) b -= 4;
  });
  return b;
}
function varietyPenalty(items, recentUse) {
  let pen = 0;
  items.forEach(it => {
    const daysAgo = recentUse[it.item.id];
    if (daysAgo !== undefined && daysAgo <= 3) pen += 10 / (1 + daysAgo);
  });
  return pen;
}
function slotBudget(targets, share) {
  return {
    kcal: targets.kcal * share, protein_g: targets.protein_g * share,
    carbs_g: targets.carbs_g * share, fat_g: targets.fat_g * share,
  };
}
function pickTop(cands, rng, k) {
  const top = cands.slice(0, Math.min(k, cands.length));
  if (!top.length) return null;
  const idx = Math.floor(Math.pow(rng(), 1.7) * top.length);
  return top[Math.min(idx, top.length - 1)];
}

/**
 * buildSlot — enumerate role-template combos (Pakistani meal grammar), fit each
 * item's portions inside its realistic envelope + a satiety mass cap, score,
 * and pick with seeded variety. Overflow is handled by the day-level fillGaps.
 */
function buildSlot(slot, budget, massCap, pool, goalMode, veg, rng, recentUse, chai, bannedMainIds) {
  const byRole = { main: [], staple: [], complete: [], side: [], extra: [], drink: [] };
  pool.forEach(it => {
    if (it.meal_times.indexOf(slot.mealTime) < 0 &&
        !(slot.ramadan === 'suhoor' && it.meal_times.indexOf('dinner') >= 0)) return;
    let role = it._role;
    // Plain rice is a staple you pair with a main; biryani/pulao are 'complete'.
    if (role === 'complete' && isPlainStapleRice(it)) role = 'staple';
    if (veg && role === 'side' && it.protein_g >= 8) role = 'main';
    if ((role === 'main' || role === 'complete') && bannedMainIds && bannedMainIds.has(it.id)) return;
    byRole[role].push(it);
  });

  const roleRank = it => it.protein_g / Math.max(it.kcal, 40) * 400
    + (it.tags.indexOf('healthy') >= 0 ? 8 : 0) + rng() * 6
    - (recentUse[it.id] !== undefined && recentUse[it.id] <= 3 ? 12 / (1 + recentUse[it.id]) : 0);
  Object.keys(byRole).forEach(r => byRole[r].sort((a, b) => roleRank(b) - roleRank(a)));

  const combos = [];
  const consider = (items) => {
    const chosen = [];
    let massLeft = massCap;
    const residual = { kcal: budget.kcal, protein_g: budget.protein_g, carbs_g: budget.carbs_g, fat_g: budget.fat_g };
    for (const [it, role] of items) {
      const q = fitPortion(it, slot, residual, massLeft);
      const m = scaleMacros(it, q);
      chosen.push({ item: it, role, portions: q, macros: m });
      residual.kcal -= m.kcal; residual.protein_g -= m.protein_g;
      residual.carbs_g -= m.carbs_g; residual.fat_g -= m.fat_g;
      massLeft -= sittingMass(it, q);
    }
    const totals = chosen.reduce((t, c) => addMacros(t, c.macros), ZERO());
    const score = macroFitScore(totals, budget) + healthBonus(chosen, goalMode)
      - varietyPenalty(chosen, recentUse) + rng() * 4;
    combos.push({ items: chosen, totals, score });
  };

  const M = byRole.main.slice(0, 10), St = byRole.staple.slice(0, 6),
        C = byRole.complete.slice(0, 8), Sd = byRole.side.slice(0, 6),
        Ex = byRole.extra.slice(0, 8);

  if (slot.ramadan === 'iftar') {
    // Small fixed ritual: dates + one fruit/light item. Never inflated.
    const dates = pool.find(it => /khajoor|dates/i.test(it.name));
    const lights = Ex.filter(e => e.category === 'Fruit' || /yogurt|dahi|lassi|chaat/i.test(e.name)).slice(0, 5);
    (lights.length ? lights : Ex.slice(0, 4)).forEach(ex => {
      const base = dates && dates.id !== ex.id ? [[dates, 'extra'], [ex, 'extra']] : [[ex, 'extra']];
      consider(base);
    });
  } else if (slot.mealTime === 'breakfast') {
    M.forEach(m => St.slice(0, 4).forEach(st => consider([[m, 'main'], [st, 'staple']])));
    C.forEach(c => consider([[c, 'complete']]));
    M.slice(0, 5).forEach(m => consider([[m, 'main']]));
  } else if (slot.mealTime === 'snack') {
    Ex.forEach(ex => consider([[ex, 'extra']]));
    for (let i = 0; i < Math.min(Ex.length, 5); i++)
      for (let j = i + 1; j < Math.min(Ex.length, 6); j++)
        consider([[Ex[i], 'extra'], [Ex[j], 'extra']]);
    C.filter(c => c.meal_times.indexOf('snack') >= 0).forEach(c => consider([[c, 'complete']]));
  } else { // lunch / dinner
    M.forEach(m => St.slice(0, 4).forEach(st => {
      consider([[m, 'main'], [st, 'staple']]);
      Sd.slice(0, 3).forEach(sd => consider([[m, 'main'], [st, 'staple'], [sd, 'side']]));
    }));
    C.forEach(c => {
      consider([[c, 'complete']]);
      const raita = Sd.find(s => s.name === 'Raita' || /salad/i.test(s.name));
      if (raita) consider([[c, 'complete'], [raita, 'side']]);
    });
    if (goalMode === 'cut') M.slice(0, 6).forEach(m => Sd.slice(0, 3).forEach(sd => consider([[m, 'main'], [sd, 'side']])));
  }

  combos.sort((a, b) => b.score - a.score);
  let picked = pickTop(combos, rng, 3) || { items: [], totals: ZERO(), score: 0 };

  // Chai ritual at breakfast (budget-aware, mass-light drink)
  if (chai && slot.mealTime === 'breakfast' && slot.ramadan !== 'suhoor') {
    const chaiItem = pool.find(it => goalMode === 'bulk'
      ? it.name.indexOf('doodh patti') >= 0 : it.name.indexOf('Chai (regular') >= 0)
      || pool.find(it => it.name.indexOf('Chai') >= 0);
    if (chaiItem && !picked.items.some(x => x.item.category === 'Drink')) {
      picked.items.push({ item: chaiItem, role: 'drink', portions: 1, macros: scaleMacros(chaiItem, 1) });
      picked.totals = picked.items.reduce((t, c) => addMacros(t, c.macros), ZERO());
    }
  }
  return picked;
}

// ---------- day-level gap filling (respects envelopes; adds snacks) ----------
const FILLERS = [
  { name: 'Whey Protein', need: 'protein_g' }, { name: 'Boiled Egg Whites', need: 'protein_g' },
  { name: 'Greek Yogurt', need: 'protein_g' }, { name: 'Cottage Cheese', need: 'protein_g' },
  { name: 'Boiled Egg', need: 'protein_g' }, { name: 'Kala Chana (boiled)', need: 'protein_g' },
  { name: 'Peanut Butter', need: 'fat_g' }, { name: 'Dry Fruit Mix', need: 'fat_g' },
  { name: 'Almonds', need: 'fat_g' }, { name: 'Roasted Peanuts', need: 'fat_g' },
  { name: 'Banana', need: 'carbs_g' }, { name: 'Dates (khajoor', need: 'carbs_g' },
  { name: 'Apple', need: 'carbs_g' }, { name: 'Roti / Chapati', need: 'carbs_g' },
];
// Calorie-dense picks for closing a large bulk gap fast (order = preference).
const KCAL_DENSE = ['Peanut Butter', 'Dry Fruit Mix', 'Grilled Chicken Sandwich', 'Whey Protein', 'Banana', 'Chholay Chaat'];
const MAX_SNACK_SLOTS = 4;  // realistic ceiling on eating occasions

function slotMass(slot) { return slot.items.reduce((g, x) => g + sittingMass(x.item, x.portions), 0); }
function recomputeSlot(slot) { slot.totals = slot.items.reduce((t, c) => addMacros(t, c.macros), ZERO()); }

function candidateFillers(need, pool, profile, goalMode) {
  const names = need === 'kcal'
    ? KCAL_DENSE
    : FILLERS.filter(f => f.need === need).map(f => f.name);
  let out = names.map(nm => pool.find(it => it.name.indexOf(nm) >= 0 && allowedForSuggestion(it, profile, goalMode))).filter(Boolean);
  if (!out.length) out = KCAL_DENSE.map(nm => pool.find(it => it.name.indexOf(nm) >= 0 && allowedForSuggestion(it, profile, goalMode))).filter(Boolean);
  return out;
}

/** Try to add one step of some filler to a snack slot that has envelope+mass room. */
function placeOneFiller(plan, cands, profile, goalMode) {
  const snacks = plan.slots.filter(s => s.mealTime === 'snack' && !s.ramadan).sort((a, b) => slotMass(a) - slotMass(b));
  for (const filler of cands) {
    for (const slot of snacks) {
      const cap = maxSittingGrams(profile, goalMode, slot.share || 0.15);
      const env = portionEnvelope(filler, slot);
      const ex = slot.items.find(x => x.item.id === filler.id);
      const cur = ex ? ex.portions : 0;
      if (cur + env.step > env.max + 1e-9) continue;                 // filler maxed here
      const addMass = sittingMass(filler, ex ? env.step : (env.step === 1 ? 1 : env.typical));
      if (slotMass(slot) + addMass > cap + 1e-9) continue;           // slot full
      if (ex) { ex.portions = round(ex.portions + env.step, 2); ex.macros = scaleMacros(ex.item, ex.portions); }
      else { const s = env.step === 1 ? 1 : env.typical; slot.items.push({ item: filler, role: filler._role === 'staple' ? 'staple' : 'extra', portions: s, macros: scaleMacros(filler, s), filler: true }); }
      recomputeSlot(slot);
      return true;
    }
  }
  return false;
}

function fillGaps(plan, targets, pool, profile, goalMode) {
  for (let guard = 0; guard < 24; guard++) {
    const t = planTotals(plan);
    const kcalGap = targets.kcal - t.kcal;
    const proteinGap = targets.protein_g - t.protein_g;
    const fatGap = targets.fat_g - t.fat_g;
    let need = null;
    if (proteinGap >= 12) need = 'protein_g';
    else if (fatGap >= targets.fat_g * 0.4 && kcalGap >= 65) need = 'fat_g';
    else if (kcalGap >= targets.kcal * 0.06) need = 'kcal';
    if (!need) break;

    const cands = candidateFillers(need, pool, profile, goalMode);
    if (!cands.length) break;

    if (placeOneFiller(plan, cands, profile, goalMode)) continue;

    // No snack slot has room. Add a realistic top-up snack if the gap warrants
    // it and we're under the eating-occasion ceiling; otherwise accept the miss.
    const snackCount = plan.slots.filter(s => s.mealTime === 'snack').length;
    if (kcalGap >= targets.kcal * 0.06 && snackCount < MAX_SNACK_SLOTS) {
      plan.slots.push({ index: plan.slots.length, name: snackCount >= 2 ? 'Top-up Snack' : 'Snack',
        mealTime: 'snack', ramadan: null, share: 0.12, budget: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
        items: [], totals: ZERO(), added: true });
      continue;
    }
    break;
  }
}

export function planTotals(plan) {
  return plan.slots.reduce((t, s) => addMacros(t, s.totals), ZERO());
}

export function generateDayPlan(engineDb, rawProfile, opts) {
  opts = opts || {};
  const profile = normalizeProfile(rawProfile);
  const targets = opts.targets || computeTargets(profile);
  const goalMode = targets.goalMode;
  const date = opts.date || todayISO();
  const rng = mulberry32(hashStr(String(profile.userId) + '|' + date + '|' + (opts.seedSalt || 0)));
  const veg = isVegetarian(profile.dietExclusions);
  const recentUse = opts.recentItemUse || {};

  const pool = engineDb.items.filter(it => allowedForSuggestion(it, profile, goalMode));
  const pattern = MEAL_PATTERNS[profile.mealsPerDay] || MEAL_PATTERNS['3+1'];

  const useMap = Object.assign({}, recentUse);
  const bannedMainIds = new Set();               // hard "no duplicate main within a day"
  const plan = { date, goalMode, mealsPerDay: profile.mealsPerDay, slots: [] };

  pattern.forEach((slotDef, i) => {
    const budget = slotBudget(targets, slotDef.share);
    const massCap = maxSittingGrams(profile, goalMode, slotDef.share);
    const built = buildSlot(slotDef, budget, massCap, pool, goalMode, veg, rng, useMap, profile.chai, bannedMainIds);
    built.items.forEach(x => {
      if (x.role === 'main' || x.role === 'complete') { useMap[x.item.id] = 0; bannedMainIds.add(x.item.id); }
    });
    plan.slots.push({
      index: i, name: slotDef.name, mealTime: slotDef.mealTime, ramadan: slotDef.ramadan || null, share: slotDef.share,
      budget: { kcal: Math.round(budget.kcal), protein_g: Math.round(budget.protein_g), carbs_g: Math.round(budget.carbs_g), fat_g: Math.round(budget.fat_g) },
      items: built.items, totals: built.totals,
    });
  });

  fillGaps(plan, targets, pool, profile, goalMode);

  const totals = planTotals(plan);
  plan.totals = { kcal: Math.round(totals.kcal), protein_g: Math.round(totals.protein_g), carbs_g: Math.round(totals.carbs_g), fat_g: Math.round(totals.fat_g), fiber_g: Math.round(totals.fiber_g) };
  plan.targets = { kcal: targets.kcal, protein_g: targets.protein_g, carbs_g: targets.carbs_g, fat_g: targets.fat_g, fiber_g: targets.fiber_g };
  plan.fit = {
    kcalPct: Math.round(100 * plan.totals.kcal / targets.kcal),
    proteinPct: Math.round(100 * plan.totals.protein_g / targets.protein_g),
  };
  return plan;
}

export function generateWeekPlan(engineDb, rawProfile, opts) {
  opts = opts || {};
  const start = opts.startDate || todayISO();
  const recentUse = {};
  const days = [];
  for (let d = 0; d < 7; d++) {
    const dt = new Date(start + 'T12:00:00');
    dt.setDate(dt.getDate() + d);
    const iso = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    Object.keys(recentUse).forEach(k => recentUse[k]++);
    const plan = generateDayPlan(engineDb, rawProfile, { date: iso, targets: opts.targets, recentItemUse: Object.assign({}, recentUse) });
    plan.slots.forEach(s => s.items.forEach(x => { recentUse[x.item.id] = 0; }));
    days.push(plan);
  }
  return { startDate: start, days };
}
