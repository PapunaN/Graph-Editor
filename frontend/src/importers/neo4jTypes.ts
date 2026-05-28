/** Loose shapes for externally exported Neo4j JSON (no driver types). */

export interface Neo4jExportNode {
  elementId?: string;
  id?: string | number;
  identity?: number | string;
  labels?: string[];
  properties?: Record<string, unknown>;
}

export interface Neo4jExportRelationship {
  elementId?: string;
  id?: string | number;
  identity?: number | string;
  type?: string;
  startNodeElementId?: string;
  endNodeElementId?: string;
  start?: number | string;
  end?: number | string;
  properties?: Record<string, unknown>;
}

export interface Neo4jExportDocument {
  format?: string;
  nodes?: Neo4jExportNode[];
  relationships?: Neo4jExportRelationship[];
}
