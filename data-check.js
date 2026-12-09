// Checks Surveillance Explorer data for structural problems.
// Works in browsers and in Node: no imports, no file or network access.
//
//   import { checkData } from "./data-check.js";
//   const { errors, warnings, counts } = checkData(parsedJson);
//
// Errors are problems that break the graph or silently change what it shows.
// Warnings are gaps in the evidence (uncited nodes or edges, unused excerpts).

export const NODE_CLASSES = ["observation", "identity", "response"];

export function checkData(data) {
  const errors = [];
  const warnings = [];
  const counts = { nodes: 0, edges: 0, excerpts: 0 };
  const uncitedEdges = [];

  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    errors.push("The file must contain a JSON object with `excerpts` and `elements`.");
    return { errors, warnings, counts, uncitedEdges };
  }

  const excerpts = data.excerpts ?? {};
  const elements = data.elements ?? [];
  if (typeof excerpts !== "object" || Array.isArray(excerpts)) {
    errors.push("`excerpts` must be an object keyed by excerpt ID.");
  }
  if (!Array.isArray(elements)) {
    errors.push("`elements` must be a list.");
    return { errors, warnings, counts, uncitedEdges };
  }

  const nodes = [];
  const edges = [];
  elements.forEach((el, i) => {
    const d = el?.data;
    if (!d || typeof d !== "object") errors.push(`elements[${i}] has no "data" object.`);
    else if ("source" in d || "target" in d) edges.push({ i, d });
    else nodes.push({ i, d });
  });

  // Nodes
  const nodeIds = new Set();
  for (const { i, d } of nodes) {
    const where = `Node "${d.id ?? `elements[${i}]`}"`;
    if (!d.id) errors.push(`elements[${i}]: node has no id.`);
    else if (nodeIds.has(d.id)) errors.push(`${where}: duplicate node id.`);
    else nodeIds.add(d.id);
    if (!d.label) errors.push(`${where}: missing label.`);
    if (!NODE_CLASSES.includes(d.class)) {
      errors.push(`${where}: class must be one of ${NODE_CLASSES.join(", ")} (got "${d.class}").`);
    }
    if (!d.description) warnings.push(`${where}: no description.`);
    if (!d.references?.length) warnings.push(`${where}: cites no excerpts.`);
  }

  // Edges
  const edgeKeys = new Map();
  for (const { i, d } of edges) {
    const bi = d.direction === "bi";
    const id = d.id ?? `${d.source}${bi ? "<->" : "->"}${d.target}`;
    const where = `Edge "${id}"`;
    if (!nodeIds.has(d.source)) errors.push(`${where}: source "${d.source}" is not a node.`);
    if (!nodeIds.has(d.target)) errors.push(`${where}: target "${d.target}" is not a node.`);
    if (d.direction !== undefined && d.direction !== "bi") {
      errors.push(`${where}: direction must be "bi" or absent.`);
    }
    // For two-way edges, the same pair in either order is a duplicate.
    const key = bi ? [d.source, d.target].sort().join("<->") : `${d.source}->${d.target}`;
    if (edgeKeys.has(key)) {
      errors.push(`${where}: duplicate of elements[${edgeKeys.get(key)}]; the graph would silently drop one.`);
    } else {
      edgeKeys.set(key, i);
    }
    if (!d.references?.length) uncitedEdges.push(id);
  }
  if (uncitedEdges.length) {
    warnings.push(`${uncitedEdges.length} of ${edges.length} edges cite no excerpts.`);
  }

  // References and excerpts
  const used = new Set();
  for (const { d } of [...nodes, ...edges]) {
    for (const ref of d.references ?? []) {
      used.add(ref);
      if (!(ref in excerpts)) {
        errors.push(`"${d.id ?? `${d.source}->${d.target}`}" cites missing excerpt "${ref}".`);
      }
    }
  }
  for (const [key, ex] of Object.entries(excerpts)) {
    if (!ex?.text) errors.push(`Excerpt "${key}": missing text.`);
    if (!ex?.url) errors.push(`Excerpt "${key}": missing url.`);
    else if (!/^https?:\/\//.test(ex.url)) errors.push(`Excerpt "${key}": url is not http(s).`);
    if (!ex?.title) warnings.push(`Excerpt "${key}": missing title.`);
    if (!used.has(key)) warnings.push(`Excerpt "${key}": not cited by any node or edge.`);
  }

  counts.nodes = nodes.length;
  counts.edges = edges.length;
  counts.excerpts = Object.keys(excerpts).length;
  return { errors, warnings, counts, uncitedEdges };
}
