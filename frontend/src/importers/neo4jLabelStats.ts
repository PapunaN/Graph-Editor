import type { GraphNodeType } from "../utils/graphFilter";
import { guessNodeType } from "./guessNodeType";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Count nodes per Neo4j label and build heuristic type mapping for the import wizard. */
export function computeNeo4jLabelImportPrep(root: Record<string, unknown>): {
  labels: string[];
  labelCounts: Record<string, number>;
  initialMapping: Record<string, GraphNodeType>;
} {
  const nodes = root.nodes;
  const labelCounts: Record<string, number> = {};

  if (Array.isArray(nodes)) {
    for (const raw of nodes) {
      if (!isRecord(raw)) continue;
      const labels = raw.labels;
      if (!Array.isArray(labels)) continue;
      for (const lab of labels) {
        if (typeof lab !== "string") continue;
        const k = lab.trim();
        if (!k) continue;
        labelCounts[k] = (labelCounts[k] ?? 0) + 1;
      }
    }
  }

  const labels = Object.keys(labelCounts).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );

  const initialMapping: Record<string, GraphNodeType> = {};
  for (const l of labels) {
    initialMapping[l] = guessNodeType(l);
  }

  return { labels, labelCounts, initialMapping };
}
