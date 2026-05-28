export interface GraphMeta {
  version: number;
  updatedAt: string;
}

export interface NodeData {
  label: string;
  properties?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface GraphNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: NodeData;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
}

export interface GraphDocument {
  meta: GraphMeta;
  nodes: GraphNode[];
  edges: GraphEdge[];
}
