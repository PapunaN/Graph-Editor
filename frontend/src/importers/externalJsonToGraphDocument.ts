import type { GraphDocument, GraphEdge, GraphNode } from "../types";
import { normalizeGraphNodeType } from "../utils/graphFilter";
import { neo4jExportToGraphDocument, type Neo4jToGraphOptions } from "./neo4jToGraphDocument";
import type { Neo4jExportDocument } from "./neo4jTypes";

export type ImportNormalizeResult =
  | { ok: true; doc: GraphDocument }
  | { ok: false; error: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function hasNumericPosition(n: unknown): boolean {
  if (!isRecord(n)) return false;
  const p = n.position;
  if (!isRecord(p)) return false;
  return typeof p.x === "number" && typeof p.y === "number";
}

function isPocShape(obj: Record<string, unknown>): boolean {
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.edges)) return false;
  if (
    Array.isArray(obj.relationships) &&
    obj.relationships.length > 0 &&
    obj.format !== "poc"
  ) {
    return false;
  }
  return obj.nodes.every(hasNumericPosition);
}

function looksLikeNeo4jExport(obj: Record<string, unknown>): boolean {
  if (obj.format === "neo4j") return true;
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.relationships)) return false;
  if (Array.isArray(obj.edges) && obj.edges.length > 0) return false;
  const nodes = obj.nodes as unknown[];
  const lacksPositions =
    nodes.length === 0 ||
    nodes.every((n) => {
      if (!isRecord(n)) return true;
      const p = n.position;
      if (!isRecord(p)) return true;
      return typeof p.x !== "number" || typeof p.y !== "number";
    });
  const neo4jSignals = nodes.some((n) => {
    if (!isRecord(n)) return false;
    return (
      "labels" in n ||
      "elementId" in n ||
      ("identity" in n && !hasNumericPosition(n))
    );
  });
  return lacksPositions && neo4jSignals;
}

/** Same criteria as the Neo4j branch in `externalJsonToGraphDocument` (for import wizard gating). */
export function parsedRootIsNeo4jExport(parsed: unknown): boolean {
  if (!isRecord(parsed)) return false;
  return looksLikeNeo4jExport(parsed);
}

function normalizePocMeta(doc: GraphDocument): GraphDocument {
  const now = new Date().toISOString();
  return {
    ...doc,
    meta: {
      version: doc.meta?.version ?? 1,
      updatedAt: doc.meta?.updatedAt ?? now,
    },
  };
}

/** Route parsed JSON root to a GraphDocument (POC passthrough or Neo4j conversion). */
export function externalJsonToGraphDocument(
  parsed: unknown,
  neo4jOptions?: Neo4jToGraphOptions,
): ImportNormalizeResult {
  if (!isRecord(parsed)) {
    return { ok: false, error: "Import: root must be a JSON object" };
  }

  if (parsedRootIsNeo4jExport(parsed)) {
    try {
      const doc = neo4jExportToGraphDocument(parsed as Neo4jExportDocument, neo4jOptions);
      return { ok: true, doc };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, error: msg };
    }
  }

  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    return {
      ok: false,
      error:
        "Import: expected POC graph (nodes + edges) or Neo4j export (nodes + relationships)",
    };
  }

  if (!isPocShape(parsed)) {
    return {
      ok: false,
      error:
        "Import: POC graph requires numeric position.x and position.y on every node",
    };
  }

  const rawNodes = parsed.nodes as GraphNode[];
  const doc: GraphDocument = {
    meta: isRecord(parsed.meta)
      ? {
          version:
            typeof parsed.meta.version === "number" ? parsed.meta.version : 1,
          updatedAt:
            typeof parsed.meta.updatedAt === "string"
              ? parsed.meta.updatedAt
              : new Date().toISOString(),
        }
      : { version: 1, updatedAt: new Date().toISOString() },
    nodes: rawNodes.map((n) => ({
      ...n,
      type: normalizeGraphNodeType(n.type),
    })),
    edges: parsed.edges as GraphEdge[],
  };

  return { ok: true, doc: normalizePocMeta(doc) };
}
