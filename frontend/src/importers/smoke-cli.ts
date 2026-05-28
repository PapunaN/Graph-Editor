/**
 * Dev check: from `poc/frontend` run:
 *   npx --yes tsx src/importers/smoke-cli.ts
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { GraphDocument } from "../types";
import { externalJsonToGraphDocument } from "./externalJsonToGraphDocument";

const __dirname = dirname(fileURLToPath(import.meta.url));

function validateGraph(graph: GraphDocument): string[] {
  const errors: string[] = [];
  if (!graph.nodes || !Array.isArray(graph.nodes))
    return ["nodes must be an array"];
  if (!graph.edges || !Array.isArray(graph.edges))
    return ["edges must be an array"];

  const nodeIds = new Set<string>();
  for (const n of graph.nodes) {
    if (nodeIds.has(n.id)) errors.push(`Duplicate node id: ${n.id}`);
    nodeIds.add(n.id);
    if (typeof n.position?.x !== "number" || typeof n.position?.y !== "number") {
      errors.push(`Node ${n.id} has non-numeric position`);
    }
  }

  const edgeIds = new Set<string>();
  for (const e of graph.edges) {
    if (edgeIds.has(e.id)) errors.push(`Duplicate edge id: ${e.id}`);
    edgeIds.add(e.id);
    if (!nodeIds.has(e.source))
      errors.push(`Edge ${e.id} source '${e.source}' not found`);
    if (!nodeIds.has(e.target))
      errors.push(`Edge ${e.id} target '${e.target}' not found`);
  }

  return errors;
}

const fixturePath = join(__dirname, "fixtures", "neo4j-sample.json");
const parsed: unknown = JSON.parse(readFileSync(fixturePath, "utf-8"));
const result = externalJsonToGraphDocument(parsed);
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}
const doc = result.doc;
const errors = validateGraph(doc);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(
  "smoke-neo4j-import: ok",
  doc.nodes.length,
  "nodes,",
  doc.edges.length,
  "edges",
);
