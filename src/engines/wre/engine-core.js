/**
 * engine-core.mjs — v2 primitives for the weight × reps engine.
 * ---------------------------------------------------------------------------
 * Supersedes temp-weight-reps-engine/weight-rep-engine.js. Changes vs v1:
 *   • estimate1RM accepts an optional RIR (reps in reserve): effective reps =
 *     reps + min(rir, 4). A set of 8 @ RIR 2 is treated as a 10RM — v1
 *     systematically under-estimated e1RM from non-failure sets.
 *   • roundLoadable() rounds in the USER'S unit system (lb gyms load 5 lb
 *     steps, not 2.5 kg steps) and returns both kg (for storage) and the
 *     display number. v1 rounded in kg and only converted at display time,
 *     which produced unloadable lb numbers (e.g. 137.8 lb).
 *   • parseRange unchanged in behaviour, kept here so the module is
 *     self-contained (no imports from the temp folder).
 *
 * Dependency-free. ALL math in kilograms. Fitbod coefficients are
 * kg-calibrated (arXiv:2603.17495). Convert lb→kg on the way in.
 * ===========================================================================
 */

const LB_PER_KG = 2.2046226218;
export const lbToKg = (lb) => lb / LB_PER_KG;
export const kgToLb = (kg) => kg * LB_PER_KG;
const r2 = (x) => Math.round(x * 100) / 100;

/* ---------------------------------------------------------------------------
 * 1) e1RM — Fitbod weight-dependent equation (primary).
 *    1RM = w * (1 + (r-1)^0.85 / k(w)),  k(w) = max(0.5, -2.55 + 4.58 ln w).
 * ------------------------------------------------------------------------- */
const FITBOD = { alpha: 0.85, a: -2.55, b: 4.58, kFloor: 0.5 };

/** Max reps the estimator is trusted for (accuracy degrades past ~12–15). */
export const TRUST_REPS_MAX = 15;
/** Max RIR credited toward effective reps (RPE reporting gets vague past 4). */
export const RIR_CREDIT_MAX = 4;

/**
 * Estimate 1RM from a logged set.
 * @param {number} weightKg  load in kg (> 0)
 * @param {number} reps      reps completed (>= 1)
 * @param {number} [rir]     reps in reserve at set end. Omit/0 = at failure.
 * @returns {number} e1RM kg. Effective reps = reps + min(rir, 4), capped at
 *   TRUST_REPS_MAX — callers that care can check wasCapped via effectiveReps().
 */
export function estimate1RM(weightKg, reps, rir) {
  if (!(weightKg > 0) || !(reps >= 1)) {
    throw new Error("estimate1RM: weightKg must be > 0 and reps >= 1");
  }
  return curve1RM(weightKg, effectiveReps(reps, rir));
}

/** Raw Fitbod curve, NO trust cap — used for inversion (weightForReps). */
function curve1RM(weightKg, effReps) {
  if (effReps <= 1) return weightKg;
  const k = Math.max(FITBOD.kFloor, FITBOD.a + FITBOD.b * Math.log(weightKg));
  return weightKg * (1 + Math.pow(effReps - 1, FITBOD.alpha) / k);
}

/** reps + credited RIR, capped to the estimator's trust range. */
export function effectiveReps(reps, rir) {
  const credited = rir == null ? 0 : Math.max(0, Math.min(RIR_CREDIT_MAX, rir));
  return Math.min(TRUST_REPS_MAX, reps + credited);
}

/** Classic fallbacks — cross-checks only, never primary. */
export const epley1RM = (w, r) => w * (1 + r / 30);
export const brzycki1RM = (w, r) => (w * 36) / (37 - r);

/**
 * Invert the equation: weight that yields `reps` at a given e1RM.
 * k depends on w, so solve numerically (monotonic in w).
 */
export function weightForReps(e1rmKg, reps) {
  if (!(e1rmKg > 0)) return 0;
  if (reps <= 1) return e1rmKg;
  let lo = 0.0001, hi = e1rmKg;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (curve1RM(mid, reps) > e1rmKg) hi = mid; else lo = mid; // raw curve: no trust cap
  }
  return (lo + hi) / 2;
}

/* ---------------------------------------------------------------------------
 * 2) Reps <-> %1RM (Epley-consistent) for percentage-based work (M5).
 * ------------------------------------------------------------------------- */
const REP_PCT = { 1: 1.0, 2: 0.97, 3: 0.94, 4: 0.92, 5: 0.89, 6: 0.86, 7: 0.83,
  8: 0.81, 9: 0.78, 10: 0.75, 11: 0.73, 12: 0.71, 13: 0.69, 14: 0.67, 15: 0.65 };
export function repsToPercent(reps) {
  if (reps <= 1) return 1.0;
  if (REP_PCT[reps]) return REP_PCT[reps];
  return Math.max(0.5, 1 / (1 + reps / 30));
}

/* ---------------------------------------------------------------------------
 * 3) Cold-start seeding (unchanged behaviour from v1 — validated).
 * ------------------------------------------------------------------------- */
const UNTRAINED_RATIO = {
  squat:      { male: 0.75, female: 0.55 },
  hinge:      { male: 1.0,  female: 0.65 },
  benchPress: { male: 0.5,  female: 0.32 },
  overhead:   { male: 0.35, female: 0.22 },
  row:        { male: 0.5,  female: 0.35 },
  pulldown:   { male: 0.55, female: 0.4 },
  curl:       { male: 0.18, female: 0.1 },
};

const LIFT_PATTERN = {
  "back-squat": "squat", "front-squat": "squat", "leg-press": "squat",
  "goblet-squat": "squat", "box-squat": "squat", "dumbbell-squat": "squat",
  deadlift: "hinge", "trap-bar-deadlift": "hinge", "romanian-deadlift": "hinge",
  "dumbbell-romanian-deadlift": "hinge", "stiff-leg-deadlift": "hinge",
  "barbell-hip-thrust": "hinge",
  "barbell-bench-press": "benchPress", "dumbbell-bench-press": "benchPress",
  "barbell-incline-bench-press": "benchPress", "dumbbell-incline-bench-press": "benchPress",
  "barbell-shoulder-press": "overhead", "dumbbell-shoulder-press": "overhead",
  "standing-press": "overhead", "seated-barbell-shoulder-press": "overhead",
  "bent-over-barbell-row": "row", "dumbbell-row": "row", "cable-row": "row",
  "t-bar-row": "row", "seated-cable-row": "row",
  "lat-pulldown": "pulldown", "pull-up": "pulldown", "chin-up": "pulldown",
  "barbell-curl": "curl", "dumbbell-bicep-curl": "curl",
};

/** Age multiplier — peaks 25–30, conservative at the extremes. */
export function ageFactor(ageYears) {
  const pts = [[18, 0.9], [25, 1.0], [30, 1.0], [40, 0.95],
               [50, 0.88], [60, 0.8], [70, 0.7], [80, 0.6]];
  if (ageYears <= pts[0][0]) return pts[0][1];
  if (ageYears >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, f0] = pts[i], [a1, f1] = pts[i + 1];
    if (ageYears >= a0 && ageYears <= a1) return f0 + ((f1 - f0) * (ageYears - a0)) / (a1 - a0);
  }
  return 1.0;
}

const EXPERIENCE_MULT = { untrained: 1.0, beginner: 1.2, intermediate: 1.55, advanced: 2.0 };

/**
 * Cold-start 1RM guess for a user with no logged history. LOW confidence —
 * always surface `recommendTest` so onboarding/first sessions calibrate it.
 * Returns e1rmKg: null for isolation/unknown movements (seed those from a
 * main lift via referenceLift/referencePct instead).
 */
export function seedE1RM({ sex, ageYears, bodyweightKg, liftSlug, experience = "untrained" }) {
  const pattern = LIFT_PATTERN[liftSlug] || null;
  const base = {
    confidence: "low", recommendTest: true, pattern,
    note: "Estimated from age, sex and bodyweight only. Recommended: log one " +
          "calibration set (or enter a known lift) so a measured e1RM replaces this guess.",
  };
  if (!pattern || pattern === "curl") {
    return { ...base, e1rmKg: null,
      note: "No bodyweight standard for this movement. Seed it from a main lift " +
            "via referenceLift + referencePct instead, then autoregulate." };
  }
  const sexKey = sex === "female" ? "female" : "male";
  const mult = EXPERIENCE_MULT[experience] ?? 1.0;
  let e1rmKg = bodyweightKg * UNTRAINED_RATIO[pattern][sexKey] * ageFactor(ageYears) * mult;
  e1rmKg = Math.max(20, Math.round(e1rmKg * 2) / 2);
  let note = base.note;
  if (ageYears < 16) note = "User may be a minor — start with the empty bar / bodyweight and supervise; estimate is advisory only.";
  else if (ageYears > 70) note = "Older beginner — start light, extend warm-ups, consider physician clearance. Estimate is advisory.";
  return { ...base, e1rmKg, note };
}

/* ---------------------------------------------------------------------------
 * 4) Equipment classification + unit-aware loadable rounding.
 * ------------------------------------------------------------------------- */
export const CATEGORY_FLOOR_KG = { barbell: 20, dumbbellPair: 4, machine: 10, cable: 5, bodyweight: 0 };

/** Loadable step per category, per unit system. */
const STEP = {
  kg: { barbell: 2.5, barbellMicro: 1.25, dumbbellPair: 2,   machine: 5,  cable: 5 },
  lb: { barbell: 5,   barbellMicro: 2.5,  dumbbellPair: 5,   machine: 10, cable: 10 }, // in POUNDS
};

/**
 * Load category from the raw `equipment` array in exerciseLibrary. Scans all
 * tokens by priority (the loaded implement is not always the first item).
 * @returns {'barbell'|'dumbbellPair'|'machine'|'cable'|'bodyweight'}
 */
export function classifyEquipment(equipmentArr = []) {
  const t = equipmentArr.join(" | ").toLowerCase();
  if (/dumbbell/.test(t)) return "dumbbellPair";
  if (/barbell|ez bar|\bt bar\b|smith|trap bar|hex bar|kettle/.test(t)) return "barbell";
  if (/cable|pulley|rope cable/.test(t)) return "cable";
  if (/machine|leg press|hack|sled|hammer strength|pec deck|leg extension|leg curl/.test(t)) return "machine";
  if (/bodyweight|ab wheel|dip bar|pull[\s-]?up bar|bench$|^bench|stability ball|band/.test(t)) return "bodyweight";
  return "barbell";
}

/**
 * Round an ideal kg load to what the user can actually put on the implement,
 * IN THE USER'S UNIT SYSTEM.
 * @param {number} weightKg   ideal load (kg)
 * @param {string|string[]} equipment  category or raw equipment array
 * @param {'kg'|'lb'} [units='kg']
 * @param {boolean} [micro=false]  micro-plates for barbell stalls
 * @returns {{ kg:number, display:number, unit:'kg'|'lb' }}
 *   kg = canonical stored value (equals the loadable weight), display = the
 *   number to show (kg or lb).
 */
export function roundLoadable(weightKg, equipment = "barbell", units = "kg", micro = false) {
  const cat = Array.isArray(equipment) ? classifyEquipment(equipment) : equipment;
  if (cat === "bodyweight") return { kg: 0, display: 0, unit: units };
  const table = STEP[units === "lb" ? "lb" : "kg"];
  const step = cat === "barbell" && micro ? table.barbellMicro : (table[cat] ?? table.barbell);
  if (units === "lb") {
    const lb = Math.round(kgToLb(weightKg) / step) * step;
    return { kg: r2(lbToKg(lb)), display: lb, unit: "lb" };
  }
  const kg = Math.round(weightKg / step) * step;
  return { kg: r2(kg), display: r2(kg), unit: "kg" };
}

/** v1-compatible kg-space rounding (used internally where unit is irrelevant). */
export function roundToEquipment(weightKg, equipment = "barbell", micro = false) {
  return roundLoadable(weightKg, equipment, "kg", micro).kg;
}

/* ---------------------------------------------------------------------------
 * 4b) Loading instructions — per-side barbell math + per-dumbbell labeling.
 *     Presentation-only companion to roundLoadable()/classifyEquipment(): it
 *     decides how to tell a lifter to actually load the implement for an
 *     already-rounded display weight. weightKg/weightDisplay stay the
 *     canonical total (barbell) or per-hand (dumbbellPair) number progression
 *     and e1RM math use everywhere else — this reads that number, never
 *     writes it back, and is never part of the estimate1RM/progression path.
 * ------------------------------------------------------------------------- */

/**
 * Default ("empty") implement weight, in the user's OWN unit — native values,
 * not kg-converted, so an lb gym sees the real 45 lb bar (not a converted
 * 44.1 lb) and a per-side number that lands on real lb plates, matching the
 * F9 lb-loadable philosophy already used by roundLoadable's STEP table.
 * Only the Olympic barbell (20 kg / 45 lb) is a true, universal standard —
 * the rest are reasonable defaults, not standards, and vary by gym/brand.
 * `getLoadingInstructions`'s `opts.barWeight` overrides any of these.
 */
export const IMPLEMENT_WEIGHT = {
  kg: { standardBarbell: 20, ezBar: 7.5, trapBar: 25, smithMachine: 10 },
  lb: { standardBarbell: 45, ezBar: 15, trapBar: 55, smithMachine: 25 },
};

/** Smallest real plate each side — used to snap a per-side load to a buildable number. */
const SMALLEST_PLATE = { kg: 1.25, lb: 2.5 };

/** Implements loaded symmetrically on a bar (both sides) — get the ÷2 split. */
const SYMMETRIC_BAR = new Set(["standardBarbell", "ezBar", "trapBar", "smithMachine"]);

/**
 * Finer implement classification for loading instructions ONLY. Kept separate
 * from classifyEquipment()/LoadCategory (which stays coarse — rounding step
 * size only — so every existing progression/rounding call site is untouched).
 * @returns {'standardBarbell'|'ezBar'|'trapBar'|'smithMachine'|'tBar'|
 *   'kettlebell'|'dumbbellPair'|'machine'|'cable'|'bodyweight'}
 */
export function classifyImplement(equipmentArr = []) {
  const t = equipmentArr.join(" | ").toLowerCase();
  if (/dumbbell/.test(t)) return "dumbbellPair";
  if (/kettle/.test(t)) return "kettlebell";
  if (/ez[\s-]?bar/.test(t)) return "ezBar";
  if (/trap bar|hex bar/.test(t)) return "trapBar";
  if (/smith/.test(t)) return "smithMachine";
  if (/\bt[\s-]bar\b/.test(t)) return "tBar";
  if (/barbell/.test(t)) return "standardBarbell";
  if (/cable|pulley|rope cable/.test(t)) return "cable";
  if (/machine|leg press|hack|sled|hammer strength|pec deck|leg extension|leg curl/.test(t)) return "machine";
  if (/bodyweight|ab wheel|dip bar|pull[\s-]?up bar|bench$|^bench|stability ball|band/.test(t)) return "bodyweight";
  return "standardBarbell";
}

/**
 * How to physically load the implement for an already-rounded DISPLAY weight
 * (e.g. PrescribedSet.weightDisplay / ActiveSet.weightDisplay). Pure and
 * stateless — safe to call on every render, including after a manual bump.
 * @param {number|null} weightDisplay  loadable weight in `units` (the
 *   already-rounded number the app shows/logs — NOT necessarily kg)
 * @param {string|string[]} implement  classifyImplement() result, or a raw
 *   equipment array (classified internally)
 * @param {'kg'|'lb'} [units='kg']
 * @param {{ barWeight?: number }} [opts]  override the implement's default
 *   bar weight, in the SAME unit as `units` (e.g. a gym's 15 kg women's bar,
 *   or a known Smith machine's real counterbalance)
 * @returns {{ kind:'perSide'|'perDumbbell'|'passthrough', bar?:number,
 *   perSide?:number, emptyBar?:boolean, text:string } | null} null when
 *   there's nothing to load (bodyweight, or weightDisplay is null).
 */
export function getLoadingInstructions(weightDisplay, implement, units = "kg", opts = {}) {
  const impl = Array.isArray(implement) ? classifyImplement(implement) : implement;
  const u = units === "lb" ? "lb" : "kg";
  // <= 0 covers bodyweight sets (weightDisplay 0) even if `implement` was ever
  // misclassified upstream (e.g. an equipment string the classifier doesn't
  // recognise) — belt-and-suspenders so a bodyweight set can never render a
  // bogus "empty bar" caption.
  if (impl === "bodyweight" || weightDisplay == null || weightDisplay <= 0) return null;

  if (SYMMETRIC_BAR.has(impl)) {
    const bar = opts.barWeight != null ? opts.barWeight : IMPLEMENT_WEIGHT[u][impl];
    if (weightDisplay <= bar + 1e-6) {
      return { kind: "perSide", bar, perSide: 0, emptyBar: true,
        text: `Empty bar (${bar} ${u}) — no plates needed` };
    }
    const smallest = SMALLEST_PLATE[u];
    const perSide = r2(Math.round((weightDisplay - bar) / 2 / smallest) * smallest);
    return { kind: "perSide", bar, perSide, emptyBar: false,
      text: `${perSide} ${u} per side (+ ${bar} ${u} bar)` };
  }

  if (impl === "dumbbellPair") {
    // The number is ALREADY per hand (see resolveWorking's `ideal *= 0.5` and
    // CATEGORY_FLOOR_KG.dumbbellPair, a single-dumbbell floor) — label it,
    // do not halve it again.
    return { kind: "perDumbbell", perSide: weightDisplay, emptyBar: false,
      text: `${weightDisplay} ${u} per dumbbell` };
  }

  // kettlebell, tBar, machine, cable — already a single unambiguous number.
  // tBar is deliberately excluded from the symmetric split: it's loaded on
  // ONE end, not both sides, and how much of the reading is "bar" vs "plates"
  // isn't standardized across landmine attachments vs. plate-loaded lever
  // machines, so it isn't guessed at here.
  return { kind: "passthrough", text: `${weightDisplay} ${u}` };
}

/* ---------------------------------------------------------------------------
 * 5) Parse "sets"/"reps" strings: "3-4", "8-12", "20", "Failure", "AMRAP",
 *    "10 Each", "40-80 Yards", "12, 10, 8, 6", "5/3/1", "30 sec".
 * ------------------------------------------------------------------------- */
export function parseRange(str) {
  if (str == null) return { min: null, max: null, repsPerSet: null, special: null };
  const s = String(str).trim();
  const special = /failure|amrap|amqrap|amprap/i.test(s) ? "amrap"
    : /each/i.test(s) ? "perSide"
    : /yard|sec|min/i.test(s) ? "duration" : null;
  if (s.includes(",") || /^\d+(\s*\/\s*\d+)+$/.test(s)) {
    const repsPerSet = s.split(/[,/]/).map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
    if (repsPerSet.length > 1) {
      return { min: Math.min(...repsPerSet), max: Math.max(...repsPerSet), repsPerSet, special };
    }
  }
  const m = s.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return { min: +m[1], max: +m[2], repsPerSet: null, special };
  const one = s.match(/(\d+)/);
  if (one) return { min: +one[1], max: +one[1], repsPerSet: null, special };
  return { min: null, max: null, repsPerSet: null, special };
}

/* ---------------------------------------------------------------------------
 * 6) Rep-band keys + exerciseState migration.
 *    Working weights are stored PER (exercise, rep band): the same slug at
 *    5 reps and at 20 reps are different loads (M&S Full Body squats, A/B
 *    intensity days, etc.). Band = the exercise instance's anchor rep target.
 * ------------------------------------------------------------------------- */
export const bandKey = (anchorReps) => "b" + (anchorReps == null ? "x" : anchorReps);

/**
 * Migrate a v1 exerciseState entry ({workingKg,...}) to the v2 shape
 * ({working:{<band>:kg}, nextReps:{}, ...}). Idempotent; mutates and returns.
 * A legacy single weight is kept under "_any" and adopted by the first band
 * that reads it (then re-written under that band by progression).
 */
export function migrateExerciseState(st) {
  if (!st) return st;
  if (!st.working) st.working = {};
  if (st.workingKg != null && st.working._any == null && Object.keys(st.working).length === 0) {
    st.working._any = st.workingKg;
  }
  delete st.workingKg;
  if (!st.nextReps) st.nextReps = {};
  st.stallCount = st.stallCount || 0;
  return st;
}

/** Read a band's working weight, falling back to a legacy "_any" value. */
export function readWorking(st, band) {
  if (!st || !st.working) return null;
  if (st.working[band] != null) return st.working[band];
  if (st.working._any != null) return st.working._any;
  return null;
}

/** Write a band's working weight (also clears legacy "_any"). */
export function writeWorking(st, band, kg) {
  if (!st.working) st.working = {};
  st.working[band] = kg;
  delete st.working._any;
  return st;
}

/** ISO week key "2026-W28" — used to gate weekly progression (Bill Starr). */
export function isoWeekKey(dateLike) {
  const d = dateLike ? new Date(dateLike) : new Date();
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
  return t.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
}

export default {
  lbToKg, kgToLb, estimate1RM, effectiveReps, epley1RM, brzycki1RM,
  weightForReps, repsToPercent, ageFactor, seedE1RM, classifyEquipment,
  roundLoadable, roundToEquipment, parseRange, bandKey, migrateExerciseState,
  readWorking, writeWorking, isoWeekKey, CATEGORY_FLOOR_KG, TRUST_REPS_MAX,
  classifyImplement, getLoadingInstructions, IMPLEMENT_WEIGHT,
};
