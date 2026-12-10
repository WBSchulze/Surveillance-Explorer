// Regenerates graphs/index.json, the list of graphs the site's picker shows.
// Usage: node scripts/index-graphs.mjs   (run from the repo root)
import { writeFileSync } from "node:fs";
import { buildIndex, INDEX_PATH } from "./graph-index.mjs";

writeFileSync(INDEX_PATH, buildIndex());
console.log(`Wrote ${INDEX_PATH}.`);
