import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  type Edge,
  type NodeMouseHandler,
  type EdgeMouseHandler,
  type OnConnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useGraphStore } from "../store/graphStore";
import { getVisibleNodeIds } from "../utils/graphFilter";
import {
  getCategoryEdgeStroke,
  getEdgeCategory,
  normalizeEdgeLabel,
} from "../utils/edgeCategory";
import { graphNodeTypes } from "./ColoredGraphNode";

const CANVAS_STYLE: React.CSSProperties = { background: "#0f1117" };
const CONTAINER_STYLE: React.CSSProperties = {
  flex: 1,
  height: "100%",
  position: "relative",
};
const DEFAULT_EDGE_OPTIONS = {
  animated: false,
  markerEnd: { type: MarkerType.ArrowClosed },
};
const CONTROLS_STYLE: React.CSSProperties = {
  background: "#161b27",
  border: "1px solid #2a3144",
  borderRadius: 6,
};
const MINIMAP_STYLE: React.CSSProperties = {
  background: "#161b27",
  border: "1px solid #2a3144",
};

const IMPACT_TRACE_HIGHLIGHT = "#E05454";
const BANNER_STYLE: React.CSSProperties = {
  position: "absolute",
  top: 12,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 10,
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "8px 14px",
  background: "#161b27",
  border: "1px solid #2a3144",
  borderRadius: 6,
  color: "#e8eaef",
  fontFamily: "IBM Plex Sans, sans-serif",
  fontSize: 13,
  boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
  maxWidth: "calc(100% - 48px)",
  pointerEvents: "auto",
};

function collectDownstreamNodeIds(
  startId: string,
  edgeList: Edge[],
  visibleIds: Set<string>,
): Set<string> {
  if (!visibleIds.has(startId)) return new Set();
  const reachable = new Set<string>([startId]);
  const queue: string[] = [startId];
  while (queue.length > 0) {
    const u = queue.shift()!;
    for (const e of edgeList) {
      if (e.source !== u) continue;
      if (!visibleIds.has(e.source) || !visibleIds.has(e.target)) continue;
      if (reachable.has(e.target)) continue;
      reachable.add(e.target);
      queue.push(e.target);
    }
  }
  return reachable;
}

type ImpactTraceState = {
  affectedIds: Set<string>;
  sourceLabel: string;
};

type ContextMenuState = { x: number; y: number; nodeId: string };

export const GraphCanvas = React.memo(function GraphCanvas() {
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const nodeTypeVisibility = useGraphStore((s) => s.nodeTypeVisibility);
  const labelFilter = useGraphStore((s) => s.labelFilter);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const addEdge = useGraphStore((s) => s.addEdge);
  const selectNode = useGraphStore((s) => s.selectNode);
  const selectEdge = useGraphStore((s) => s.selectEdge);
  const recordNodeMove = useGraphStore((s) => s.recordNodeMove);
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId);
  const selectedEdgeId = useGraphStore((s) => s.selectedEdgeId);

  const [impactTrace, setImpactTrace] = useState<ImpactTraceState | null>(
    null,
  );
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(
    null,
  );

  const visibleIds = useMemo(
    () => getVisibleNodeIds(nodes, nodeTypeVisibility, labelFilter),
    [nodes, nodeTypeVisibility, labelFilter],
  );

  const selectionFocusNodeIds = useMemo(() => {
    if (!selectedNodeId) return null;
    const set = new Set<string>([selectedNodeId]);
    for (const e of edges) {
      if (!visibleIds.has(e.source) || !visibleIds.has(e.target)) continue;
      if (e.source === selectedNodeId) set.add(e.target);
      if (e.target === selectedNodeId) set.add(e.source);
    }
    return set;
  }, [selectedNodeId, edges, visibleIds]);

  const displayNodes = useMemo(
    () =>
      nodes.map((n) => {
        const hidden = !visibleIds.has(n.id);
        const baseStyle = {
          ...(n.style as React.CSSProperties | undefined),
        };

        let opacity = 1;
        let boxShadow: string | undefined;
        let borderRadius: number | undefined;

        if (!hidden) {
          if (impactTrace) {
            if (impactTrace.affectedIds.has(n.id)) {
              opacity = 1;
              boxShadow = `0 0 0 3px ${IMPACT_TRACE_HIGHLIGHT}`;
              borderRadius = 6;
            } else {
              opacity = 0.1;
            }
          } else if (selectionFocusNodeIds) {
            opacity = selectionFocusNodeIds.has(n.id) ? 1 : 0.15;
          }
        }

        return {
          ...n,
          hidden,
          style: {
            ...baseStyle,
            opacity,
            ...(boxShadow ? { boxShadow } : {}),
            ...(borderRadius != null ? { borderRadius } : {}),
          },
        };
      }),
    [nodes, visibleIds, impactTrace, selectionFocusNodeIds],
  );

  const displayEdges = useMemo(
    () =>
      edges.map((e) => {
        const hidden =
          !visibleIds.has(e.source) || !visibleIds.has(e.target);
        const labelVisible =
          selectedEdgeId === e.id ||
          selectedNodeId === e.source ||
          selectedNodeId === e.target;
        const baseLabelOpacity = labelVisible ? 1 : 0;
        const pe = (labelVisible ? "auto" : "none") as React.CSSProperties["pointerEvents"];

        const category = getEdgeCategory(normalizeEdgeLabel(e));
        const strokeProps = getCategoryEdgeStroke(category);

        let dim = 1;
        if (!hidden) {
          if (impactTrace) {
            dim =
              impactTrace.affectedIds.has(e.source) &&
              impactTrace.affectedIds.has(e.target)
                ? 1
                : 0.1;
          } else if (selectedNodeId) {
            dim =
              e.source === selectedNodeId || e.target === selectedNodeId
                ? 1
                : 0.15;
          }
        }

        const labelOpacity = baseLabelOpacity * dim;

        return {
          ...e,
          hidden,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeProps.stroke,
          },
          style: {
            ...(e.style as React.CSSProperties | undefined),
            stroke: strokeProps.stroke,
            strokeWidth: strokeProps.strokeWidth,
            ...(strokeProps.strokeDasharray
              ? { strokeDasharray: strokeProps.strokeDasharray }
              : {}),
            opacity: dim,
          },
          labelStyle: {
            ...(e.labelStyle as React.CSSProperties | undefined),
            opacity: labelOpacity,
            pointerEvents: pe,
          },
          labelBgStyle: {
            ...(e.labelBgStyle as React.CSSProperties | undefined),
            opacity: labelOpacity,
            pointerEvents: pe,
          },
        };
      }),
    [
      edges,
      visibleIds,
      selectedEdgeId,
      selectedNodeId,
      impactTrace,
    ],
  );

  useEffect(() => {
    if (selectedNodeId && !visibleIds.has(selectedNodeId)) {
      selectNode(null);
    }
    if (!selectedEdgeId) return;
    const edge = edges.find((e) => e.id === selectedEdgeId);
    if (!edge) return;
    if (!visibleIds.has(edge.source) || !visibleIds.has(edge.target)) {
      selectEdge(null);
    }
  }, [edges, selectedEdgeId, selectedNodeId, selectEdge, selectNode, visibleIds]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    // Bubble phase so inner menu mousedown can stopPropagation before this runs
    document.addEventListener("mousedown", close, false);
    return () => document.removeEventListener("mousedown", close, false);
  }, [contextMenu]);

  const dragStartPositions = useRef<Map<string, { x: number; y: number }>>(
    new Map(),
  );

  const handleConnect: OnConnect = useCallback(
    (conn) => addEdge(conn),
    [addEdge],
  );

  const handleNodeClick: NodeMouseHandler = useCallback(
    (_evt, node) => selectNode(node.id),
    [selectNode],
  );

  const handleEdgeClick: EdgeMouseHandler = useCallback(
    (_evt, edge) => selectEdge(edge.id),
    [selectEdge],
  );

  const handlePaneClick = useCallback(() => {
    setContextMenu(null);
    selectNode(null);
    selectEdge(null);
  }, [selectNode, selectEdge]);

  const handleNodeContextMenu: NodeMouseHandler = useCallback((evt, node) => {
    evt.preventDefault();
    setContextMenu({ x: evt.clientX, y: evt.clientY, nodeId: node.id });
  }, []);

  const handleClearImpactTrace = useCallback(() => {
    setImpactTrace(null);
  }, []);

  const handleTraceDownstreamClick = useCallback(() => {
    if (!contextMenu) return;
    const { nodeId } = contextMenu;
    const affectedIds = collectDownstreamNodeIds(nodeId, edges, visibleIds);
    const node = nodes.find((n) => n.id === nodeId);
    const sourceLabel = String(
      (node?.data as { label?: string } | undefined)?.label ?? nodeId,
    );
    setImpactTrace({ affectedIds, sourceLabel });
    setContextMenu(null);
  }, [contextMenu, edges, visibleIds, nodes]);

  const handleNodeDragStart: NodeMouseHandler = useCallback((_evt, node) => {
    dragStartPositions.current.set(node.id, {
      x: node.position.x,
      y: node.position.y,
    });
  }, []);

  const handleNodeDragStop: NodeMouseHandler = useCallback(
    (_evt, node) => {
      const start = dragStartPositions.current.get(node.id);
      dragStartPositions.current.delete(node.id);
      if (!start) return;
      recordNodeMove(node.id, start, {
        x: node.position.x,
        y: node.position.y,
      });
    },
    [recordNodeMove],
  );

  return (
    <div style={CONTAINER_STYLE}>
      {impactTrace && (
        <div style={BANNER_STYLE}>
          <span>
            Impact trace: {impactTrace.affectedIds.size} nodes affected
            downstream from {impactTrace.sourceLabel}
          </span>
          <button
            type="button"
            onClick={handleClearImpactTrace}
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              border: "1px solid #3d4a6b",
              background: "#2a3144",
              color: "#e8eaef",
              fontSize: 12,
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Clear
          </button>
        </div>
      )}
      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={graphNodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onPaneClick={handlePaneClick}
        onNodeContextMenu={handleNodeContextMenu}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        fitView
        colorMode="dark"
        style={CANVAS_STYLE}
        defaultEdgeOptions={DEFAULT_EDGE_OPTIONS}
      >
        <Background color="#1e2538" gap={24} size={1} />
        <Controls style={CONTROLS_STYLE} />
        <MiniMap
          style={MINIMAP_STYLE}
          nodeColor="#2d3a7c"
          maskColor="rgba(15,17,23,0.7)"
        />
      </ReactFlow>
      {contextMenu && (
        <div
          role="menu"
          style={{
            position: "fixed",
            left: contextMenu.x,
            top: contextMenu.y,
            zIndex: 10000,
            background: "#161b27",
            border: "1px solid #2a3144",
            borderRadius: 6,
            padding: 4,
            boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
          }}
          onMouseDown={(evt) => evt.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleTraceDownstreamClick}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "8px 12px",
              border: "none",
              borderRadius: 4,
              background: "transparent",
              color: "#e8eaef",
              fontSize: 13,
              cursor: "pointer",
              fontFamily: "IBM Plex Sans, sans-serif",
              whiteSpace: "nowrap",
            }}
          >
            Trace downstream impact
          </button>
        </div>
      )}
    </div>
  );
});
