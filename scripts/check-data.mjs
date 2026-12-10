// Command-line check for Surveillance Explorer graph files.
// Usage: node scripts/check-data.mjs [path-to-graph.json] [--verbose]
// With no path, checks every graphs/<id>/graph.json and that graphs/index.json
// is up to date (regenerate it with scripts/index-graphs.mjs).
// Exits with code 1 if any error is found; warnings don't fail the check.

import { readFileSync, existsSync } from "node:fs";
import { checkData } from "../data-check.js";
import { graphPaths, buildIndex, INDEX_PATH } from "./graph-index.mjs";

const args = process.argv.slice(2);
const given = args.find((a) => !a.startsWith("--"));
const verbose = args.includes("--verbose");

function checkFile(path, inRepo = false) {
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    console.error(`ERROR: ${path} could not be read as JSON: ${e.message}`);
    return 1;
  }
  const { errors, warnings, counts, uncitedEdges, noReasoning } = checkData(data);
  if (inRepo && data?.provenance === "custom") {
    errors.push("graphs in the repo must have provenance human or ai, not custom.");
  }
  for (const e of errors) console.log(`ERROR: ${e}`);
  for (const w of warnings) console.log(`warning: ${w}`);
  if (verbose && uncitedEdges?.length) console.log(`  uncited edges: ${uncitedEdges.join(", ")}`);
  if (verbose && noReasoning?.length) console.log(`  no reasoning: ${noReasoning.join(", ")}`);

  const byKind = Object.entries(counts.epistemology)
    .filter(([, n]) => n)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ");
  console.log(`\n${path}: ${counts.nodes} nodes, ${counts.edges} edges, ${counts.excerpts} excerpts` +
    (byKind ? ` (epistemology: ${byKind})` : "") +
    `; ${errors.length} error(s), ${warnings.length} warning(s).\n`);
  return errors.length;
}

let failures = 0;
if (given) {
  failures += checkFile(given);
} else {
  const paths = graphPaths();
  if (!paths.length) {
    console.log("ERROR: no graphs/<id>/graph.json files found.");
    failures++;
  }
  for (const { path } of paths) failures += checkFile(path, true);
  try {
    const expected = buildIndex();
    const actual = existsSync(INDEX_PATH) ? readFileSync(INDEX_PATH, "utf8") : "";
    if (actual !== expected) {
      console.log(`ERROR: ${INDEX_PATH} is out of date. Run: node scripts/index-graphs.mjs`);
      failures++;
    }
  } catch (e) {
    console.log(`ERROR: could not build ${INDEX_PATH}: ${e.message}`);
    failures++;
  }
}
process.exit(failures ? 1 : 0);
