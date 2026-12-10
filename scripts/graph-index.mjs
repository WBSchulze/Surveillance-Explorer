// Shared by index-graphs.mjs and check-data.mjs: builds the graphs/index.json manifest.
import { readdirSync, readFileSync, existsSync } from "node:fs";

export const GRAPHS_DIR = "graphs";
export const INDEX_PATH = "graphs/index.json";

// Paths of every graphs/<id>/graph.json, sorted by id.
export function graphPaths() {
  if (!existsSync(GRAPHS_DIR)) return [];
  return readdirSync(GRAPHS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(`${GRAPHS_DIR}/${d.name}/graph.json`))
    .map((d) => d.name)
    .sort()
    .map((id) => ({ id, path: `${GRAPHS_DIR}/${id}/graph.json` }));
}

// The manifest as a string, exactly as it should be on disk.
export function buildIndex() {
  const graphs = graphPaths().map(({ id, path }) => {
    const data = JSON.parse(readFileSync(path, "utf8"));
    return { id, title: data.title ?? id, provenance: data.provenance ?? null, path };
  });
  return JSON.stringify({ graphs }, null, "\t") + "\n";
}
