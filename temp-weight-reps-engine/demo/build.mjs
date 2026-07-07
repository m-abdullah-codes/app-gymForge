/**
 * build.mjs — assemble a single self-contained demo/index.html.
 * Inlines the REAL engine (weight-rep-engine.js + weight-rep-prescription.mjs)
 * + app-core + the enriched dataset into index.template.html. Each module is
 * wrapped in its own IIFE that returns its exports (imports destructured from
 * prior namespaces), so it runs as a plain <script> from file:// with no module
 * loader and no cross-module scope collisions.
 *
 * Run:  node demo/build.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(p, "utf8");

// Line-anchored only — a bare /import…from/ regex matches the word "import" inside
// block comments (e.g. app-core's "node tests import it directly") and eats through
// the next real import, leaving an unclosed comment that comments out r2/norm.
const stripImports = (s) => s.replace(/^import[\s\S]*?from\s*["'][^"']*["'];\s*$/gm, "");
const stripExports = (s) => s.replace(/export\s+default[^;]*;/g, "").replace(/\bexport\s+/g, "");

/** Wrap a stripped module body in an IIFE: inject import bindings, return exports. */
function moduleIIFE(nsVar, body, importLines, exportNames) {
  const imports = importLines.join("\n");
  const ret = "return { " + exportNames.join(", ") + " };";
  return "const " + nsVar + " = (function(){\n" + imports + "\n" + body + "\n" + ret + "\n})();";
}

/* 1) Engine — drop the node-only self-test (isMainModule / import.meta / process). */
let engine = read(path.join(ROOT, "weight-rep-engine.js"));
engine = engine.replace(/\nfunction isMainModule\(\)[\s\S]*$/, "\n");
engine = stripExports(engine);
const ENGINE_EXPORTS = ["lbToKg","kgToLb","estimate1RM","epley1RM","brzycki1RM","weightForReps","seedE1RM","ageFactor","repsToPercent","classifyEquipment","roundToEquipment","parseRange"];
const engineIIFE = moduleIIFE("__ENGINE", engine, [], ENGINE_EXPORTS);

/* 2) Prescription engine. */
let presc = stripExports(stripImports(read(path.join(ROOT, "weight-rep-prescription.mjs"))));
const PRESC_EXPORTS = ["getPrescription","applyProgression"];
const prescIIFE = moduleIIFE("__PRESC", presc,
  ["const { estimate1RM, weightForReps, seedE1RM, classifyEquipment, roundToEquipment, kgToLb } = __ENGINE;"],
  PRESC_EXPORTS);

/* 3) App core. */
let core = stripExports(stripImports(read(path.join(__dirname, "app-core.mjs"))));
const CORE_EXPORTS = ["mapQuizToEnriched","knownLiftE1RM","buildProfile","simulateLoggedSets","projectProgram","FEEDBACK","feedbackToLoggedSet","adjustWeightForFeedback","adjustSetsForFeedback","recalibrateLift","finishExercise"];
const coreIIFE = moduleIIFE("__CORE", core,
  ["const { getPrescription, applyProgression } = __PRESC;",
   "const { estimate1RM, roundToEquipment, classifyEquipment } = __ENGINE;"],
  CORE_EXPORTS);

/* Expose the symbols the UI uses into the flat script scope. */
const expose =
  "const { lbToKg, kgToLb, estimate1RM, weightForReps, seedE1RM, ageFactor, repsToPercent, classifyEquipment, roundToEquipment, parseRange } = __ENGINE;\n" +
  "const { getPrescription, applyProgression } = __PRESC;\n" +
  "const { mapQuizToEnriched, knownLiftE1RM, buildProfile, simulateLoggedSets, projectProgram, FEEDBACK, feedbackToLoggedSet, adjustWeightForFeedback, adjustSetsForFeedback, recalibrateLift, finishExercise } = __CORE;";

const engineBlock = "/* ===== inlined engine + prescription + app-core (IIFE-wrapped) ===== */\n"
  + engineIIFE + "\n" + prescIIFE + "\n" + coreIIFE + "\n" + expose;

const enriched = read(path.join(ROOT, "plans.enriched.json"));
const dataBlock = "/* ===== enriched dataset (inlined) ===== */\nconst ENRICHED = " + enriched + ";";
const ui = read(path.join(__dirname, "app-ui.js"));

let html = read(path.join(__dirname, "index.template.html"));
html = html.replace("/*__ENGINE__*/", () => engineBlock)
           .replace("/*__DATA__*/", () => dataBlock)
           .replace("/*__APPUI__*/", () => ui);

const outPath = path.join(__dirname, "index.html");
fs.writeFileSync(outPath, html);
const leak = (/\bimport\.meta\b/.test(html) ? "import.meta " : "") + (/^\s*import\s+\{/m.test(html) ? "import " : "") + (/\bexport\s+(const|function|default)/.test(html) ? "export " : "");
console.log("Wrote demo/index.html (" + (html.length / 1024).toFixed(0) + " KB)  module-syntax leak: " + (leak.trim() || "none"));

const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
if (!script) throw new Error("build: no <script> block in index.html");
new Function(script); // syntax check
const stub = {
  scrollTo() {},
  localStorage: { _:{}, getItem(k){ return this._[k] ?? null; }, setItem(k,v){ this._[k]=v; } },
  document: {
    getElementById: () => ({ innerHTML:"", classList:{ add(){}, remove(){} }, addEventListener(){} }),
    querySelector: () => null, querySelectorAll: () => [],
  },
  location: { hash:"" },
};
new Function("window","document","localStorage", script)(stub, stub.document, stub.localStorage);
console.log("Boot check: OK");

/*
 * --- note for Claude (post-limit handoff) ---
 * The IIFE wrapping was correct; the boot failure was NOT r2/TDZ scoping between modules.
 * stripImports used /import[\s\S]*?from/ globally, which matched the word "import" inside
 * app-core.mjs's header comment ("node tests import it directly") and deleted through the
 * first real import line — including the comment's closing delimiter — leaving r2/norm/STOP inside
 * an unclosed block comment. Fix: anchor stripImports to line-start (^…$ with /m).
 * Rebuild + boot check now run at end of this script; all 7 app-core tests still pass via
 * node demo/app-core.test.mjs. Demo is ready: open demo/index.html (file://, no server).
 */
