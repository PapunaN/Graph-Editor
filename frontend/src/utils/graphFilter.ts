import type { Node } from "@xyflow/react";

/** `default` is avoided: XY Flow adds class `react-flow__node-default` with extra chrome. */
export const GRAPH_NODE_TYPES = ["component", "entity", "event"] as const;
export type GraphNodeType = (typeof GRAPH_NODE_TYPES)[number];

export type NodeTypeVisibility = Record<GraphNodeType, boolean>;

export const defaultNodeTypeVisibility = (): NodeTypeVisibility => ({
  component: true,
  entity: true,
  event: true,
});

/** Maps persisted / flow node.type to a POC type (migrates legacy `"default"`). */
export function normalizeGraphNodeType(type: string | undefined): GraphNodeType {
  if (type === "default") return "component";
  const t = type ?? "component";
  return (GRAPH_NODE_TYPES as readonly string[]).includes(t)
    ? (t as GraphNodeType)
    : "component";
}

function resolveNodeType(type: string | undefined): GraphNodeType {
  return normalizeGraphNodeType(type);
}

/** Nodes visible under type + label (trimmed, case-insensitive substring) criteria. */
export function getVisibleNodeIds(
  nodes: Node[],
  visibility: NodeTypeVisibility,
  labelFilter: string,
): Set<string> {
  const q = labelFilter.trim().toLowerCase();
  const ids = new Set<string>();
  for (const n of nodes) {
    if (!visibility[resolveNodeType(n.type)]) continue;
    const label = String(
      (n.data as { label?: string } | undefined)?.label ?? "",
    ).toLowerCase();
    if (q && !label.includes(q)) continue;
    ids.add(n.id);
  }
  return ids;
}
