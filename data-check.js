// Checks Surveillance Explorer data for structural problems.
// Works in browsers and in Node: no imports, no file or network access.
//
//   import { checkData } from "./data-check.js";
//   const { errors, warnings, counts } = checkData(parsedJson);
//
// Errors are problems that break the graph or silently change what it shows.
// Warnings are gaps in the evidence (uncited or unclassified elements, unused excerpts).
//
// Every node and edge should carry:
//   epistemology: how we know it (see EPISTEMOLOGY below)
//   reasoning:    why it's in the graph, e.g. "Directly stated in sources", or the
//                 engineering argument for a Speculated element
// Elements that aren't Speculated should cite excerpts in `references`.

export const NODE_CLASSES = ["observation", "identity", "response"];

export const EPISTEMOLOGY = {
  "Official": "Official source, directly addressing surveillance, privacy or data",
  "Insider": "Inside source, but a peripheral comment, not the purpose of the document",
  "Outsider": "Outside source",
  "Speculated": "Systems-engineering judgment, without citations",
};

// human / ai: graphs in the repo. custom: graphs saved from the site.
export const PROVENANCE = ["human", "ai", "custom"];

export function checkData(data) {
  const errors = [];
  const warnings = [];
  const counts = {
    nodes: 0, edges: 0, excerpts: 0,
    epistemology: Object.fromEntries([...Object.keys(EPISTEMOLOGY), "unclassified"].map((k) => [k, 0])),
  };
  const uncitedEdges = [];
  const noReasoning = [];

  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    errors.push("The file must contain a JSON object with `excerpts` and `elements`.");
    return { errors, warnings, counts, uncitedEdges };
  }

  if (!PROVENANCE.includes(data.provenance)) {
    errors.push(`\`provenance\` must be one of ${PROVENANCE.join(", ")} (got "${data.provenance}").`);
  }
  if (data.title !== undefined && typeof data.title !== "string") {
    errors.push("`title` must be a string.");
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

  // Epistemology and reasoning, shared by nodes and edges.
  // Returns true if the element is expected to cite excerpts.
  function checkKnowledge(d, where, id) {
    const ep = d.epistemology;
    if (ep === undefined) {
      counts.epistemology.unclassified++;
    } else if (!(ep in EPISTEMOLOGY)) {
      errors.push(`${where}: epistemology must be one of ${Object.keys(EPISTEMOLOGY).join(", ")} (got "${ep}").`);
      return true;
    } else {
      counts.epistemology[ep]++;
    }
    if (!d.reasoning) {
      if (ep === "Speculated") errors.push(`${where}: Speculated, but gives no reasoning.`);
      else noReasoning.push(id);
    }
    return ep !== "Speculated";
  }

  // Nodes
  const nodeIds = new Set();
  for (const { i, d } of nodes) {
    const id = d.id ?? `elements[${i}]`;
    const where = `Node "${id}"`;
    if (!d.id) errors.push(`elements[${i}]: node has no id.`);
    else if (nodeIds.has(d.id)) errors.push(`${where}: duplicate node id.`);
    else nodeIds.add(d.id);
    if (!d.label) errors.push(`${where}: missing label.`);
    if (!NODE_CLASSES.includes(d.class)) {
      errors.push(`${where}: class must be one of ${NODE_CLASSES.join(", ")} (got "${d.class}").`);
    }
    if (!d.description) warnings.push(`${where}: no description.`);
    const needsCitation = checkKnowledge(d, where, id);
    if (needsCitation && !d.references?.length) warnings.push(`${where}: cites no excerpts.`);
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
    const needsCitation = checkKnowledge(d, where, id);
    if (needsCitation && !d.references?.length) uncitedEdges.push(id);
  }

  const total = nodes.length + edges.length;
  if (counts.epistemology.unclassified) {
    warnings.push(`${counts.epistemology.unclassified} of ${total} nodes and edges have no epistemology.`);
  }
  if (noReasoning.length) {
    warnings.push(`${noReasoning.length} of ${total} nodes and edges have no reasoning.`);
  }
  if (uncitedEdges.length) {
    warnings.push(`${uncitedEdges.length} of ${edges.length} edges cite no excerpts (Speculated edges excepted).`);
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
  return { errors, warnings, counts, uncitedEdges, noReasoning };
}
