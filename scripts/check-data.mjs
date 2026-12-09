// Command-line check for Surveillance Explorer data files.
// Usage: node scripts/check-data.mjs [path-to-data.json] [--verbose]
// Exits with code 1 if any error is found; warnings don't fail the check.

import { readFileSync } from "node:fs";
import { checkData } from "../data-check.js";

const args = process.argv.slice(2);
const path = args.find((a) => !a.startsWith("--")) ?? "data.json";
const verbose = args.includes("--verbose");

let data;
try {
  data = JSON.parse(readFileSync(path, "utf8"));
} catch (e) {
  console.error(`ERROR: ${path} could not be read as JSON: ${e.message}`);
  process.exit(1);
}

const { errors, warnings, counts, uncitedEdges } = checkData(data);
for (const e of errors) console.log(`ERROR: ${e}`);
for (const w of warnings) console.log(`warning: ${w}`);
if (verbose && uncitedEdges.length) console.log(`  uncited edges: ${uncitedEdges.join(", ")}`);
console.log(`\n${path}: ${counts.nodes} nodes, ${counts.edges} edges, ${counts.excerpts} excerpts; ` +
  `${errors.length} error(s), ${warnings.length} warning(s).`);
process.exit(errors.length ? 1 : 0);
