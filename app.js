// Surveillance Graph Explorer. Plain ES module, no build step.
// Graph data is untrusted (users can upload files): it reaches the page only
// through textContent and checked http(s) hrefs, never innerHTML.
import { checkData, EPISTEMOLOGY } from "./data-check.js";

const MANIFEST_PATH = "graphs/index.json";
const GRAPH_PATH = /^graphs\/[A-Za-z0-9_-]+\/graph\.json$/;

const titlePanel = document.getElementById("panel-title");
const contentPanel = document.getElementById("panel-content");
const graphEmpty = document.getElementById("graph-empty");
const loadStatus = document.getElementById("load-status");
const fileInput = document.getElementById("file-input");
const saveButton = document.getElementById("save-button");
const lists = { human: document.getElementById("list-human"), ai: document.getElementById("list-ai") };

let cy = null;
let current = null;   // { data, name, key } of the graph on screen
let excerpts = {};

// ---------- DOM helpers ----------

function el(tag, className, text) {
	const e = document.createElement(tag);
	if (className) e.className = className;
	if (text !== undefined && text !== null) e.textContent = String(text);
	return e;
}

function safeHttpUrl(url) {
	try {
		const u = new URL(String(url));
		return (u.protocol === "http:" || u.protocol === "https:") ? u.href : null;
	} catch (e) {
		return null;
	}
}

function itemList(items) {
	const ul = el("ul");
	for (const item of items) ul.append(el("li", null, item));
	return ul;
}

// ---------- Inspector (top pane) ----------

function resetInspector() {
	titlePanel.textContent = "Inspector";
	contentPanel.replaceChildren(el("p", "placeholder-text", "Click on a vertex or edge to view further information."));
}

function addField(label, value, note) {
	if (value === undefined || value === null || value === "") return;
	contentPanel.append(el("div", "metadata-label", label));
	const v = el("div", "metadata-value", value);
	if (note) {
		v.append(document.createElement("br"), el("span", "metadata-note", note));
	}
	contentPanel.append(v);
}

function addKnowledge(d) {
	const ep = typeof d.epistemology === "string" ? d.epistemology : undefined;
	addField("Epistemology", ep ?? "Not stated", Object.hasOwn(EPISTEMOLOGY, ep ?? "") ? EPISTEMOLOGY[ep] : null);
	addField("Reasoning", d.reasoning);
}

function addExcerpts(references) {
	if (!Array.isArray(references) || references.length === 0) return;
	const accordion = el("div", "excerpt-accordion");
	accordion.append(el("div", "metadata-label", "Referenced Excerpts"));
	for (const tokenName of references) {
		const ex = Object.hasOwn(excerpts, tokenName) ? excerpts[tokenName] : null;
		if (!ex || typeof ex !== "object") continue;
		const details = el("details", "excerpt-item");
		details.append(el("summary", null, ex.title || tokenName));
		const body = el("div", "excerpt-body");
		body.append(el("p", null, ex.text || "No text content provided."));
		const href = safeHttpUrl(ex.url);
		if (href) {
			const wrap = el("div", "excerpt-link-wrapper");
			const a = el("a", null, "View Source Documentation");
			a.href = href;
			a.target = "_blank";
			a.rel = "noopener noreferrer";
			wrap.append(a);
			body.append(wrap);
		}
		details.append(body);
		accordion.append(details);
	}
	contentPanel.append(accordion);
}

function showNode(node) {
	const d = node.data();
	titlePanel.textContent = d.label || `Node: ${d.id}`;
	contentPanel.replaceChildren();
	addField("Class", d.class);
	addField("Description", d.description || "No description provided.");
	addKnowledge(d);
	addExcerpts(d.references);
}

function showEdge(edge) {
	const d = edge.data();
	const bi = d.direction === "bi";
	const label = (n) => n.data("label") || n.id();
	titlePanel.textContent = `${label(edge.source())} ${bi ? "↔" : "→"} ${label(edge.target())}`;
	contentPanel.replaceChildren();
	addField("Source", label(edge.source()));
	addField("Target", label(edge.target()));
	addField("Direction", bi ? "Both ways" : "One way (source to target)");
	addKnowledge(d);
	addExcerpts(d.references);
}

// ---------- Graph area ----------

function clearGraph() {
	if (cy) cy.destroy();
	cy = null;
	current = null;
	excerpts = {};
	graphEmpty.hidden = false;
	saveButton.disabled = true;
	resetInspector();
	markCurrent();
}

function processElements(elements) {
	return elements.map(element => {
		if (element.data && element.data.source && element.data.target) {
			const isBi = element.data.direction === "bi";
			const separator = isBi ? "<->" : "->";
			const edgeId = element.data.id || `${element.data.source}${separator}${element.data.target}`;
			const updatedData = { ...element.data, id: edgeId };
			if (isBi) {
				updatedData.elk = { ...element.data.elk, "org.eclipse.elk.edgeRouting.directed": false };
			}
			return { ...element, data: updatedData };
		}
		return element;
	});
}

function renderGraph(data) {
	if (cy) cy.destroy();
	excerpts = (data.excerpts && typeof data.excerpts === "object") ? data.excerpts : {};
	graphEmpty.hidden = true;
	resetInspector();

	cy = cytoscape({
		container: document.getElementById("cy"),
		elements: processElements(data.elements || []),
		style: [
			{ selector: "node", style: { "background-color": "#4c6ef5", "label": "data(label)",
				"font-size": "13px", "font-weight": "bold",
				"text-valign": "center", "text-halign": "center",
				"text-wrap": "wrap", "text-max-width": "120px",
				"width": "140px", "height": "60px" } },
			{ selector: "edge", style: { "width": 2, "line-color": "#777", "curve-style": "segments",
				"target-arrow-shape": "triangle", "target-arrow-color": "#999",
				"target-distance-from-node": "0px", "source-distance-from-node": "0px" } },
			{ selector: 'edge[direction="bi"]', style: { "source-arrow-shape": "triangle", "source-arrow-color": "#999" } },

			{ selector: 'node[class="observation"]', style: { "background-color": "#f59f00", "shape": "ellipse" } },
			{ selector: 'node[class="identity"]', style: { "background-color": "#37b24d", "shape": "rectangle" } },
			{ selector: 'node[class="response"]', style: { "background-color": "#f03e3e", "shape": "tag",
				"width": "150px", "height": "50px", "text-margin-x": "-8px" } },

			{ selector: "node:selected", style: { "border-width": "4px", "border-color": "#15aabf" } },
			{ selector: "edge:selected", style: { "width": 4, "line-color": "#15aabf",
				"target-arrow-color": "#15aabf", "source-arrow-color": "#15aabf" } },
		],
		layout: {
			name: "elk",
			animate: true,
			animationDuration: 500,
			fit: true,
			padding: 30,
			useElkEdgeGeometry: true,
			elk: {
				algorithm: "layered",
				"elk.direction": "RIGHT",
				"org.eclipse.elk.partitioning.activate": true,
				"elk.spacing.nodeNode": 20,
				"elk.spacing.edgeNode": 10,
				"elk.spacing.edgeEdge": 10,
				"elk.layered.spacing.nodeNodeBetweenLayers": 20,
				"elk.layered.spacing.edgeNodeBetweenLayers": 20,
				"elk.layered.spacing.edgeEdgeBetweenLayers": 15,
				"elk.edgeRouting": "ORTHOGONAL",
				"org.eclipse.elk.portConstraints": "FREE",
				"elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
			},
			nodeDimensionsIncludeLabels: true,
			nodeLayoutOptions: function(node) {
				let width = 140;
				let height = 60;
				let partitionLayer = 1;
				const nodeClass = node.data("class");
				if (nodeClass === "observation") {
					partitionLayer = 0;
				} else if (nodeClass === "response") {
					partitionLayer = 2;
					width = 150;
					height = 50;
				}
				node.data("partition", partitionLayer);
				return {
					"org.eclipse.elk.partitioning.partition": partitionLayer,
					"elk.width": width,
					"elk.height": height,
				};
			},
		},
	});

	cy.on("tap", "node", evt => showNode(evt.target));
	cy.on("tap", "edge", evt => showEdge(evt.target));
	cy.on("tap", evt => { if (evt.target === cy) resetInspector(); });
}

// ---------- Loading ----------

// origin: { name: shown to the user, key: manifest id or null for uploads }
function loadGraph(text, origin) {
	let data;
	try {
		data = JSON.parse(text);
	} catch (e) {
		clearGraph();
		showStatus(origin.name, ["Not valid JSON: " + e.message], []);
		return;
	}
	const { errors, warnings, counts } = checkData(data);
	if (errors.length) {
		clearGraph();
		showStatus(origin.name, errors, warnings);
		return;
	}
	try {
		renderGraph(data);
	} catch (e) {
		console.error(e);
		clearGraph();
		showStatus(origin.name, ["The graph could not be drawn: " + e.message], warnings);
		return;
	}
	current = { data, name: origin.name, key: origin.key };
	saveButton.disabled = false;
	markCurrent();
	showStatus(origin.name, [], warnings, counts);
}

function showStatus(name, errors, warnings, counts) {
	loadStatus.replaceChildren();
	const head = el("p");
	head.append(el("span", "status-source", name));
	if (errors.length) {
		head.append(document.createTextNode(": not loaded."));
	} else if (counts) {
		head.append(document.createTextNode(`: ${counts.nodes} nodes, ${counts.edges} edges, ${counts.excerpts} excerpts.`));
	}
	loadStatus.append(head);
	if (errors.length) {
		const box = el("div", "status-error");
		box.append(el("p", null, `${errors.length} error(s):`), itemList(errors));
		loadStatus.append(box);
	}
	if (warnings.length) {
		const details = el("details", "status-warning");
		details.append(el("summary", null, `${warnings.length} warning(s)`), itemList(warnings));
		loadStatus.append(details);
	}
}

async function loadFromManifest(entry) {
	try {
		const response = await fetch(entry.path);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		loadGraph(await response.text(), { name: entry.title, key: entry.id });
	} catch (e) {
		clearGraph();
		showStatus(entry.title, ["Could not fetch the graph: " + e.message], []);
	}
}

// ---------- Picker (bottom pane) ----------

const entryButtons = new Map();

function markCurrent() {
	for (const [key, button] of entryButtons) {
		button.classList.toggle("current", current !== null && current.key === key);
	}
}

function buildLists(entries) {
	for (const [provenance, ul] of Object.entries(lists)) {
		ul.replaceChildren();
		const mine = entries.filter(e => e.provenance === provenance);
		if (!mine.length) ul.append(el("li", "empty", "None yet."));
		for (const entry of mine) {
			const button = el("button", null, entry.title);
			button.type = "button";
			button.addEventListener("click", () => loadFromManifest(entry));
			entryButtons.set(entry.id, button);
			const li = el("li");
			li.append(button);
			ul.append(li);
		}
	}
}

fileInput.addEventListener("change", async () => {
	const file = fileInput.files[0];
	fileInput.value = "";
	if (!file) return;
	try {
		loadGraph(await file.text(), { name: file.name, key: null });
	} catch (e) {
		clearGraph();
		showStatus(file.name, ["Could not read the file: " + e.message], []);
	}
});

saveButton.addEventListener("click", () => {
	if (!current) return;
	const saved = { ...current.data, provenance: "custom" };
	const blob = new Blob([JSON.stringify(saved, null, "\t") + "\n"], { type: "application/json" });
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	const base = (current.key || current.name.replace(/\.json$/i, "")).replace(/[^A-Za-z0-9_.-]+/g, "_");
	a.download = `${base || "graph"}.json`;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 0);
});

// ---------- Start ----------

async function start() {
	clearGraph();
	let entries = [];
	try {
		const response = await fetch(MANIFEST_PATH);
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const manifest = await response.json();
		entries = (Array.isArray(manifest.graphs) ? manifest.graphs : [])
			.filter(e => e && typeof e.id === "string" && typeof e.path === "string" && GRAPH_PATH.test(e.path))
			.map(e => ({ ...e, title: typeof e.title === "string" ? e.title : e.id }));
	} catch (e) {
		console.error("Error loading graph list:", e);
		showStatus("Graph list", ["Could not load the list of graphs: " + e.message], []);
	}
	buildLists(entries);
	const first = entries.find(e => e.provenance === "human");
	if (first) await loadFromManifest(first);
}

start();
