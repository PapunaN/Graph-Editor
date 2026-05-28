import type { GraphDocument } from "../types";

const BASE = "/api";

export async function fetchGraph(): Promise<GraphDocument> {
  const res = await fetch(`${BASE}/graph`);
  if (!res.ok) throw new Error(`GET /api/graph failed: ${res.status}`);
  return res.json();
}

export type SaveGraphOptions = {
  signal?: AbortSignal;
};

export async function saveGraph(
  doc: GraphDocument,
  options?: SaveGraphOptions,
): Promise<{ updatedAt: string }> {
  const res = await fetch(`${BASE}/graph`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(doc),
    signal: options?.signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.errors?.join(", ") ?? `PUT /api/graph failed: ${res.status}`,
    );
  }
  const body = await res.json().catch(() => ({}));
  const updatedAt =
    typeof body.updatedAt === "string"
      ? body.updatedAt
      : new Date().toISOString();
  return { updatedAt };
}

export type ImportGraphResult = {
  updatedAt: string;
  graph: GraphDocument;
};

export async function importGraph(doc: GraphDocument): Promise<ImportGraphResult> {
  const res = await fetch(`${BASE}/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(doc),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      body.errors?.join(", ") ??
      body.error ??
      `POST /api/import failed: ${res.status}`;
    throw new Error(msg);
  }
  const updatedAt =
    typeof body.updatedAt === "string" ? body.updatedAt : "";
  const graph = body.graph as GraphDocument | undefined;
  if (!graph?.nodes || !graph?.edges) {
    throw new Error("Import response missing graph; try reloading the page.");
  }
  return { updatedAt, graph };
}

export async function downloadExportedGraph(): Promise<void> {
  const res = await fetch(`${BASE}/export`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      body.error ?? `GET /api/export failed: ${res.status}`,
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "graph.json";
  a.click();
  URL.revokeObjectURL(url);
}
