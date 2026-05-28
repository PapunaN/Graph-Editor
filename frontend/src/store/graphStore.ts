import { create } from "zustand";
import {
  applyNodeChanges,
  applyEdgeChanges,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type Connection,
} from "@xyflow/react";
import {
  fetchGraph,
  saveGraph as persistGraphToServer,
  importGraph,
  downloadExportedGraph,
} from "../api/graphApi";
import { dagreLayout } from "../utils/dagreLayout";
import type { GraphDocument } from "../types";
import {
  createAddEdgeCommand,
  createAddNodeCommand,
  createMoveNodeCommand,
  createRemoveEdgeCommand,
  createRemoveNodeWithEdgesCommand,
  createUpdateEdgeLabelCommand,
  createUpdateNodeLabelCommand,
  createUpdateNodePropertiesCommand,
  type GraphCommand,
  type GraphHistoryState,
} from "./history";
import {
  defaultNodeTypeVisibility,
  normalizeGraphNodeType,
  type GraphNodeType,
  type NodeTypeVisibility,
} from "../utils/graphFilter";
import {
  externalJsonToGraphDocument,
  parsedRootIsNeo4jExport,
} from "../importers/externalJsonToGraphDocument";
import { neo4jExportToGraphDocument } from "../importers/neo4jToGraphDocument";
import type { Neo4jExportDocument } from "../importers/neo4jTypes";
import { computeNeo4jLabelImportPrep } from "../importers/neo4jLabelStats";

export type ToastState = { message: string; type: "success" | "error" } | null;

export type PendingNeo4jImport = {
  rawData: unknown;
  labels: string[];
  labelCounts: Record<string, number>;
  initialMapping: Record<string, GraphNodeType>;
};

interface GraphState {
  nodes: Node[];
  edges: Edge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  isDirty: boolean;
  isSaving: boolean;
  lastSaveError: string | null;
  isLoading: boolean;
  toast: ToastState;
  meta: GraphDocument["meta"];
  historyPast: GraphCommand[];
  historyFuture: GraphCommand[];
  historyLimit: number;
  canUndo: boolean;
  canRedo: boolean;
  nodeTypeVisibility: NodeTypeVisibility;
  labelFilter: string;
  pendingImport: PendingNeo4jImport | null;

  loadGraph: () => Promise<void>;
  flushSaveNow: () => Promise<void>;
  saveGraph: () => Promise<void>;
  prepareImport: (file: File) => Promise<void>;
  confirmImport: (mapping: Record<string, GraphNodeType>) => Promise<void>;
  cancelImport: () => void;
  exportGraphDownload: () => Promise<void>;
  addNode: (viewportCenter: { x: number; y: number }) => void;
  addEdge: (conn: Connection) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  updateNodeLabel: (id: string, label: string) => void;
  updateNodeType: (id: string, type: string) => void;
  updateNodeProperties: (id: string, properties: Record<string, unknown>) => void;
  updateEdgeLabel: (id: string, label: string) => void;
  deleteSelected: () => void;
  recordNodeMove: (
    id: string,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => void;
  undo: () => void;
  redo: () => void;
  runLayout: () => void;
  clearToast: () => void;
  setNodeTypeVisibility: (type: GraphNodeType, visible: boolean) => void;
  setLabelFilter: (q: string) => void;
  resetViewFilters: () => void;
}

type PositionNodeChange = Extract<NodeChange, { type: "position" }>;

function normalizeNodePropertiesSnapshot(
  data: unknown,
): Record<string, unknown> | undefined {
  if (!data || typeof data !== "object") return undefined;
  const p = (data as { properties?: unknown }).properties;
  if (!p || typeof p !== "object" || Array.isArray(p)) return undefined;
  const o = p as Record<string, unknown>;
  if (Object.keys(o).length === 0) return undefined;
  return JSON.parse(JSON.stringify(o)) as Record<string, unknown>;
}

function nodePropertiesSnapshotsEqual(
  a: Record<string, unknown> | undefined,
  b: Record<string, unknown> | undefined,
): boolean {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

function graphDocumentToFlowState(doc: GraphDocument): {
  nodes: Node[];
  edges: Edge[];
  meta: GraphDocument["meta"];
} {
  const nodes: Node[] = doc.nodes.map((n) => {
    const src =
      n.data && typeof n.data === "object"
        ? { ...(n.data as Record<string, unknown>) }
        : {};
    return {
      id: n.id,
      type: normalizeGraphNodeType(n.type),
      position: n.position,
      data: {
        ...src,
        label: String(src.label ?? ""),
      },
    };
  });
  const edges: Edge[] = doc.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    data: { label: e.label },
  }));
  return { nodes, edges, meta: doc.meta };
}

function pickHistoryState(state: GraphState): GraphHistoryState {
  return {
    nodes: state.nodes.map((n) => ({
      ...n,
      type: normalizeGraphNodeType(n.type),
    })),
    edges: state.edges,
    selectedNodeId: state.selectedNodeId,
    selectedEdgeId: state.selectedEdgeId,
    isDirty: state.isDirty,
  };
}

function applyHistoryState(
  current: GraphState,
  next: GraphHistoryState,
): Partial<GraphState> {
  return {
    nodes: next.nodes.map((n) => ({
      ...n,
      type: normalizeGraphNodeType(n.type),
    })),
    edges: next.edges,
    selectedNodeId: next.selectedNodeId,
    selectedEdgeId: next.selectedEdgeId,
    isDirty: next.isDirty,
    canUndo: current.historyPast.length > 0,
    canRedo: current.historyFuture.length > 0,
  };
}

function buildGraphDocument(
  state: Pick<GraphState, "nodes" | "edges" | "meta">,
): GraphDocument {
  const { nodes, edges, meta } = state;
  return {
    meta: { ...meta, updatedAt: new Date().toISOString() },
    nodes: nodes.map((n) => {
      const src =
        n.data && typeof n.data === "object"
          ? { ...(n.data as Record<string, unknown>) }
          : {};
      return {
        id: n.id,
        type: normalizeGraphNodeType(n.type),
        position: n.position,
        data: {
          ...src,
          label: String(src.label ?? ""),
        },
      };
    }),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label:
        (e.data as { label: string })?.label ?? (e.label as string) ?? "",
    })),
  };
}

const AUTOSAVE_DEBOUNCE_MS = 500;
const AUTOSAVE_RETRY_MS = 2000;

let autosaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let persistWorkPromise: Promise<void> | null = null;
let saveAbortController: AbortController | null = null;
let saveInFlight = false;
let graphTouchedDuringSave = false;
let nodesRefAtSaveStart: Node[] | null = null;
let edgesRefAtSaveStart: Edge[] | null = null;

export const useGraphStore = create<GraphState>((set, get) => {
  let queuedPositionChanges = new Map<string, PositionNodeChange>();
  let positionFlushHandle: number | null = null;

  const flushQueuedPositionChanges = () => {
    positionFlushHandle = null;
    if (queuedPositionChanges.size === 0) return;
    const positionChanges = Array.from(queuedPositionChanges.values());
    queuedPositionChanges = new Map<string, PositionNodeChange>();
    set((s) => ({
      nodes: applyNodeChanges(positionChanges, s.nodes),
    }));
  };

  const queuePositionChanges = (changes: PositionNodeChange[]) => {
    for (const change of changes) {
      queuedPositionChanges.set(change.id, change);
    }
    if (positionFlushHandle !== null) return;
    positionFlushHandle = window.requestAnimationFrame(flushQueuedPositionChanges);
  };

  return {
  nodes: [],
  edges: [],
  selectedNodeId: null,
  selectedEdgeId: null,
  isDirty: false,
  isSaving: false,
  lastSaveError: null,
  isLoading: false,
  toast: null,
  meta: { version: 1, updatedAt: new Date().toISOString() },
  historyPast: [],
  historyFuture: [],
  historyLimit: 100,
  canUndo: false,
  canRedo: false,
  nodeTypeVisibility: defaultNodeTypeVisibility(),
  labelFilter: "",
  pendingImport: null,

  loadGraph: async () => {
    await drainAutosaveBeforeServerSync();
    set({ isLoading: true });
    try {
      const doc = await fetchGraph();
      const flow = graphDocumentToFlowState(doc);
      set({
        ...flow,
        isDirty: false,
        isSaving: false,
        lastSaveError: null,
        isLoading: false,
        pendingImport: null,
        historyPast: [],
        historyFuture: [],
        canUndo: false,
        canRedo: false,
      });
    } catch (err) {
      set({
        isLoading: false,
        toast: {
          message: `Could not load graph from server: ${(err as Error).message}`,
          type: "error",
        },
      });
    }
  },

  flushSaveNow: () => flushSaveNowImpl(),
  saveGraph: () => flushSaveNowImpl(),

  prepareImport: async (file: File) => {
    await drainAutosaveBeforeServerSync();
    set({ isLoading: true });
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        set({
          isLoading: false,
          toast: {
            message:
              "Import failed: the file is not valid JSON. Save as UTF-8 .json and try again.",
            type: "error",
          },
        });
        return;
      }

      if (parsedRootIsNeo4jExport(parsed)) {
        const prep = computeNeo4jLabelImportPrep(
          parsed as Record<string, unknown>,
        );
        set({
          isLoading: false,
          pendingImport: {
            rawData: parsed,
            labels: prep.labels,
            labelCounts: prep.labelCounts,
            initialMapping: prep.initialMapping,
          },
        });
        return;
      }

      const normalized = externalJsonToGraphDocument(parsed);
      if (!normalized.ok) {
        set({
          isLoading: false,
          toast: {
            message: `Import failed: ${normalized.error}`,
            type: "error",
          },
        });
        return;
      }
      const { updatedAt, graph } = await importGraph(normalized.doc);
      const flow = graphDocumentToFlowState(graph);
      set({
        ...flow,
        isDirty: false,
        isSaving: false,
        lastSaveError: null,
        isLoading: false,
        pendingImport: null,
        historyPast: [],
        historyFuture: [],
        canUndo: false,
        canRedo: false,
        toast: {
          message: updatedAt
            ? `Import complete — server saved (${updatedAt}).`
            : "Import complete — graph synced with server.",
          type: "success",
        },
      });
    } catch (err) {
      set({
        isLoading: false,
        toast: {
          message: `Import failed: ${(err as Error).message}`,
          type: "error",
        },
      });
    }
  },

  confirmImport: async (mapping: Record<string, GraphNodeType>) => {
    const pending = get().pendingImport;
    if (!pending) return;
    await drainAutosaveBeforeServerSync();
    set({ pendingImport: null, isLoading: true });
    try {
      const doc = neo4jExportToGraphDocument(
        pending.rawData as Neo4jExportDocument,
        { labelMapping: mapping },
      );
      const { updatedAt, graph } = await importGraph(doc);
      const flow = graphDocumentToFlowState(graph);
      set({
        ...flow,
        isDirty: false,
        isSaving: false,
        lastSaveError: null,
        isLoading: false,
        historyPast: [],
        historyFuture: [],
        canUndo: false,
        canRedo: false,
        toast: {
          message: updatedAt
            ? `Import complete — server saved (${updatedAt}).`
            : "Import complete — graph synced with server.",
          type: "success",
        },
      });
    } catch (err) {
      set({
        isLoading: false,
        toast: {
          message: `Import failed: ${(err as Error).message}`,
          type: "error",
        },
      });
    }
  },

  cancelImport: () => {
    set({ pendingImport: null });
  },

  exportGraphDownload: async () => {
    try {
      await downloadExportedGraph();
      set({ toast: { message: "Download started", type: "success" } });
    } catch (err) {
      set({
        toast: {
          message: `Export failed: ${(err as Error).message}`,
          type: "error",
        },
      });
    }
  },

  addNode: ({ x, y }) => {
    const id = `n${Date.now()}`;
    const newNode: Node = {
      id,
      type: "component",
      position: { x, y },
      data: { label: "New node" },
    };
    const cmd = createAddNodeCommand(newNode);
    set((s) => {
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: [] },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: [],
        canUndo: nextPast.length > 0,
        canRedo: false,
      };
    });
  },

  addEdge: (conn) => {
    const id = `e${Date.now()}`;
    const newEdge: Edge = {
      id,
      source: conn.source,
      target: conn.target,
      sourceHandle: conn.sourceHandle ?? undefined,
      targetHandle: conn.targetHandle ?? undefined,
      label: "relates_to",
      data: { label: "relates_to" },
    };
    const cmd = createAddEdgeCommand(newEdge);
    set((s) => {
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: [] },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: [],
        canUndo: nextPast.length > 0,
        canRedo: false,
      };
    });
  },

  onNodesChange: (changes) => {
    const removeIds = new Set(
      changes.filter((c) => c.type === "remove").map((c) => c.id),
    );
    const nonRemoveChanges = changes.filter((c) => c.type !== "remove");
    const positionChanges = nonRemoveChanges.filter(
      (c): c is PositionNodeChange => c.type === "position",
    );
    const immediateChanges = nonRemoveChanges.filter((c) => c.type !== "position");
    const hasNonMoveMutation = nonRemoveChanges.some(
      (c) => c.type !== "select" && c.type !== "dimensions" && c.type !== "position",
    );

    set((s) => {
      let historyState = pickHistoryState(s);
      let nextPast = s.historyPast;
      let nextFuture = s.historyFuture;

      if (removeIds.size > 0) {
        const removedNodes = historyState.nodes.filter((node) => removeIds.has(node.id));
        for (const node of removedNodes) {
          const connectedEdges = historyState.edges.filter(
            (edge) => edge.source === node.id || edge.target === node.id,
          );
          const cmd = createRemoveNodeWithEdgesCommand(node, connectedEdges);
          historyState = cmd.do(historyState);
          nextPast = [...nextPast, cmd].slice(-s.historyLimit);
          nextFuture = [];
        }
      }

      const nextNodes = applyNodeChanges(immediateChanges, historyState.nodes);
      return {
        nodes: nextNodes,
        edges: historyState.edges,
        selectedNodeId: historyState.selectedNodeId,
        selectedEdgeId: historyState.selectedEdgeId,
        isDirty: hasNonMoveMutation ? true : historyState.isDirty,
        historyPast: nextPast,
        historyFuture: nextFuture,
        canUndo: nextPast.length > 0,
        canRedo: nextFuture.length > 0,
      };
    });

    if (positionChanges.length > 0) {
      queuePositionChanges(positionChanges);
    }
  },

  onEdgesChange: (changes) => {
    const removeIds = new Set(
      changes.filter((c) => c.type === "remove").map((c) => c.id),
    );
    const nonRemoveChanges = changes.filter((c) => c.type !== "remove");
    const hasMutation = nonRemoveChanges.some((c) => c.type !== "select");

    set((s) => {
      let historyState = pickHistoryState(s);
      let nextPast = s.historyPast;
      let nextFuture = s.historyFuture;

      if (removeIds.size > 0) {
        const removedEdges = historyState.edges.filter((edge) =>
          removeIds.has(edge.id),
        );
        for (const edge of removedEdges) {
          const cmd = createRemoveEdgeCommand(edge);
          historyState = cmd.do(historyState);
          nextPast = [...nextPast, cmd].slice(-s.historyLimit);
          nextFuture = [];
        }
      }

      const nextEdges = applyEdgeChanges(nonRemoveChanges, historyState.edges);
      return {
        nodes: historyState.nodes,
        edges: nextEdges,
        selectedNodeId: historyState.selectedNodeId,
        selectedEdgeId: historyState.selectedEdgeId,
        isDirty: hasMutation ? true : historyState.isDirty,
        historyPast: nextPast,
        historyFuture: nextFuture,
        canUndo: nextPast.length > 0,
        canRedo: nextFuture.length > 0,
      };
    });
  },

  selectNode: (id) =>
    set((s) => {
      if (s.selectedNodeId === id && s.selectedEdgeId === null) return {};
      return { selectedNodeId: id, selectedEdgeId: null };
    }),
  selectEdge: (id) =>
    set((s) => {
      if (s.selectedEdgeId === id && s.selectedNodeId === null) return {};
      return { selectedEdgeId: id, selectedNodeId: null };
    }),

  updateNodeLabel: (id, label) => {
    set((s) => {
      const target = s.nodes.find((n) => n.id === id);
      if (!target) return {};
      const previousLabel = String((target.data as { label: string }).label ?? "");
      if (previousLabel === label) return {};
      const cmd = createUpdateNodeLabelCommand(id, previousLabel, label);
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: [] },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: [],
        canUndo: nextPast.length > 0,
        canRedo: false,
      };
    });
  },

  updateNodeType: (id, type) => {
    set((s) => {
      const current = s.nodes.find((n) => n.id === id);
      if (!current) return {};
      const nextType = normalizeGraphNodeType(type || "component");
      if (normalizeGraphNodeType(current.type) === nextType) return {};
      return {
        nodes: s.nodes.map((n) => (n.id === id ? { ...n, type: nextType } : n)),
        isDirty: true,
      };
    });
  },

  updateNodeProperties: (id, properties) => {
    set((s) => {
      const target = s.nodes.find((n) => n.id === id);
      if (!target) return {};
      const previous = normalizeNodePropertiesSnapshot(target.data);
      const nextClean =
        Object.keys(properties).length === 0
          ? undefined
          : (JSON.parse(JSON.stringify(properties)) as Record<string, unknown>);
      if (nodePropertiesSnapshotsEqual(previous, nextClean)) return {};
      const cmd = createUpdateNodePropertiesCommand(id, previous, nextClean);
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: [] },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: [],
        canUndo: nextPast.length > 0,
        canRedo: false,
      };
    });
  },

  updateEdgeLabel: (id, label) => {
    set((s) => {
      const target = s.edges.find((e) => e.id === id);
      if (!target) return {};
      const previousLabel = String(
        (target.data as { label: string } | undefined)?.label ?? target.label ?? "",
      );
      if (previousLabel === label) return {};
      const cmd = createUpdateEdgeLabelCommand(id, previousLabel, label);
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: [] },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: [],
        canUndo: nextPast.length > 0,
        canRedo: false,
      };
    });
  },

  deleteSelected: () => {
    const { selectedNodeId, selectedEdgeId } = get();
    if (selectedNodeId) {
      set((s) => {
        const node = s.nodes.find((n) => n.id === selectedNodeId);
        if (!node) return {};
        const connectedEdges = s.edges.filter(
          (edge) =>
            edge.source === selectedNodeId || edge.target === selectedNodeId,
        );
        const cmd = createRemoveNodeWithEdgesCommand(node, connectedEdges);
        const current = pickHistoryState(s);
        const applied = cmd.do(current);
        const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
        return {
          ...applyHistoryState(
            { ...s, historyPast: nextPast, historyFuture: [] },
            applied,
          ),
          historyPast: nextPast,
          historyFuture: [],
          canUndo: nextPast.length > 0,
          canRedo: false,
        };
      });
    } else if (selectedEdgeId) {
      set((s) => {
        const edge = s.edges.find((e) => e.id === selectedEdgeId);
        if (!edge) return {};
        const cmd = createRemoveEdgeCommand(edge);
        const current = pickHistoryState(s);
        const applied = cmd.do(current);
        const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
        return {
          ...applyHistoryState(
            { ...s, historyPast: nextPast, historyFuture: [] },
            applied,
          ),
          historyPast: nextPast,
          historyFuture: [],
          canUndo: nextPast.length > 0,
          canRedo: false,
        };
      });
    }
  },

  recordNodeMove: (id, from, to) => {
    if (from.x === to.x && from.y === to.y) return;
    set((s) => {
      const cmd = createMoveNodeCommand(id, from, to);
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: [] },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: [],
        canUndo: nextPast.length > 0,
        canRedo: false,
      };
    });
  },

  undo: () => {
    set((s) => {
      if (s.historyPast.length === 0) return {};
      const cmd = s.historyPast[s.historyPast.length - 1];
      const nextPast = s.historyPast.slice(0, -1);
      const nextFuture = [...s.historyFuture, cmd];
      const current = pickHistoryState(s);
      const applied = cmd.undo(current);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: nextFuture },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: nextFuture,
        canUndo: nextPast.length > 0,
        canRedo: nextFuture.length > 0,
      };
    });
  },

  redo: () => {
    set((s) => {
      if (s.historyFuture.length === 0) return {};
      const cmd = s.historyFuture[s.historyFuture.length - 1];
      const nextFuture = s.historyFuture.slice(0, -1);
      const nextPast = [...s.historyPast, cmd].slice(-s.historyLimit);
      const current = pickHistoryState(s);
      const applied = cmd.do(current);
      return {
        ...applyHistoryState(
          { ...s, historyPast: nextPast, historyFuture: nextFuture },
          applied,
        ),
        historyPast: nextPast,
        historyFuture: nextFuture,
        canUndo: nextPast.length > 0,
        canRedo: nextFuture.length > 0,
      };
    });
  },

  runLayout: () => {
    const { nodes, edges } = get();
    const laid = dagreLayout(nodes, edges);
    set({ nodes: laid, isDirty: true });
  },

  clearToast: () => set({ toast: null }),

  setNodeTypeVisibility: (type, visible) =>
    set((s) => {
      if (s.nodeTypeVisibility[type] === visible) return {};
      const nodeTypeVisibility = { ...s.nodeTypeVisibility, [type]: visible };
      return { nodeTypeVisibility };
    }),

  setLabelFilter: (q) =>
    set((s) => {
      const labelFilter = q;
      if (labelFilter === s.labelFilter) return {};
      return { labelFilter };
    }),

  resetViewFilters: () =>
    set((s) => {
      const defaults = defaultNodeTypeVisibility();
      const unchanged =
        s.labelFilter === "" &&
        s.nodeTypeVisibility.component === defaults.component &&
        s.nodeTypeVisibility.entity === defaults.entity &&
        s.nodeTypeVisibility.event === defaults.event;
      if (unchanged) return {};
      return { nodeTypeVisibility: defaults, labelFilter: "" };
    }),
  };
});

function cancelAutosaveDebounce() {
  if (autosaveDebounceTimer !== null) {
    clearTimeout(autosaveDebounceTimer);
    autosaveDebounceTimer = null;
  }
}

function abortAutosaveRequest() {
  saveAbortController?.abort();
}

function scheduleAutosaveDebounced() {
  cancelAutosaveDebounce();
  autosaveDebounceTimer = window.setTimeout(() => {
    autosaveDebounceTimer = null;
    if (!useGraphStore.getState().isDirty) return;
    ensurePersistWork();
  }, AUTOSAVE_DEBOUNCE_MS);
}

function scheduleAutosaveRetry() {
  cancelAutosaveDebounce();
  autosaveDebounceTimer = window.setTimeout(() => {
    autosaveDebounceTimer = null;
    if (!useGraphStore.getState().isDirty) return;
    ensurePersistWork();
  }, AUTOSAVE_RETRY_MS);
}

function ensurePersistWork() {
  if (persistWorkPromise) return;
  persistWorkPromise = runPersistWork().finally(() => {
    persistWorkPromise = null;
  });
}

async function runPersistWork(): Promise<void> {
  if (!useGraphStore.getState().isDirty) return;

  saveInFlight = true;
  useGraphStore.setState({ isSaving: true });

  try {
    while (true) {
      if (!useGraphStore.getState().isDirty) {
        useGraphStore.setState({ isSaving: false, lastSaveError: null });
        return;
      }

      saveAbortController = new AbortController();
      const signal = saveAbortController.signal;
      graphTouchedDuringSave = false;
      const snap = useGraphStore.getState();
      nodesRefAtSaveStart = snap.nodes;
      edgesRefAtSaveStart = snap.edges;

      const doc = buildGraphDocument(snap);

      try {
        const { updatedAt } = await persistGraphToServer(doc, { signal });
        useGraphStore.setState((s) => ({
          meta: { ...s.meta, updatedAt },
        }));

        if (graphTouchedDuringSave) {
          continue;
        }

        useGraphStore.setState({
          isDirty: false,
          isSaving: false,
          lastSaveError: null,
        });
        return;
      } catch (e) {
        const err = e as Error & { name?: string };
        if (err.name === "AbortError" || signal.aborted) {
          useGraphStore.setState({ isSaving: false });
          return;
        }
        useGraphStore.setState({
          isSaving: false,
          lastSaveError: err.message,
          toast: {
            message: `Save failed: ${err.message}`,
            type: "error",
          },
        });
        scheduleAutosaveRetry();
        return;
      }
    }
  } finally {
    saveInFlight = false;
    saveAbortController = null;
    nodesRefAtSaveStart = null;
    edgesRefAtSaveStart = null;
  }
}

async function flushSaveNowImpl(): Promise<void> {
  cancelAutosaveDebounce();
  if (!useGraphStore.getState().isDirty) return;
  if (!persistWorkPromise) {
    persistWorkPromise = runPersistWork().finally(() => {
      persistWorkPromise = null;
    });
  }
  const firstRun = persistWorkPromise;
  await firstRun.catch(() => {});
  if (!useGraphStore.getState().isDirty) return;
  if (persistWorkPromise !== null) return;
  persistWorkPromise = runPersistWork().finally(() => {
    persistWorkPromise = null;
  });
  await persistWorkPromise.catch(() => {});
}

async function drainAutosaveBeforeServerSync(): Promise<void> {
  cancelAutosaveDebounce();
  abortAutosaveRequest();
  if (persistWorkPromise) {
    try {
      await persistWorkPromise;
    } catch {
      /* aborted or save error */
    }
  }
}

let prevIsDirty = useGraphStore.getState().isDirty;
useGraphStore.subscribe((s) => {
  const dirty = s.isDirty;
  if (dirty && !prevIsDirty) scheduleAutosaveDebounced();
  if (!dirty && prevIsDirty) cancelAutosaveDebounce();
  prevIsDirty = dirty;
});

useGraphStore.subscribe((state) => {
  if (
    saveInFlight &&
    nodesRefAtSaveStart &&
    edgesRefAtSaveStart &&
    (state.nodes !== nodesRefAtSaveStart ||
      state.edges !== edgesRefAtSaveStart)
  ) {
    graphTouchedDuringSave = true;
  }
});
