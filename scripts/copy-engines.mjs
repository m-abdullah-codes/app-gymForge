import fs from "fs";
import path from "path";

function copyFix(srcDir, files, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const f of files) {
    const src = path.join(srcDir, `${f}.mjs`);
    const dest = path.join(destDir, `${f}.js`);
    let content = fs.readFileSync(src, "utf8");
    content = content.replace(/(from\s+["'][^"']+)\.mjs(["'])/g, "$1.js$2");
    fs.writeFileSync(dest, content);
    console.log("wrote", dest);
  }
}

const root = process.cwd();
const wreSrc = path.join(root, "research/weight-reps-algorithms/03-algorithms");
copyFix(wreSrc, ["engine-core", "prescription", "progression", "calibration", "index"], path.join(root, "src/engines/wre"));
fs.copyFileSync(path.join(wreSrc, "index.d.ts"), path.join(root, "src/engines/wre/index.d.ts"));

const mealSrc = path.join(root, "research/meals-algorithm/03-algorithms");
copyFix(mealSrc, ["engine-core", "targets", "planner", "interactions", "index"], path.join(root, "src/engines/meal-engine"));
fs.copyFileSync(path.join(mealSrc, "index.d.ts"), path.join(root, "src/engines/meal-engine/index.d.ts"));

fs.copyFileSync(
  path.join(wreSrc, "plans.enriched.v2.json"),
  path.join(root, "src/data/plans.enriched.v2.json")
);
fs.copyFileSync(
  path.join(mealSrc, "food-db.v2.json"),
  path.join(root, "src/data/food-db.json")
);

console.log("done");
