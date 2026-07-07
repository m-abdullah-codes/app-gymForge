/**
 * engine-core.mjs — primitives shared across the meal engine (v2).
 *
 * Dependency-free ESM. Contains: math/RNG helpers, macro helpers, food-role
 * classification, DB annotation, and — the heart of v2 — the REALISTIC PORTION
 * model (portionEnvelope, fitPortion, maxSittingGrams, sittingMass).
 *
 * Realism rules live here so planner / swap / suggest all obey the same caps.
 */

// ---------- math ----------
export function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
export function round(x, dp) { const m = Math.pow(10, dp || 0); return Math.round(x * m) / m; }
export function sum(arr, fn) { return arr.reduce((a, b) => a + (fn ? fn(b) : b), 0); }

export function hashStr(s) { // FNV-1a
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// ---------- macros ----------
export const ZERO = () => ({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });
export function addMacros(a, b) {
  a.kcal += b.kcal; a.protein_g += b.protein_g; a.carbs_g += b.carbs_g;
  a.fat_g += b.fat_g; a.fiber_g += (b.fiber_g || 0); return a;
}
export function scaleMacros(item, portions) {
  return {
    kcal: round(item.kcal * portions),
    protein_g: round(item.protein_g * portions, 1),
    carbs_g: round(item.carbs_g * portions, 1),
    fat_g: round(item.fat_g * portions, 1),
    fiber_g: round((item.fiber_g || 0) * portions, 1),
  };
}

// ======================================================================
// Portion realism model
// ======================================================================
// Category fallback envelope when an item has no portion{} block (older DB).
const CAT_ENVELOPE = {
  Bread: { unit: 'serving', typical: 1.5, max: 2.5, bfMax: 2, step: 0.5 },
  Rice: { unit: 'plate', typical: 1, max: 1.5, bfMax: 1.5, step: 0.5 },
  Salan: { unit: 'serving', typical: 1, max: 2, bfMax: 2, step: 0.5 },
  'Daal/Sabzi': { unit: 'katori', typical: 1, max: 2, bfMax: 2, step: 0.5 },
  'BBQ/Protein': { unit: 'serving', typical: 1, max: 2, bfMax: 2, step: 0.5 },
  'Eggs/Dairy': { unit: 'serving', typical: 1, max: 2, bfMax: 2, step: 0.5 },
  Breakfast: { unit: 'bowl', typical: 1, max: 1.5, bfMax: 1.5, step: 0.5 },
  Snack: { unit: 'serving', typical: 1, max: 2, bfMax: 2, step: 1 },
  Sweet: { unit: 'piece', typical: 1, max: 2, bfMax: 2, step: 1 },
  Drink: { unit: 'glass', typical: 1, max: 1, bfMax: 1, step: 1 },
  Fruit: { unit: 'serving', typical: 1, max: 2, bfMax: 2, step: 0.5 },
};

export function itemEnvelope(item) {
  return item.portion || CAT_ENVELOPE[item.category] || { unit: 'serving', typical: 1, max: 2, bfMax: 2, step: 0.5 };
}

/** Realistic min/max/step for an item IN a given slot (breakfast lowers staple max). */
export function portionEnvelope(item, slot) {
  const p = itemEnvelope(item);
  const isBreakfast = !!slot && (slot.mealTime === 'breakfast' || slot.ramadan === 'suhoor');
  const max = isBreakfast ? (p.bfMax != null ? p.bfMax : p.max) : p.max;
  const step = p.step || 0.5;
  return { unit: p.unit, typical: p.typical, max, step, min: step };
}

/** Mass (g) a chosen item+portion contributes to stomach fullness. Water-heavy
 *  foods clear faster, so they count less toward the satiety cap: gravy/soup at
 *  0.7x, drinks at 0.4x. */
export function sittingMass(item, portions) {
  const wet = item.category === 'Salan' || /soup|yakhni|shorba/i.test(item.name);
  const drink = item.category === 'Drink' || /lassi|milk|doodh|glass/i.test(item.serving || '');
  const factor = drink ? 0.4 : wet ? 0.7 : 1;
  return (item.serving_g || 0) * portions * factor;
}

/** Per-sitting satiety ceiling (g of effective mass), scaled by body size, goal
 *  and slot size. Guards the upper end (no 1.1 kg sittings) without squeezing
 *  normal small-share meals like breakfast. */
export function maxSittingGrams(profile, goalMode, slotShare) {
  const goalBump = goalMode === 'bulk' ? 150 : goalMode === 'cut' ? -60 : 0;
  const base = 700 + 4 * ((profile.weightKg || 70) - 60) + goalBump;
  const scaled = base * clamp((slotShare || 0.3) / 0.30, 0.85, 1.4);
  return clamp(scaled, 550, 1050);
}

/**
 * fitPortion — choose the best number of servings of item to cover a residual
 * macro budget, staying inside the realistic envelope AND a remaining mass cap.
 * This is the v1 -> v2 fix: the envelope max (roti<=3, rice<=2, egg<=4) means a
 * single staple can no longer be stretched to absorb a whole meal.
 */
export function fitPortion(item, slot, residual, massLeft) {
  const env = portionEnvelope(item, slot);
  let best = 0, bestErr = Infinity;
  for (let q = env.step; q <= env.max + 1e-9; q += env.step) {
    if (massLeft != null && sittingMass(item, q) > massLeft + 1e-9) break; // satiety guard
    const m = scaleMacros(item, q);
    const err = Math.abs(m.kcal - residual.kcal) / Math.max(residual.kcal, 60)
      + 0.8 * Math.abs(m.protein_g - residual.protein_g) / Math.max(residual.protein_g, 8);
    if (err < bestErr - 1e-9) { bestErr = err; best = q; }
  }
  if (best === 0) best = env.step; // always at least the smallest serving
  return best;
}

/** Clamp any externally-supplied portion count to the item's realistic envelope. */
export function clampPortion(item, slot, portions) {
  const env = portionEnvelope(item, slot);
  const stepped = Math.round(portions / env.step) * env.step;
  return clamp(stepped, env.step, env.max);
}

// ======================================================================
// Food roles & filtering
// ======================================================================
export const MEAT_SOURCES = ['chicken', 'beef', 'mutton', 'fish'];

const COMPLETE_NAMES = [
  'biryani', 'pulao', 'daal chawal', 'rajma chawal', 'khichdi', 'fried rice', 'haleem',
  'halwa puri', 'oats', 'cornflakes', 'daliya', 'sandwich', 'paratha roll', 'shawarma',
  'bun kabab', 'grilled chicken salad', 'murgh cholay',
];

export function classifyRole(item) {
  const n = item.name.toLowerCase();
  if (item.tags.indexOf('staple') >= 0) return 'staple';
  if (COMPLETE_NAMES.some(k => n.indexOf(k) >= 0)) return 'complete';
  if (item.category === 'Bread') return 'staple';
  if (item.category === 'Rice') return 'complete'; // biryani/pulao; plain rice is 'staple' via tag above
  if (item.category === 'Salan' || item.category === 'BBQ/Protein') return 'main';
  if (item.category === 'Eggs/Dairy') {
    if (item.protein_g >= 6 && ['egg', 'omelette', 'bhurji', 'paneer', 'tofu', 'cottage'].some(k => n.indexOf(k) >= 0)) return 'main';
    return 'extra';
  }
  if (item.category === 'Daal/Sabzi') return 'side';
  if (item.category === 'Drink') return 'drink';
  if (item.category === 'Fruit') return n.indexOf('salad') >= 0 ? 'side' : 'extra';
  return 'extra';
}

// Plain rice (a staple you pair with salan) vs. a complete rice plate (biryani).
export function isPlainStapleRice(item) {
  return item.category === 'Rice' && item.tags.indexOf('staple') >= 0;
}

export function isVegetarian(exclusions) {
  return MEAT_SOURCES.every(s => exclusions.indexOf(s) >= 0);
}

/** Central food filter for SUGGESTIONS (logging/search never filters). */
export function allowedForSuggestion(item, profile, goalMode) {
  if (profile.dietExclusions.indexOf(item.protein_source) >= 0) return false;
  if (profile.dislikedFoodIds.indexOf(item.id) >= 0) return false;
  if (item.tags.indexOf('sweet') >= 0) return false;
  if (goalMode === 'cut' && item.tags.indexOf('fried') >= 0) return false;
  if (item.category === 'Drink' && item.tags.indexOf('sweet') >= 0) return false;
  if (item.name.indexOf('Ghee') >= 0 || item.name === 'Butter') return false;
  return true;
}

// ======================================================================
// Roman-Urdu text normalisation (search + dedupe)
// ======================================================================
export function normTxt(s) {
  return String(s).toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, ' ').trim();
}

// ======================================================================
// DB annotation (run once by createEngine)
// ======================================================================
export function annotateDb(db) {
  const engineDb = { version: db.version, items: db.items.map(it => Object.assign({}, it)) };
  engineDb.items.forEach(it => {
    it.tags = it.tags || [];
    it._role = classifyRole(it);
    it._norm = normTxt(it.name);
    if (!it.protein_source) it.protein_source = 'plant';
    if (it.fiber_g == null) it.fiber_g = 0;
  });
  return engineDb;
}
