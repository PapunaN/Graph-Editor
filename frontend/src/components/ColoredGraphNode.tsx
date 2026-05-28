import React, { memo } from "react";
import { Handle, Position, type Node, type NodeProps, type NodeTypes } from "@xyflow/react";
import { normalizeGraphNodeType, type GraphNodeType } from "../utils/graphFilter";

type GraphFlowNode = Node<{ label: string }>;

const NODE_WIDTH = 160;
const NODE_HEIGHT = 48;

const TYPE_BG: Record<GraphNodeType, string> = {
  component: "#4A90D9",
  entity: "#7B68EE",
  event: "#E07B54",
};

function backgroundForType(type: string | undefined): string {
  return TYPE_BG[normalizeGraphNodeType(type)];
}

function ColoredGraphNodeInner({
  data,
  isConnectable,
  type,
}: NodeProps<GraphFlowNode>) {
  const bg = backgroundForType(type);
  const label = String(data.label ?? "");

  return (
    <>
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={isConnectable}
      />
      <div
        style={{
          width: NODE_WIDTH,
          minHeight: NODE_HEIGHT,
          boxSizing: "border-box",
          padding: "8px 12px",
          borderRadius: 6,
          background: bg,
          color: "#fff",
          fontFamily: "IBM Plex Sans, sans-serif",
          fontSize: 13,
          fontWeight: 500,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          lineHeight: 1.25,
          border: "1px solid rgba(255,255,255,0.12)",
        }}
      >
        {label}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={isConnectable}
      />
    </>
  );
}

export const ColoredGraphNode = memo(ColoredGraphNodeInner);

export const graphNodeTypes = {
  component: ColoredGraphNode,
  entity: ColoredGraphNode,
  event: ColoredGraphNode,
} satisfies NodeTypes;
