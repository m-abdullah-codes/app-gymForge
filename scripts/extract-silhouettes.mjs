/**
 * Extracts the raw SVG markup in temp-svgs/*.html into JSON path data the app
 * renders directly with react-native-svg <Path> elements (no runtime XML
 * parsing, no reliance on embedded CSS classes — fills are driven from state).
 *
 * Output: src/data/silhouettes/{male|female}-{front|back}.json
 *   { viewBox: string, paths: [{ id: string, d: string, fillRule?: "evenodd" }] }
 *
 * Run: node scripts/extract-silhouettes.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "temp-svgs");
const OUT = join(root, "src", "data", "silhouettes");
mkdirSync(OUT, { recursive: true });

const FILES = ["male-front", "male-back", "female-front", "female-back"];

for (const name of FILES) {
  const svg = readFileSync(join(SRC, `${name}.html`), "utf8");

  const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1];
  if (!viewBox) throw new Error(`${name}: no viewBox found`);

  // Each <path ... /> element; attributes may span lines.
  const paths = [];
  const pathRe = /<path\b([\s\S]*?)\/>/g;
  let m;
  while ((m = pathRe.exec(svg))) {
    const attrs = m[1];
    const id = attrs.match(/\bid="([^"]+)"/)?.[1];
    const d = attrs.match(/\bd="([^"]+)"/)?.[1];
    const fillRule = attrs.match(/\bfill-rule="([^"]+)"/)?.[1];
    if (!id || !d) throw new Error(`${name}: path missing id or d`);
    paths.push(fillRule ? { id, d, fillRule } : { id, d });
  }
  if (!paths.length) throw new Error(`${name}: no paths extracted`);

  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ viewBox, paths }));
  console.log(`${name}: viewBox=${viewBox} paths=[${paths.map((p) => p.id).join(", ")}]`);
}
