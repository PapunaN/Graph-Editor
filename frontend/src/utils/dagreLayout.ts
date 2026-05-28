import dagre from "@dagrejs/dagre";
import type { Edge, Node } from "@xyflow/react";
import {
  normalizeGraphNodeType,
  type GraphNodeType,
} from "./graphFilter";

/** Matches `ColoredGraphNode` typography and box model for spacing estimates. */
const NODE_BASE_WIDTH = 160;
const NODE_MIN_WIDTH = 160;
const NODE_MAX_WIDTH = 280;
const FONT_SIZE = 13;
const LINE_HEIGHT = FONT_SIZE * 1.25;
const PAD_H = 12 * 2;
const PAD_V = 8 * 2;
const BASE_MIN_HEIGHT = 48;
const CHAR_PX = 7;

/** Internal sink so pinned nodes sit in the last rank (Dagre has no string rank hints in this build). */
const LAYOUT_SINK_ID = "__layout_sink__";

export type DagreLayoutOptions = {
  rankdir?: "TB" | "LR" | "BT" | "RL";
  nodesep?: number;
  ranksep?: number;
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function nodeLabel(n: Node): string {
  const d = n.data as { label?: unknown } | undefined;
  return String(d?.label ?? "");
}

function estimateNodeBox(n: Node): { width: number; height: number } {
  const label = nodeLabel(n);
  const extraChars = Math.max(0, label.length - 20);
  const width = clamp(
    NODE_BASE_WIDTH + extraChars * 6,
    NODE_MIN_WIDTH,
    NODE_MAX_WIDTH,
  );
  const innerW = width - PAD_H;
  const charsPerLine = Math.max(1, Math.floor(innerW / CHAR_PX));
  const lines = Math.max(1, Math.ceil(label.length / charsPerLine));
  const contentH = PAD_V + lines * LINE_HEIGHT;
  return {
    width,
    height: Math.max(BASE_MIN_HEIGHT, Math.ceil(contentH)),
  };
}

/** Events and human-team entities are grouped at the bottom for DR-style readability. */
function shouldPinBottom(n: Node): boolean {
  if (n.type === "event") return true;
  if (n.type === "entity") {
    return /team|on-call|security/i.test(nodeLabel(n));
  }
  return false;
}

const TYPE_ORDER: Record<GraphNodeType, number> = {
  component: 0,
  entity: 1,
  event: 2,
};

function typeSortKey(n: Node): number {
  return TYPE_ORDER[normalizeGraphNodeType(n.type)];
}

/**
 * Within each Dagre rank (same layer), place nodes left-to-right by semantic type
 * (component → entity → event) when more than one node shares a rank, preserving
 * the layer’s horizontal centroid so the global layout stays stable.
 */
type DagreGraph = InstanceType<typeof dagre.graphlib.Graph>;

function reorderRanksByNodeType(
  g: DagreGraph,
  flowNodes: Node[],
  nodesep: number,
): void {
  const nodeById = new Map(flowNodes.map((n) => [n.id, n]));
  const byRank = new Map<number, string[]>();

  for (const n of flowNodes) {
    const laid = g.node(n.id) as { rank?: number; x?: number; width?: number };
    if (typeof laid.rank !== "number") continue;
    const list = byRank.get(laid.rank) ?? [];
    list.push(n.id);
    byRank.set(laid.rank, list);
  }

  for (const ids of byRank.values()) {
    if (ids.length <= 1) continue;

    const sorted = [...ids].sort((a, b) => {
      const na = nodeById.get(a)!;
      const nb = nodeById.get(b)!;
      const ta = typeSortKey(na);
      const tb = typeSortKey(nb);
      if (ta !== tb) return ta - tb;
      return a.localeCompare(b);
    });

    const widths = sorted.map((id) => (g.node(id) as { width: number }).width);
    const totalSpan =
      widths.reduce((s, w) => s + w, 0) + (sorted.length - 1) * nodesep;

    const newCenters: number[] = [];
    let cursor = -totalSpan / 2;
    for (let i = 0; i < sorted.length; i++) {
      const w = widths[i];
      cursor += w / 2;
      newCenters.push(cursor);
      cursor += w / 2 + nodesep;
    }

    const oldCenters = sorted.map(
      (id) => (g.node(id) as { x: number }).x,
    );
    const oldAvg =
      oldCenters.reduce((s, x) => s + x, 0) / oldCenters.length;
    const newAvg =
      newCenters.reduce((s, x) => s + x, 0) / newCenters.length;
    const shift = oldAvg - newAvg;

    for (let i = 0; i < sorted.length; i++) {
      const lab = g.node(sorted[i]) as { x: number };
      lab.x = newCenters[i] + shift;
    }
  }
}

export function dagreLayout(
  nodes: Node[],
  edges: Edge[],
  opts: DagreLayoutOptions = {},
): Node[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: opts.rankdir ?? "TB",
    nodesep: opts.nodesep ?? 40,
    ranksep: opts.ranksep ?? 90,
    edgesep: 20,
    marginx: 40,
    marginy: 40,
    ranker: "network-simplex",
  });

  for (const n of nodes) {
    const { width, height } = estimateNodeBox(n);
    g.setNode(n.id, { width, height });
  }

  for (const e of edges) {
    g.setEdge(e.source, e.target);
  }

  const pinned = nodes.filter(shouldPinBottom);
  if (pinned.length > 0) {
    g.setNode(LAYOUT_SINK_ID, { width: 1, height: 1 });
    for (const n of pinned) {
      g.setEdge(n.id, LAYOUT_SINK_ID, {});
    }
  }

  dagre.layout(g);

  const nodesep = opts.nodesep ?? 40;
  reorderRanksByNodeType(g, nodes, nodesep);

  return nodes.map((n) => {
    const laid = g.node(n.id);
    const w = laid.width;
    const h = laid.height;
    return {
      ...n,
      position: {
        x: laid.x - w / 2,
        y: laid.y - h / 2,
      },
    };
  });
}
