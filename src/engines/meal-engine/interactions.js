/**
 * interactions.mjs — swap, manual portion edit, logging, day summary,
 * "what should I eat now", weigh-in adjustment, and search.
 *
 * Carried from v1; swap/setPortions/suggest now respect the realistic portion
 * envelope so a user can't be handed (or nudged toward) an unrealistic plate.
 */
import {
  clamp, round, ZERO, addMacros, scaleMacros, sum,
  portionEnvelope, clampPortion, fitPortion, isVegetarian, allowedForSuggestion, normTxt,
} from './engine-core.js';
import { computeTargets, normalizeProfile, GOAL_CONFIG } from './targets.js';
import { planTotals } from './planner.js';

// ---------------- swap ----------------
export function swapOptions(engineDb, rawProfile, plan, slotIndex, itemIndex, n) {
  const profile = normalizeProfile(rawProfile);
  const slot = plan.slots[slotIndex];
  const cur = slot.items[itemIndex];
  if (!cur) return [];
  const goalMode = plan.goalMode || 'maintain';
  const veg = isVegetarian(profile.dietExclusions);
  const usedIds = slot.items.map(x => x.item.id);

  const cands = engineDb.items.filter(it => {
    if (it.id === cur.item.id || usedIds.indexOf(it.id) >= 0) return false;
    if (profile.dietExclusions.indexOf(it.protein_source) >= 0) return false;
    if (profile.dislikedFoodIds.indexOf(it.id) >= 0) return false;
    if (goalMode === 'cut' && (it.tags.indexOf('fried') >= 0 || it.tags.indexOf('sweet') >= 0)) return false;
    if (it.meal_times.indexOf(slot.mealTime) < 0) return false;
    let role = it._role;
    if (veg && role === 'side' && it.protein_g >= 8) role = 'main';
    const cluster = r => (r === 'main' || r === 'complete') ? 'mainish' : r;
    return cluster(role) === cluster(cur.role);
  });

  const scored = cands.map(it => {
    // fit portions inside the realistic envelope so the replacement matches macros
    const env = portionEnvelope(it, slot);
    let best = env.step, bestD = Infinity;
    for (let p = env.step; p <= env.max + 1e-9; p += env.step) {
      const m = scaleMacros(it, p);
      const d = Math.abs(m.kcal - cur.macros.kcal) / Math.max(cur.macros.kcal, 60)
        + 1.2 * Math.abs(m.protein_g - cur.macros.protein_g) / Math.max(cur.macros.protein_g, 8);
      if (d < bestD) { bestD = d; best = p; }
    }
    const m = scaleMacros(it, best);
    return {
      item: it, portions: best, macros: m, role: cur.role,
      deltaKcal: Math.round(m.kcal - cur.macros.kcal),
      deltaProtein: Math.round(m.protein_g - cur.macros.protein_g),
      score: -bestD + (it.tags.indexOf('healthy') >= 0 ? 0.08 : 0),
    };
  }).sort((a, b) => b.score - a.score);

  return scored.slice(0, n || 8);
}

export function applySwap(plan, slotIndex, itemIndex, replacement) {
  const slot = plan.slots[slotIndex];
  slot.items = slot.items.slice();
  slot.items[itemIndex] = {
    item: replacement.item, role: replacement.role || slot.items[itemIndex].role,
    portions: replacement.portions, macros: replacement.macros, swapped: true,
  };
  slot.totals = slot.items.reduce((t, c) => addMacros(t, c.macros), ZERO());
  const totals = planTotals(plan);
  plan.totals = roundTotals(totals);
  if (plan.targets) plan.fit = fitOf(plan);
  return plan;
}

/** Manual portion edit — clamped to the item's realistic envelope (not 0.5–6). */
export function setPortions(plan, slotIndex, itemIndex, portions) {
  const slot = plan.slots[slotIndex];
  const x = slot.items[itemIndex];
  x.portions = clampPortion(x.item, slot, portions);
  x.macros = scaleMacros(x.item, x.portions);
  slot.totals = slot.items.reduce((t, c) => addMacros(t, c.macros), ZERO());
  plan.totals = roundTotals(planTotals(plan));
  if (plan.targets) plan.fit = fitOf(plan);
  return plan;
}

/** Swap math for a user-picked food (e.g. from search) rather than a scored
 *  candidate list — fits its portion to match the current item's macros. */
export function swapOptionFor(engineDb, plan, slotIndex, itemIndex, foodId) {
  const slot = plan.slots[slotIndex];
  const cur = slot.items[itemIndex];
  const it = engineDb.items.find(i => i.id === foodId);
  if (!cur || !it) return null;
  const env = portionEnvelope(it, slot);
  let best = env.step, bestD = Infinity;
  for (let p = env.step; p <= env.max + 1e-9; p += env.step) {
    const m = scaleMacros(it, p);
    const d = Math.abs(m.kcal - cur.macros.kcal) / Math.max(cur.macros.kcal, 60)
      + 1.2 * Math.abs(m.protein_g - cur.macros.protein_g) / Math.max(cur.macros.protein_g, 8);
    if (d < bestD) { bestD = d; best = p; }
  }
  const m = scaleMacros(it, best);
  return {
    item: it, portions: best, macros: m, role: cur.role,
    deltaKcal: Math.round(m.kcal - cur.macros.kcal),
    deltaProtein: Math.round(m.protein_g - cur.macros.protein_g),
    score: -bestD,
  };
}

/** Add a food to a slot (user-driven — on top of whatever the planner generated). */
export function addItem(engineDb, plan, slotIndex, foodId, portionsOverride) {
  const slot = plan.slots[slotIndex];
  const it = engineDb.items.find(i => i.id === foodId);
  if (!it) return plan;
  const portions = portionsOverride != null ? clampPortion(it, slot, portionsOverride) : portionEnvelope(it, slot).typical;
  slot.items = slot.items.concat([{ item: it, role: it._role, portions, macros: scaleMacros(it, portions) }]);
  slot.totals = slot.items.reduce((t, c) => addMacros(t, c.macros), ZERO());
  plan.totals = roundTotals(planTotals(plan));
  if (plan.targets) plan.fit = fitOf(plan);
  return plan;
}

/** Remove a food from a slot. */
export function removeItem(plan, slotIndex, itemIndex) {
  const slot = plan.slots[slotIndex];
  slot.items = slot.items.slice();
  slot.items.splice(itemIndex, 1);
  slot.totals = slot.items.reduce((t, c) => addMacros(t, c.macros), ZERO());
  plan.totals = roundTotals(planTotals(plan));
  if (plan.targets) plan.fit = fitOf(plan);
  return plan;
}

function roundTotals(t) {
  return { kcal: Math.round(t.kcal), protein_g: Math.round(t.protein_g), carbs_g: Math.round(t.carbs_g), fat_g: Math.round(t.fat_g), fiber_g: Math.round(t.fiber_g) };
}
function fitOf(plan) {
  return { kcalPct: Math.round(100 * plan.totals.kcal / plan.targets.kcal), proteinPct: Math.round(100 * plan.totals.protein_g / plan.targets.protein_g) };
}

// ---------------- logging ----------------
export function createDayLog(date) {
  return { date: date || new Date().toISOString().slice(0, 10), entries: [], nextId: 1 };
}

function resolveEntryMacros(engineDb, e) {
  if (e.itemId != null) {
    const it = engineDb.items.find(i => i.id === e.itemId);
    if (!it) throw new Error('Unknown itemId ' + e.itemId);
    let portions = e.portions;
    if (portions == null && e.grams != null) portions = e.grams / it.serving_g;
    if (portions == null) portions = 1;
    return { name: it.name, portions: round(portions, 2), serving: it.serving, macros: scaleMacros(it, portions), itemId: it.id };
  }
  return {
    name: e.name || 'Custom food', portions: e.portions || 1, serving: e.serving || 'custom',
    macros: {
      kcal: Math.round(e.kcal || 0), protein_g: round(e.protein_g || 0, 1),
      carbs_g: round(e.carbs_g || 0, 1), fat_g: round(e.fat_g || 0, 1), fiber_g: round(e.fiber_g || 0, 1),
    }, itemId: null,
  };
}

export function logFood(engineDb, log, entry) {
  const r = resolveEntryMacros(engineDb, entry);
  const e = {
    id: log.nextId++, time: entry.time || new Date().toISOString(),
    slot: entry.slot != null ? entry.slot : null, source: entry.source || (entry.itemId != null ? 'db' : 'custom'),
    itemId: r.itemId, name: r.name, portions: r.portions, serving: r.serving, macros: r.macros,
  };
  log.entries.push(e);
  return e;
}

export function logPlanned(engineDb, log, plan, slotIndex, itemIndex, portionsOverride) {
  const slot = plan.slots[slotIndex];
  const targets = itemIndex != null ? [slot.items[itemIndex]] : slot.items;
  return targets.map(x => logFood(engineDb, log, {
    itemId: x.item.id, portions: portionsOverride != null ? portionsOverride : x.portions,
    slot: slotIndex, source: 'plan',
  }));
}

export function removeLogEntry(log, entryId) {
  const i = log.entries.findIndex(e => e.id === entryId);
  if (i >= 0) log.entries.splice(i, 1);
  return log;
}

function consumedTotals(log) { return log.entries.reduce((t, e) => addMacros(t, e.macros), ZERO()); }

export function daySummary(targets, log) {
  const c = consumedTotals(log);
  const mk = (key, label) => {
    const target = targets[key], got = c[key];
    const pct = target > 0 ? Math.round(100 * got / target) : 0;
    let status = 'in-progress';
    if (pct >= 90 && pct <= 110) status = 'on-track';
    else if (pct > 110) status = 'over';
    else if (pct < 90) status = 'under';
    return { label, consumed: Math.round(got), target: Math.round(target), remaining: Math.round(target - got), pct, status };
  };
  return {
    date: log.date, entries: log.entries.length,
    kcal: mk('kcal', 'Calories'), protein: mk('protein_g', 'Protein'),
    carbs: mk('carbs_g', 'Carbs'), fat: mk('fat_g', 'Fat'), fiber: mk('fiber_g', 'Fiber'),
  };
}

// ---------------- "what should I eat now" ----------------
export function suggestForRemaining(engineDb, rawProfile, targets, log, n, mealTime) {
  const profile = normalizeProfile(rawProfile);
  const c = consumedTotals(log);
  const rem = {
    kcal: Math.max(targets.kcal - c.kcal, 0), protein_g: Math.max(targets.protein_g - c.protein_g, 0),
    carbs_g: Math.max(targets.carbs_g - c.carbs_g, 0), fat_g: Math.max(targets.fat_g - c.fat_g, 0),
  };
  if (rem.kcal < 60) return { remaining: rem, suggestions: [] };
  const goalMode = targets.goalMode || 'maintain';
  const pool = engineDb.items.filter(it => allowedForSuggestion(it, profile, goalMode)
    && (!mealTime || it.meal_times.indexOf(mealTime) >= 0));

  const scored = pool.map(it => {
    const env = portionEnvelope(it, mealTime ? { mealTime } : null);
    let best = env.step, bestScore = -Infinity;
    for (let p = env.step; p <= Math.min(env.max, 3) + 1e-9; p += env.step) {
      const m = scaleMacros(it, p);
      if (m.kcal > rem.kcal * 1.15) break;
      const proteinFill = rem.protein_g > 0 ? Math.min(m.protein_g / rem.protein_g, 1) : 0;
      const kcalUse = m.kcal / Math.max(rem.kcal, 1);
      const s = proteinFill * 70 + kcalUse * 20 - Math.max(0, kcalUse - 1) * 100 + (it.tags.indexOf('healthy') >= 0 ? 6 : 0);
      if (s > bestScore) { bestScore = s; best = p; }
    }
    return { item: it, portions: best, macros: scaleMacros(it, best), score: bestScore };
  }).filter(x => x.score > -Infinity && x.macros.kcal <= rem.kcal * 1.15)
    .sort((a, b) => b.score - a.score);

  const seen = {}, out = [];
  for (const s of scored) {
    if ((seen[s.item.category] || 0) >= 2) continue;
    seen[s.item.category] = (seen[s.item.category] || 0) + 1;
    out.push(s);
    if (out.length >= (n || 6)) break;
  }
  return { remaining: { kcal: Math.round(rem.kcal), protein_g: Math.round(rem.protein_g), carbs_g: Math.round(rem.carbs_g), fat_g: Math.round(rem.fat_g) }, suggestions: out };
}

// ---------------- adaptive weekly adjustment ----------------
export function adjustFromWeighIns(rawProfile, weighIns, lastAdjustISO) {
  const profile = normalizeProfile(rawProfile);
  const targets = computeTargets(profile);
  const sorted = (weighIns || []).slice().sort((a, b) => a.date < b.date ? -1 : 1);
  if (sorted.length < 4) return { adjusted: false, reason: 'Need at least 4 weigh-ins.', targets };
  const spanDays = (new Date(sorted[sorted.length - 1].date) - new Date(sorted[0].date)) / 86400000;
  if (spanDays < 14) return { adjusted: false, reason: 'Need 2 weeks of weigh-ins before adjusting.', targets };
  if (lastAdjustISO && (new Date(sorted[sorted.length - 1].date) - new Date(lastAdjustISO)) / 86400000 < 7)
    return { adjusted: false, reason: 'Adjusted less than a week ago.', targets };

  const avg = xs => sum(xs, x => x.weightKg) / xs.length;
  const half = Math.floor(sorted.length / 2);
  const firstAvg = avg(sorted.slice(0, half)), lastAvg = avg(sorted.slice(-half));
  const weeks = Math.max(spanDays / 7, 1);
  const actualPerWeek = (lastAvg - firstAvg) / weeks;
  const expected = targets.expectedWeeklyChangeKg;

  let deltaKcal = 0, reason = '';
  if (targets.goalMode === 'cut') {
    if (actualPerWeek > expected * 0.5) { deltaKcal = -125; reason = 'Losing slower than planned — reducing 125 kcal.'; }
    else if (actualPerWeek < expected * 1.6) { deltaKcal = +100; reason = 'Losing faster than planned — adding 100 kcal to protect muscle.'; }
  } else if (targets.goalMode === 'bulk') {
    if (actualPerWeek < expected * 0.5) { deltaKcal = +125; reason = 'Gaining slower than planned — adding 125 kcal.'; }
    else if (actualPerWeek > expected * 1.8) { deltaKcal = -100; reason = 'Gaining too fast (fat risk) — reducing 100 kcal.'; }
  } else {
    if (actualPerWeek > 0.25) { deltaKcal = -100; reason = 'Weight creeping up — trimming 100 kcal.'; }
    else if (actualPerWeek < -0.25) { deltaKcal = +100; reason = 'Weight drifting down — adding 100 kcal.'; }
  }
  if (!deltaKcal) return { adjusted: false, reason: 'On track — no change needed.', targets, actualPerWeek: round(actualPerWeek, 2) };

  const floor = profile.gender === 'female' ? 1200 : 1500;
  const newKcal = Math.max(targets.kcal + deltaKcal, floor);
  const t2 = Object.assign({}, targets, { kcal: Math.round(newKcal) });
  t2.carbs_g = Math.round(Math.max((newKcal - t2.protein_g * 4 - t2.fat_g * 9) / 4, 50));
  t2.fiber_g = Math.round(14 * (newKcal / 1000));
  return { adjusted: true, deltaKcal, reason, targets: t2, actualPerWeek: round(actualPerWeek, 2), expectedPerWeek: expected };
}

// ---------------- search (Roman-Urdu tolerant) ----------------
const SYNONYMS = {
  'dal': 'dal', 'chawal': 'rice', 'anda': 'egg', 'gosht': 'meat', 'murgh': 'chicken',
  'machli': 'fish', 'sabzi': 'vegetable', 'doodh': 'milk', 'kela': 'banana', 'saib': 'apple',
  'aam': 'mango', 'chay': 'tea', 'chai': 'tea', 'angoor': 'grapes', 'anaar': 'pomegranate',
};
export function searchFoods(engineDb, query, n) {
  const q = normTxt(query);
  if (!q) return [];
  const qTokens = q.split(' ').map(t => SYNONYMS[t] || t);
  const scored = engineDb.items.map(it => {
    const name = it._norm;
    let s = 0;
    if (name.indexOf(q) >= 0) s += 30;
    qTokens.forEach(t => {
      if (!t) return;
      if (name.indexOf(t) >= 0) s += 14;
      else if (name.split(' ').some(w => w.indexOf(t) === 0)) s += 8;
    });
    return { item: it, score: s };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.item.kcal - b.item.kcal);
  return scored.slice(0, n || 10).map(x => x.item);
}
