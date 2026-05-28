import React from "react";
import { useGraphStore } from "../store/graphStore";
import { GRAPH_NODE_TYPES, normalizeGraphNodeType } from "../utils/graphFilter";

type PropRow = { key: string; value: string };

function formatPropertyValueForInput(v: unknown): string {
  if (v === undefined) return "";
  if (typeof v === "object" && v !== null) {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  if (v === null) return "null";
  return String(v);
}

/** Try JSON.parse first so numbers, booleans, objects, arrays work; else keep string. */
function parsePropertyValue(raw: string): unknown {
  const t = raw.trim();
  if (t === "") return "";
  try {
    return JSON.parse(t);
  } catch {
    return raw;
  }
}

function propertiesToRows(p: Record<string, unknown> | undefined): PropRow[] {
  if (!p || typeof p !== "object") return [];
  return Object.entries(p)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => ({ key: k, value: formatPropertyValueForInput(v) }));
}

function stablePropsKey(p: Record<string, unknown> | undefined): string {
  if (!p || typeof p !== "object") return "";
  try {
    return JSON.stringify(p, Object.keys(p).sort());
  } catch {
    return "";
  }
}

const LABEL_DEBOUNCE_MS = 400;

/**
 * Local draft + debounced commit so each keystroke does not create an undo step
 * or trigger autosave. Flushes on blur and unmount when the draft differs from
 * what was last committed to the store.
 */
function useDebouncedInspectorLabel(
  entityId: string | undefined,
  storeLabel: string,
  commit: (id: string, value: string) => void,
  debounceMs = LABEL_DEBOUNCE_MS,
) {
  const [draft, setDraft] = React.useState(storeLabel);
  const lastCommitted = React.useRef(storeLabel);
  const draftRef = React.useRef(storeLabel);
  const idRef = React.useRef(entityId);
  const prevIdRef = React.useRef<string | undefined>(undefined);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  idRef.current = entityId;
  draftRef.current = draft;

  React.useEffect(() => {
    if (entityId == null) {
      prevIdRef.current = undefined;
      return;
    }
    if (prevIdRef.current !== entityId) {
      prevIdRef.current = entityId;
      setDraft(storeLabel);
      draftRef.current = storeLabel;
      lastCommitted.current = storeLabel;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [entityId, storeLabel]);

  React.useEffect(() => {
    if (entityId == null) return;
    if (storeLabel === lastCommitted.current) return;
    setDraft(storeLabel);
    draftRef.current = storeLabel;
    lastCommitted.current = storeLabel;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [entityId, storeLabel]);

  const flush = React.useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const id = idRef.current;
    if (id == null) return;
    const v = draftRef.current;
    if (v === lastCommitted.current) return;
    lastCommitted.current = v;
    commit(id, v);
  }, [commit]);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const id = idRef.current;
      const v = draftRef.current;
      if (id != null && v !== lastCommitted.current) {
        lastCommitted.current = v;
        commit(id, v);
      }
    };
  }, [commit]);

  const onChange = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = e.target.value;
      setDraft(v);
      draftRef.current = v;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const id = idRef.current;
        if (id == null) return;
        const next = draftRef.current;
        if (next === lastCommitted.current) return;
        lastCommitted.current = next;
        commit(id, next);
      }, debounceMs);
    },
    [commit, debounceMs],
  );

  const onBlur = React.useCallback(() => {
    flush();
  }, [flush]);

  return { draft, onChange, onBlur };
}

function NodePropertiesEditor({
  nodeId,
  properties,
  onApply,
}: {
  nodeId: string;
  properties: Record<string, unknown> | undefined;
  onApply: (id: string, props: Record<string, unknown>) => void;
}) {
  const [rows, setRows] = React.useState<PropRow[]>([]);
  const propsKey = stablePropsKey(properties);

  React.useEffect(() => {
    setRows(propertiesToRows(properties));
  }, [nodeId, propsKey]);

  const apply = () => {
    const out: Record<string, unknown> = {};
    for (const row of rows) {
      const k = row.key.trim();
      if (!k) continue;
      out[k] = parsePropertyValue(row.value);
    }
    onApply(nodeId, out);
  };

  return (
    <div style={styles.propertiesBlock}>
      <div style={styles.propertiesHint}>
        Key / value pairs. Values can be JSON (numbers, booleans, objects). Apply
        saves one undo step.
      </div>
      <div style={styles.propertiesRows}>
        {rows.map((row, i) => (
          <div key={i} style={styles.propRow}>
            <input
              style={styles.propKeyInput}
              placeholder="key"
              value={row.key}
              onChange={(e) => {
                const next = [...rows];
                next[i] = { ...next[i], key: e.target.value };
                setRows(next);
              }}
            />
            <input
              style={styles.propValInput}
              placeholder="value"
              value={row.value}
              onChange={(e) => {
                const next = [...rows];
                next[i] = { ...next[i], value: e.target.value };
                setRows(next);
              }}
            />
            <button
              type="button"
              style={styles.propRemoveBtn}
              title="Remove row"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div style={styles.propertiesActions}>
        <button
          type="button"
          style={styles.propAddBtn}
          onClick={() => setRows([...rows, { key: "", value: "" }])}
        >
          + Property
        </button>
        <button type="button" style={styles.propApplyBtn} onClick={apply}>
          Apply properties
        </button>
      </div>
    </div>
  );
}

export function InspectorPanel() {
  const selectedNode = useGraphStore((s) => {
    if (!s.selectedNodeId) return null;
    return s.nodes.find((n) => n.id === s.selectedNodeId) ?? null;
  });
  const selectedEdge = useGraphStore((s) => {
    if (!s.selectedEdgeId) return null;
    return s.edges.find((e) => e.id === s.selectedEdgeId) ?? null;
  });
  const updateNodeLabel = useGraphStore((s) => s.updateNodeLabel);
  const updateNodeType = useGraphStore((s) => s.updateNodeType);
  const updateNodeProperties = useGraphStore((s) => s.updateNodeProperties);
  const updateEdgeLabel = useGraphStore((s) => s.updateEdgeLabel);
  const deleteSelected = useGraphStore((s) => s.deleteSelected);

  const nodeStoreLabel = selectedNode
    ? String((selectedNode.data as { label: string }).label ?? "")
    : "";
  const nodeLabelField = useDebouncedInspectorLabel(
    selectedNode?.id,
    nodeStoreLabel,
    updateNodeLabel,
  );

  const edgeStoreLabel = selectedEdge
    ? String(
        (selectedEdge.data as { label: string })?.label ??
          selectedEdge.label ??
          "",
      )
    : "";
  const edgeLabelField = useDebouncedInspectorLabel(
    selectedEdge?.id,
    edgeStoreLabel,
    updateEdgeLabel,
  );

  const hasSelection = !!selectedNode || !!selectedEdge;

  return (
    <div style={styles.panel}>
      <div style={styles.header}>
        <span style={styles.headerLabel}>Inspector</span>
        {hasSelection && (
          <span style={styles.selectedType}>
            {selectedNode ? "Node" : "Edge"}
          </span>
        )}
      </div>

      {!hasSelection && (
        <div style={styles.empty}>
          <span style={styles.emptyIcon}>◎</span>
          <span style={styles.emptyText}>Select a node or edge</span>
        </div>
      )}

      {selectedNode && (
        <div style={styles.fields}>
          <Field label="ID">
            <span style={styles.idText}>{selectedNode.id}</span>
          </Field>

          <Field label="Label">
            <input
              style={styles.input}
              value={nodeLabelField.draft}
              onChange={nodeLabelField.onChange}
              onBlur={nodeLabelField.onBlur}
              autoFocus
            />
          </Field>

          <Field label="Type">
            <select
              style={styles.select}
              value={normalizeGraphNodeType(selectedNode.type)}
              onChange={(e) => updateNodeType(selectedNode.id, e.target.value)}
            >
              {GRAPH_NODE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Position">
            <span style={styles.idText}>
              x: {Math.round(selectedNode.position.x)}, y:{" "}
              {Math.round(selectedNode.position.y)}
            </span>
          </Field>

          <Field label="Properties">
            <NodePropertiesEditor
              nodeId={selectedNode.id}
              properties={
                (() => {
                  const raw = selectedNode.data as { properties?: unknown };
                  const p = raw.properties;
                  if (!p || typeof p !== "object" || Array.isArray(p)) {
                    return undefined;
                  }
                  return p as Record<string, unknown>;
                })()
              }
              onApply={updateNodeProperties}
            />
          </Field>

          <button style={styles.deleteBtn} onClick={deleteSelected}>
            ✕ Delete Node
          </button>
        </div>
      )}

      {selectedEdge && (
        <div style={styles.fields}>
          <Field label="ID">
            <span style={styles.idText}>{selectedEdge.id}</span>
          </Field>

          <Field label="From → To">
            <span style={styles.idText}>
              {selectedEdge.source} → {selectedEdge.target}
            </span>
          </Field>

          <Field label="Label">
            <input
              style={styles.input}
              value={edgeLabelField.draft}
              onChange={edgeLabelField.onChange}
              onBlur={edgeLabelField.onBlur}
              autoFocus
            />
          </Field>

          <button style={styles.deleteBtn} onClick={deleteSelected}>
            ✕ Delete Edge
          </button>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div style={fieldStyles.row}>
      <label style={fieldStyles.label}>{label}</label>
      <div style={fieldStyles.value}>{children}</div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    width: 280,
    flexShrink: 0,
    background: "#161b27",
    borderLeft: "1px solid #2a3144",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  header: {
    height: 40,
    padding: "0 14px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottom: "1px solid #2a3144",
    flexShrink: 0,
  },
  headerLabel: {
    fontSize: 11,
    fontFamily: "IBM Plex Mono, monospace",
    color: "#5a6480",
    textTransform: "uppercase",
    letterSpacing: "0.08em",
  },
  selectedType: {
    fontSize: 10,
    background: "#2d3a7c",
    color: "#a5b4fc",
    padding: "2px 7px",
    borderRadius: 10,
    fontFamily: "IBM Plex Mono, monospace",
  },
  empty: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  emptyIcon: {
    fontSize: 28,
    color: "#2a3144",
  },
  emptyText: {
    fontSize: 12,
    color: "#3d4a6a",
    fontFamily: "IBM Plex Mono, monospace",
  },
  fields: {
    padding: 14,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  idText: {
    fontFamily: "IBM Plex Mono, monospace",
    fontSize: 11,
    color: "#5a7a9a",
  },
  input: {
    width: "100%",
    background: "#0f1117",
    border: "1px solid #2a3144",
    borderRadius: 4,
    padding: "5px 8px",
    color: "#c9d1e8",
    fontSize: 13,
    fontFamily: "IBM Plex Sans, sans-serif",
    outline: "none",
  },
  select: {
    width: "100%",
    background: "#0f1117",
    border: "1px solid #2a3144",
    borderRadius: 4,
    padding: "5px 8px",
    color: "#c9d1e8",
    fontSize: 13,
    fontFamily: "IBM Plex Sans, sans-serif",
    outline: "none",
    cursor: "pointer",
  },
  propertiesBlock: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  propertiesHint: {
    fontSize: 10,
    lineHeight: 1.4,
    color: "#5a6a88",
    fontFamily: "IBM Plex Sans, sans-serif",
  },
  propertiesRows: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    maxHeight: 200,
    overflowY: "auto",
  },
  propRow: {
    display: "flex",
    gap: 4,
    alignItems: "center",
  },
  propKeyInput: {
    flex: "0 0 38%",
    minWidth: 0,
    background: "#0f1117",
    border: "1px solid #2a3144",
    borderRadius: 4,
    padding: "4px 6px",
    color: "#c9d1e8",
    fontSize: 11,
    fontFamily: "IBM Plex Mono, monospace",
    outline: "none",
  },
  propValInput: {
    flex: 1,
    minWidth: 0,
    background: "#0f1117",
    border: "1px solid #2a3144",
    borderRadius: 4,
    padding: "4px 6px",
    color: "#c9d1e8",
    fontSize: 11,
    fontFamily: "IBM Plex Mono, monospace",
    outline: "none",
  },
  propRemoveBtn: {
    flex: "0 0 22px",
    padding: 0,
    height: 22,
    background: "transparent",
    border: "1px solid #3d3548",
    borderRadius: 4,
    color: "#9ca3c4",
    fontSize: 14,
    lineHeight: 1,
    cursor: "pointer",
  },
  propertiesActions: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  propAddBtn: {
    padding: "5px 8px",
    background: "transparent",
    border: "1px solid #2a3144",
    borderRadius: 4,
    color: "#8b9ab8",
    fontSize: 11,
    fontFamily: "IBM Plex Sans, sans-serif",
    cursor: "pointer",
  },
  propApplyBtn: {
    padding: "6px 8px",
    background: "#2d3f5c",
    border: "none",
    borderRadius: 4,
    color: "#e8eaef",
    fontSize: 11,
    fontFamily: "IBM Plex Sans, sans-serif",
    cursor: "pointer",
    fontWeight: 500,
  },
  deleteBtn: {
    marginTop: 8,
    padding: "7px 12px",
    background: "transparent",
    border: "1px solid #5a2828",
    borderRadius: 4,
    color: "#f87171",
    fontSize: 12,
    fontFamily: "IBM Plex Sans, sans-serif",
    cursor: "pointer",
    width: "100%",
    fontWeight: 500,
  },
};

const fieldStyles: Record<string, React.CSSProperties> = {
  row: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  label: {
    fontSize: 10,
    fontFamily: "IBM Plex Mono, monospace",
    color: "#4a5a7a",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
  },
  value: {
    width: "100%",
  },
};
