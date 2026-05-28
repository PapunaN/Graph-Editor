import type { Edge, Node } from "@xyflow/react";

export interface GraphHistoryState {
  nodes: Node[];
  edges: Edge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  isDirty: boolean;
}

export interface GraphCommand {
  label: string;
  do: (state: GraphHistoryState) => GraphHistoryState;
  undo: (state: GraphHistoryState) => GraphHistoryState;
}

type XY = { x: number; y: number };

function withDirty(state: GraphHistoryState): GraphHistoryState {
  return { ...state, isDirty: true };
}

function removeEdgeById(edges: Edge[], edgeId: string): Edge[] {
  return edges.filter((edge) => edge.id !== edgeId);
}

export function createAddNodeCommand(node: Node): GraphCommand {
  return {
    label: "add_node",
    do: (state) => withDirty({ ...state, nodes: [...state.nodes, node] }),
    undo: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.filter((n) => n.id !== node.id),
        selectedNodeId:
          state.selectedNodeId === node.id ? null : state.selectedNodeId,
      }),
  };
}

export function createRemoveNodeWithEdgesCommand(
  node: Node,
  connectedEdges: Edge[],
): GraphCommand {
  const connectedEdgeIds = new Set(connectedEdges.map((edge) => edge.id));
  return {
    label: "remove_node_with_edges",
    do: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.filter((n) => n.id !== node.id),
        edges: state.edges.filter((edge) => !connectedEdgeIds.has(edge.id)),
        selectedNodeId: state.selectedNodeId === node.id ? null : state.selectedNodeId,
        selectedEdgeId: connectedEdgeIds.has(state.selectedEdgeId ?? "")
          ? null
          : state.selectedEdgeId,
      }),
    undo: (state) =>
      withDirty({
        ...state,
        nodes: [...state.nodes, node],
        edges: [...state.edges, ...connectedEdges.filter((edge) => !state.edges.some((e) => e.id === edge.id))],
      }),
  };
}

export function createAddEdgeCommand(edge: Edge): GraphCommand {
  return {
    label: "add_edge",
    do: (state) => withDirty({ ...state, edges: [...state.edges, edge] }),
    undo: (state) =>
      withDirty({
        ...state,
        edges: removeEdgeById(state.edges, edge.id),
        selectedEdgeId:
          state.selectedEdgeId === edge.id ? null : state.selectedEdgeId,
      }),
  };
}

export function createRemoveEdgeCommand(edge: Edge): GraphCommand {
  return {
    label: "remove_edge",
    do: (state) =>
      withDirty({
        ...state,
        edges: removeEdgeById(state.edges, edge.id),
        selectedEdgeId:
          state.selectedEdgeId === edge.id ? null : state.selectedEdgeId,
      }),
    undo: (state) =>
      withDirty({
        ...state,
        edges: [...state.edges, edge],
      }),
  };
}

export function createMoveNodeCommand(
  nodeId: string,
  from: XY,
  to: XY,
): GraphCommand {
  return {
    label: "move_node",
    do: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.map((node) =>
          node.id === nodeId ? { ...node, position: to } : node,
        ),
      }),
    undo: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.map((node) =>
          node.id === nodeId ? { ...node, position: from } : node,
        ),
      }),
  };
}

export function createUpdateNodeLabelCommand(
  nodeId: string,
  previousLabel: string,
  nextLabel: string,
): GraphCommand {
  return {
    label: "update_node_label",
    do: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.map((node) =>
          node.id === nodeId
            ? { ...node, data: { ...node.data, label: nextLabel } }
            : node,
        ),
      }),
    undo: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.map((node) =>
          node.id === nodeId
            ? { ...node, data: { ...node.data, label: previousLabel } }
            : node,
        ),
      }),
  };
}

function clonePropsSnapshot(
  p: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (p === undefined || Object.keys(p).length === 0) return undefined;
  return JSON.parse(JSON.stringify(p)) as Record<string, unknown>;
}

function applyDataProperties(
  data: Record<string, unknown>,
  nextProps: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out = { ...data };
  if (nextProps === undefined || Object.keys(nextProps).length === 0) {
    delete out.properties;
  } else {
    out.properties = JSON.parse(JSON.stringify(nextProps)) as Record<
      string,
      unknown
    >;
  }
  return out;
}

export function createUpdateNodePropertiesCommand(
  nodeId: string,
  previousProps: Record<string, unknown> | undefined,
  nextProps: Record<string, unknown> | undefined,
): GraphCommand {
  const prevSnap = clonePropsSnapshot(previousProps);
  const nextSnap = clonePropsSnapshot(nextProps);
  return {
    label: "update_node_properties",
    do: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.map((node) => {
          if (node.id !== nodeId) return node;
          const data = { ...(node.data as Record<string, unknown>) };
          return {
            ...node,
            data: applyDataProperties(data, nextSnap),
          };
        }),
      }),
    undo: (state) =>
      withDirty({
        ...state,
        nodes: state.nodes.map((node) => {
          if (node.id !== nodeId) return node;
          const data = { ...(node.data as Record<string, unknown>) };
          return {
            ...node,
            data: applyDataProperties(data, prevSnap),
          };
        }),
      }),
  };
}

export function createUpdateEdgeLabelCommand(
  edgeId: string,
  previousLabel: string,
  nextLabel: string,
): GraphCommand {
  return {
    label: "update_edge_label",
    do: (state) =>
      withDirty({
        ...state,
        edges: state.edges.map((edge) =>
          edge.id === edgeId
            ? { ...edge, label: nextLabel, data: { ...edge.data, label: nextLabel } }
            : edge,
        ),
      }),
    undo: (state) =>
      withDirty({
        ...state,
        edges: state.edges.map((edge) =>
          edge.id === edgeId
            ? {
                ...edge,
                label: previousLabel,
                data: { ...edge.data, label: previousLabel },
              }
            : edge,
        ),
      }),
  };
}
