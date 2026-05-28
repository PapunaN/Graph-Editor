import type { GraphDocument, GraphEdge, GraphNode } from "../types";
import type { GraphNodeType } from "../utils/graphFilter";
import type {
  Neo4jExportDocument,
  Neo4jExportNode,
  Neo4jExportRelationship,
} from "./neo4jTypes";

/** Keep in sync with [`utils/graphFilter`](../utils/graphFilter.ts). */
const POC_NODE_TYPES = ["component", "entity", "event"] as const;
type PocNodeType = (typeof POC_NODE_TYPES)[number];

export interface Neo4jToGraphOptions {
  /** Distance between grid points when positionMode is "grid". */
  gridSpacing?: number;
  /** Columns in grid layout. */
  gridColumns?: number;
  positionMode?: "grid" | "jitter";
  /** When set, `labels[0]` resolves to this POC type before falling back to name-based rules. */
  labelMapping?: Record<string, GraphNodeType>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Table/CSV-style Neo4j exports often use JSON `null` or blank strings for empty cells. */
function stringRef(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  return s.length > 0 ? s : undefined;
}

function legacyEndpointPresent(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === "number" && !Number.isNaN(v)) return true;
  if (typeof v === "string") return v.trim().length > 0;
  return true;
}

/** Skip placeholder rows (e.g. first blank line from a query result grid). */
function relationshipHasEndpoints(r: Neo4jExportRelationship): boolean {
  return (
    stringRef(r.startNodeElementId) != null ||
    stringRef(r.endNodeElementId) != null ||
    legacyEndpointPresent(r.start) ||
    legacyEndpointPresent(r.end)
  );
}

function resolveNodeCanonicalId(
  n: Neo4jExportNode,
  index: number,
  used: Set<string>,
): string {
  let base: string;
  if (n.elementId != null && String(n.elementId).length > 0) {
    base = String(n.elementId);
  } else if (typeof n.id === "string" && n.id.length > 0) {
    base = n.id;
  } else if (n.id != null && typeof n.id !== "string") {
    base = `neo4j-node-${n.id}`;
  } else if (n.identity != null) {
    base = `neo4j-node-${n.identity}`;
  } else {
    base = `import-node-${index}`;
  }
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let i = 1;
  let candidate = `${base}__${i}`;
  while (used.has(candidate)) {
    i += 1;
    candidate = `${base}__${i}`;
  }
  used.add(candidate);
  return candidate;
}

function resolveEdgeId(
  r: Neo4jExportRelationship,
  index: number,
  used: Set<string>,
): string {
  let base: string;
  if (r.elementId != null && String(r.elementId).length > 0) {
    base = String(r.elementId);
  } else if (typeof r.id === "string" && r.id.length > 0) {
    base = r.id;
  } else if (r.id != null && typeof r.id !== "string") {
    base = `neo4j-rel-${r.id}`;
  } else if (r.identity != null) {
    base = `neo4j-rel-${r.identity}`;
  } else {
    base = `import-edge-${index}`;
  }
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let i = 1;
  let candidate = `${base}__${i}`;
  while (used.has(candidate)) {
    i += 1;
    candidate = `${base}__${i}`;
  }
  used.add(candidate);
  return candidate;
}

/** Shallow copy of Neo4j `properties` for `data.properties`; omit if empty. */
function shallowNeo4jProperties(
  properties: unknown,
): Record<string, unknown> | undefined {
  if (!isRecord(properties)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(properties)) {
    out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function labelFromProperties(
  properties: Record<string, unknown> | undefined,
  fallback: string,
): string {
  if (!properties) return fallback;
  if (typeof properties.name === "string" && properties.name.length > 0) {
    return properties.name;
  }
  if (typeof properties.title === "string" && properties.title.length > 0) {
    return properties.title;
  }
  for (const v of Object.values(properties)) {
    if (typeof v === "string" && v.length > 0) return v;
  }
  return fallback;
}

function pocTypeFromLabels(labels: string[] | undefined): PocNodeType {
  const first = labels?.[0]?.toLowerCase();
  if (first === "default") return "component";
  if (first && (POC_NODE_TYPES as readonly string[]).includes(first)) {
    return first as PocNodeType;
  }
  return "component";
}

function pocTypeFromNeo4jLabels(
  labels: string[] | undefined,
  options: Neo4jToGraphOptions,
): PocNodeType {
  const map = options.labelMapping;
  if (map && labels?.length) {
    const primary = labels[0];
    const mapped = map[primary];
    if (
      mapped != null &&
      (POC_NODE_TYPES as readonly string[]).includes(mapped)
    ) {
      return mapped as PocNodeType;
    }
  }
  return pocTypeFromLabels(labels);
}

function defaultPosition(
  index: number,
  total: number,
  opts: Neo4jToGraphOptions,
): { x: number; y: number } {
  const mode = opts.positionMode ?? "grid";
  if (mode === "jitter") {
    return {
      x: 120 + Math.random() * 280 + (index % 7) * 12,
      y: 80 + Math.random() * 220 + (index % 5) * 10,
    };
  }
  const spacing = opts.gridSpacing ?? 140;
  const cols = Math.max(1, opts.gridColumns ?? Math.ceil(Math.sqrt(Math.max(total, 1))));
  const col = index % cols;
  const row = Math.floor(index / cols);
  return { x: col * spacing, y: row * spacing };
}

function registerIdentity(
  n: Neo4jExportNode,
  canonicalId: string,
  identityToCanonical: Map<string, string>,
) {
  if (n.identity == null) return;
  const key = String(n.identity);
  if (!identityToCanonical.has(key)) identityToCanonical.set(key, canonicalId);
}

function resolveEndpoint(
  raw: string | number | undefined,
  elementIdToCanonical: Map<string, string>,
  identityToCanonical: Map<string, string>,
): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "number") {
    return identityToCanonical.get(String(raw));
  }
  const s = String(raw);
  if (elementIdToCanonical.has(s)) return elementIdToCanonical.get(s);
  if (identityToCanonical.has(s)) return identityToCanonical.get(s);
  const asNum = Number(s);
  if (!Number.isNaN(asNum) && identityToCanonical.has(String(asNum))) {
    return identityToCanonical.get(String(asNum));
  }
  return undefined;
}

/** Pure transform: Neo4j-style export → POC GraphDocument. */
export function neo4jExportToGraphDocument(
  input: Neo4jExportDocument,
  options: Neo4jToGraphOptions = {},
): GraphDocument {
  const rawNodes = input.nodes;
  if (!Array.isArray(rawNodes)) {
    throw new Error("Neo4j import: 'nodes' must be an array");
  }
  const rawRels = input.relationships;
  if (!Array.isArray(rawRels)) {
    throw new Error("Neo4j import: 'relationships' must be an array");
  }

  const nodeIdUsed = new Set<string>();
  const elementIdToCanonical = new Map<string, string>();
  const identityToCanonical = new Map<string, string>();

  const graphNodes: GraphNode[] = [];
  rawNodes.forEach((raw, index) => {
    if (!isRecord(raw as unknown)) {
      throw new Error(`Neo4j import: nodes[${index}] must be an object`);
    }
    const n = raw as Neo4jExportNode;
    const id = resolveNodeCanonicalId(n, index, nodeIdUsed);
    const nodeEl = stringRef(n.elementId);
    if (nodeEl) elementIdToCanonical.set(nodeEl, id);
    registerIdentity(n, id, identityToCanonical);

    const label = labelFromProperties(n.properties, id);
    const propsCopy = shallowNeo4jProperties(n.properties);
    const data: GraphNode["data"] = { label };
    if (propsCopy) data.properties = propsCopy;
    graphNodes.push({
      id,
      type: pocTypeFromNeo4jLabels(n.labels, options),
      position: defaultPosition(index, rawNodes.length, options),
      data,
    });
  });

  const edgeIdUsed = new Set<string>();
  const graphEdges: GraphEdge[] = [];

  rawRels.forEach((raw, index) => {
    if (!isRecord(raw as unknown)) {
      throw new Error(`Neo4j import: relationships[${index}] must be an object`);
    }
    const r = raw as Neo4jExportRelationship;
    if (!relationshipHasEndpoints(r)) return;

    const id = resolveEdgeId(r, index, edgeIdUsed);

    let source: string | undefined;
    let target: string | undefined;

    const startEl = stringRef(r.startNodeElementId);
    const endEl = stringRef(r.endNodeElementId);
    if (startEl) source = elementIdToCanonical.get(startEl);
    if (endEl) target = elementIdToCanonical.get(endEl);
    if (source === undefined) {
      source = resolveEndpoint(r.start, elementIdToCanonical, identityToCanonical);
    }
    if (target === undefined) {
      target = resolveEndpoint(r.end, elementIdToCanonical, identityToCanonical);
    }

    if (source === undefined || target === undefined) {
      throw new Error(
        `Neo4j import: relationship[${index}] (${r.type ?? "?"}) could not resolve start/end to imported nodes`,
      );
    }

    const edgeLabel =
      (typeof r.type === "string" && r.type.length > 0
        ? r.type
        : labelFromProperties(r.properties, "")) || "related_to";

    graphEdges.push({
      id,
      source,
      target,
      label: edgeLabel,
    });
  });

  return {
    meta: { version: 1, updatedAt: new Date().toISOString() },
    nodes: graphNodes,
    edges: graphEdges,
  };
}
