/**
 * weight-rep-engine.js
 * ---------------------------------------------------------------------------
 * Foundational, dependency-free helpers for turning a rep target into a weight.
 *
 * What's implemented here (the parts that are well-defined and shared by every
 * plan): 1RM estimation, the cold-start 1RM guess for never-trained users,
 * reps<->%1RM conversion, unit conversion, and equipment rounding.
 *
 * What is intentionally NOT here: the full per-plan prescription + progression
 * engine (the 5 models M1-M5). That is the developers' job — see
 * DEV_BRIEF_weights_reps.md. These functions are the primitives that engine
 * calls.
 *
 * Units: ALL math is in KILOGRAMS. The research coefficients are calibrated in kg
 * (arXiv:2603.17495). Convert lbs -> kg on the way in, kg -> lbs on the way out.
 * ===========================================================================
 */

const LB_PER_KG = 2.2046226218;
export const lbToKg = (lb) => lb / LB_PER_KG;
export const kgToLb = (kg) => kg * LB_PER_KG;

/* ---------------------------------------------------------------------------
 * 1) e1RM — research weight-dependent equation (PRIMARY).
 *    1RM = w * (1 + (r-1)^0.85 / k(w)),  k(w) = -2.55 + 4.58*ln(w), floor 0.5.
 *    Source: arXiv:2603.17495 (303,494 near-failure sets; 17-22% more
 *    internally consistent than Epley/Brzycki/Wathen/Mayhew).
 * ------------------------------------------------------------------------- */
const research = { alpha: 0.85, a: -2.55, b: 4.58, kFloor: 0.5 };

/**
 * Estimate one-rep max from a near-failure set.
 * @param {number} weightKg - load used (kg). MUST be kg.
 * @param {number} reps     - reps completed at/near failure (RIR ~0-1).
 * @returns {number} estimated 1RM in kg.
 */
export function estimate1RM(weightKg, reps) {
  if (!(weightKg > 0) || !(reps >= 1)) {
    throw new Error("estimate1RM: weightKg must be > 0 and reps >= 1");
  }
  if (reps === 1) return weightKg;                 // a true single = the 1RM
  const k = Math.max(research.kFloor, research.a + research.b * Math.log(weightKg));
  return weightKg * (1 + Math.pow(reps - 1, research.alpha) / k);
}

/** Familiar fallbacks — for sanity-checks/cross-display only, not primary. */
export const epley1RM   = (w, r) => w * (1 + r / 30);
export const brzycki1RM = (w, r) => w * 36 / (37 - r);

/**
 * Invert the research equation: weight that should yield `reps` at a given 1RM.
 * Closed-form because k(w) depends on w, so we solve numerically (monotonic).
 * @returns {number} target working weight in kg (un-rounded).
 */
export function weightForReps(e1rmKg, reps) {
  if (reps <= 1) return e1rmKg;
  let lo = 0.0001, hi = e1rmKg;                    // 1RM is the upper bound
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    (estimate1RM(mid, reps) > e1rmKg) ? (hi = mid) : (lo = mid);
  }
  return (lo + hi) / 2;
}

/* ---------------------------------------------------------------------------
 * 2) Cold start — guess a 1RM for someone who has NEVER trained.
 *    Uses untrained bodyweight-strength standards, scaled by sex and age.
 *    This is a LOW-CONFIDENCE seed. Always surface `recommendTest: true`:
 *    we recommend the user perform a calibration set so the real e1RM replaces
 *    this within the first 1-2 sessions.
 * ------------------------------------------------------------------------- */

// Untrained 1RM as a fraction of bodyweight (rough, conservative). Keyed by the
// movement pattern; map slugs -> pattern in LIFT_PATTERN below.
const UNTRAINED_RATIO = {
  squat:    { male: 0.75, female: 0.55 },
  hinge:    { male: 1.00, female: 0.65 },   // deadlift / RDL
  benchPress:{ male: 0.50, female: 0.32 },
  overhead: { male: 0.35, female: 0.22 },
  row:      { male: 0.50, female: 0.35 },
  pulldown: { male: 0.55, female: 0.40 },
  curl:     { male: 0.18, female: 0.10 },   // isolation; prefer deriving from a main lift
};

// Map common exercise slugs to a pattern. Unknown slugs -> null (caller should
// instead seed accessories from a main lift via referenceLift+referencePct).
const LIFT_PATTERN = {
  "back-squat": "squat", "front-squat": "squat", "leg-press": "squat",
  "deadlift": "hinge", "romanian-deadlift": "hinge", "dumbbell-romanian-deadlift": "hinge",
  "barbell-bench-press": "benchPress", "dumbbell-bench-press": "benchPress",
  "barbell-incline-bench-press": "benchPress", "dumbbell-incline-bench-press": "benchPress",
  "barbell-shoulder-press": "overhead", "dumbbell-shoulder-press": "overhead", "standing-press": "overhead",
  "bent-over-barbell-row": "row", "dumbbell-row": "row", "cable-row": "row",
  "lat-pulldown": "pulldown", "pull-up": "pulldown",
  "barbell-curl": "curl", "dumbbell-bicep-curl": "curl",
};

/**
 * Age multiplier. Strength peaks ~20-30, then declines (~sarcopenia).
 * Smoothly interpolated; conservative at the extremes.
 */
export function ageFactor(ageYears) {
  const pts = [[18, 0.90], [25, 1.00], [30, 1.00], [40, 0.95],
               [50, 0.88], [60, 0.80], [70, 0.70], [80, 0.60]];
  if (ageYears <= pts[0][0]) return pts[0][1];
  if (ageYears >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, f0] = pts[i], [a1, f1] = pts[i + 1];
    if (ageYears >= a0 && ageYears <= a1) {
      return f0 + (f1 - f0) * (ageYears - a0) / (a1 - a0);
    }
  }
  return 1.0;
}

// Experience multipliers relative to "untrained". This branch is for people who
// have never trained, but the param lets the same fn seed returning lifters.
const EXPERIENCE_MULT = { untrained: 1.0, beginner: 1.2, intermediate: 1.55, advanced: 2.0 };

/**
 * Cold-start 1RM estimate for a never-trained user.
 * @param {Object} p
 * @param {('male'|'female')} p.sex
 * @param {number} p.ageYears
 * @param {number} p.bodyweightKg
 * @param {string} p.liftSlug          - exercise slug from excercises.json
 * @param {string} [p.experience='untrained']
 * @returns {{ e1rmKg:number|null, confidence:'low', recommendTest:true,
 *            pattern:string|null, note:string }}
 */
export function seedE1RM({ sex, ageYears, bodyweightKg, liftSlug, experience = "untrained" }) {
  const pattern = LIFT_PATTERN[liftSlug] || null;
  const base = {
    confidence: "low", recommendTest: true, pattern,
    note: "Estimated from age, sex and bodyweight only. Recommended: log one " +
          "calibration set so the measured e1RM replaces this guess.",
  };

  // Accessory/isolation or unknown movement: don't guess from bodyweight —
  // the engine should derive these from a main lift (referenceLift/referencePct).
  if (!pattern || pattern === "curl") {
    return { ...base, e1rmKg: null,
      note: "No bodyweight standard for this movement. Seed it from a main " +
            "lift via referenceLift + referencePct instead, then autoregulate." };
  }

  const sexKey = sex === "female" ? "female" : "male";
  const ratio = UNTRAINED_RATIO[pattern][sexKey];
  const mult = EXPERIENCE_MULT[experience] ?? 1.0;
  let e1rmKg = bodyweightKg * ratio * ageFactor(ageYears) * mult;

  // Never seed below an empty olympic bar for barbell lifts; round to 0.5 kg.
  e1rmKg = Math.max(20, Math.round(e1rmKg * 2) / 2);

  // Safety notes at the extremes (do not block — just flag).
  let note = base.note;
  if (ageYears < 16) note = "User may be a minor — start with the empty bar / bodyweight and supervise; this estimate is advisory only.";
  else if (ageYears > 70) note = "Older beginner — start light, extend warm-ups, and consider clearance from a physician. Estimate is advisory.";

  return { ...base, e1rmKg, note };
}

/* ---------------------------------------------------------------------------
 * 3) Reps <-> %1RM table (Epley-consistent) for percentage-based plans (M5).
 * ------------------------------------------------------------------------- */
const REP_PCT = { 1:1.00,2:0.97,3:0.94,4:0.92,5:0.89,6:0.86,7:0.83,8:0.81,
                  9:0.78,10:0.75,11:0.73,12:0.71,13:0.69,14:0.67,15:0.65 };
export function repsToPercent(reps) {
  if (reps <= 1) return 1.0;
  if (REP_PCT[reps]) return REP_PCT[reps];
  return Math.max(0.5, 1 / (1 + reps / 30));        // Epley-style extrapolation
}

/* ---------------------------------------------------------------------------
 * 4) Equipment classification + rounding — never prescribe an unloadable weight.
 *    Category: 'barbell' | 'dumbbellPair' | 'machine' | 'cable' | 'bodyweight'
 * ------------------------------------------------------------------------- */
const INCREMENT_KG = { barbell: 2.5, barbellMicro: 1.25, dumbbellPair: 2, machine: 5, cable: 5, bodyweight: 0 };

/**
 * Classify the raw `equipment` array from excercises.json -> exerciseLibrary
 * into a load category. Scans ALL tokens by priority (the loaded implement is
 * not always the first item, e.g. ["Preacher Curl Bench","EZ Bar"] -> barbell).
 * @param {string[]} equipmentArr  e.g. ["Barbell","Flat Bench"], ["Cable Machine"]
 * @returns {'barbell'|'dumbbellPair'|'machine'|'cable'|'bodyweight'}
 */
export function classifyEquipment(equipmentArr = []) {
  const t = equipmentArr.join(" | ").toLowerCase();
  if (/dumbbell/.test(t)) return "dumbbellPair";
  if (/barbell|ez bar|\bt bar\b|smith|trap bar|hex bar/.test(t)) return "barbell";
  if (/cable|pulley|rope cable/.test(t)) return "cable";
  if (/machine|leg press|hack|sled|hammer strength|pec deck|leg extension|leg curl/.test(t)) return "machine";
  if (/bodyweight|ab wheel|dip bar|pull-?up bar|bench$|^bench/.test(t)) return "bodyweight";
  return "barbell"; // safe default
}

/**
 * Round to the nearest loadable increment.
 * @param {number} weightKg
 * @param {string|string[]} equipment  category string OR the raw equipment array
 * @param {boolean} [micro=false]      use 1.25 kg micro-plates for barbell stalls
 */
export function roundToEquipment(weightKg, equipment = "barbell", micro = false) {
  const cat = Array.isArray(equipment) ? classifyEquipment(equipment) : equipment;
  if (cat === "bodyweight") return 0;
  const step = cat === "barbell" && micro ? INCREMENT_KG.barbellMicro : (INCREMENT_KG[cat] ?? 2.5);
  return Math.round(weightKg / step) * step;
}

/* ---------------------------------------------------------------------------
 * 5) Parse the "sets"/"reps" strings from excercises.json ("3-4", "8-12",
 *    "20", "Failure", "AMRAP", "10 Each", "40-80 Yards").
 * ------------------------------------------------------------------------- */
export function parseRange(str) {
  if (str == null) return { min: null, max: null, repsPerSet: null, special: null };
  const s = String(str).trim();
  const special = /failure|amrap|amqrap/i.test(s) ? "amrap"
                : /each/i.test(s) ? "perSide"
                : /yard|sec|min/i.test(s) ? "duration" : null;
  // Per-set ladder: comma list "12, 10, 8, 6" (pyramids) or slash "5/3/1", "5/3/8" (waves).
  if (s.includes(",") || /^\d+(\s*\/\s*\d+)+$/.test(s)) {
    const repsPerSet = s.split(/[,/]/).map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
    if (repsPerSet.length > 1) {
      return { min: Math.min(...repsPerSet), max: Math.max(...repsPerSet), repsPerSet, special };
    }
  }
  const m = s.match(/(\d+)\s*[-–]\s*(\d+)/);          // range "8-12"
  if (m) return { min: +m[1], max: +m[2], repsPerSet: null, special };
  const one = s.match(/(\d+)/);                        // single "20"
  if (one) return { min: +one[1], max: +one[1], repsPerSet: null, special };
  return { min: null, max: null, repsPerSet: null, special };
}

/* ---------------------------------------------------------------------------
 * Quick self-check (run: node weight-rep-engine.js)
 * ------------------------------------------------------------------------- */
function isMainModule() {
  if (typeof process === "undefined" || !process.argv || !process.argv[1]) return false;
  try {
    // import.meta.url is a file URL: file:///D:/My%20Folder/file.js  (encoded, forward slashes)
    const here = decodeURIComponent(new URL(import.meta.url).pathname)
      .replace(/^\/([A-Za-z]:)/, "$1");            // strip leading slash before Windows drive
    return here.replace(/\\/g, "/").toLowerCase()
      === process.argv[1].replace(/\\/g, "/").toLowerCase();
  } catch { return false; }
}

if (isMainModule()) {
  const r2 = (x) => Math.round(x * 10) / 10;
  console.log("bench 70kg x8  e1RM =", r2(estimate1RM(70, 8)), "kg (expect ~91.7)");
  console.log("squat 80kg x5  e1RM =", r2(estimate1RM(80, 5)), "kg");
  console.log("single 100kg   e1RM =", r2(estimate1RM(100, 1)), "kg (expect 100)");
  console.log("weightForReps(91.7,8) =", r2(weightForReps(estimate1RM(70,8), 8)), "kg (expect ~70)");
  console.log("seed squat, M/30/80kg =", seedE1RM({ sex:"male", ageYears:30, bodyweightKg:80, liftSlug:"back-squat" }));
  console.log("seed bench, F/55/65kg =", seedE1RM({ sex:"female", ageYears:55, bodyweightKg:65, liftSlug:"barbell-bench-press" }));
  console.log("seed curl (should be null) =", seedE1RM({ sex:"male", ageYears:30, bodyweightKg:80, liftSlug:"barbell-curl" }).e1rmKg);
}
