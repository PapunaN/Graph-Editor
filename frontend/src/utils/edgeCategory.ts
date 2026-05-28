import type { Edge } from "@xyflow/react";

export type EdgeSemanticCategory = "infrastructure" | "monitoring" | "event";

const INFRASTRUCTURE_LABELS = new Set([
  "routes_to",
  "forwards_to",
  "authenticates_via",
  "reads_from",
  "reads_writes",
  "caches_in",
  "publishes_to",
  "triggers",
  "sends_via",
  "calls",
  "resolves_to",
]);

const MONITORING_LABELS = new Set([
  "monitors",
  "aggregates_logs",
  "backs_up",
]);

const EVENT_LABELS = new Set([
  "triggered",
  "detected",
  "caused",
  "affected",
  "correlates_with",
  "investigating",
  "executed",
  "response_to",
  "resolved_by",
  "performed_on",
]);

/** Stroke and width for React Flow edge `style`; marker color should match `stroke`. */
export type CategoryEdgeStroke = {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
};

const INFRA_STYLE: CategoryEdgeStroke = {
  stroke: "#888",
  strokeWidth: 1.5,
};

const MONITORING_STYLE: CategoryEdgeStroke = {
  stroke: "#666",
  strokeWidth: 1,
  strokeDasharray: "6 3",
};

const EVENT_STYLE: CategoryEdgeStroke = {
  stroke: "#E07B54",
  strokeWidth: 1.5,
};

export function normalizeEdgeLabel(edge: Edge): string {
  return String(
    edge.label ?? (edge.data as { label?: string } | undefined)?.label ?? "",
  ).trim();
}

export function getEdgeCategory(label: string): EdgeSemanticCategory {
  const key = label.trim();
  if (MONITORING_LABELS.has(key)) return "monitoring";
  if (EVENT_LABELS.has(key)) return "event";
  if (INFRASTRUCTURE_LABELS.has(key)) return "infrastructure";
  return "infrastructure";
}

export function getCategoryEdgeStroke(category: EdgeSemanticCategory): CategoryEdgeStroke {
  switch (category) {
    case "monitoring":
      return MONITORING_STYLE;
    case "event":
      return EVENT_STYLE;
    default:
      return INFRA_STYLE;
  }
}
