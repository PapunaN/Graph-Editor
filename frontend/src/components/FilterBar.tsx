import React, { useEffect, useState } from "react";
import { useGraphStore } from "../store/graphStore";
import { GRAPH_NODE_TYPES } from "../utils/graphFilter";

const LABEL_DEBOUNCE_MS = 150;

export function FilterBar() {
  const nodeTypeVisibility = useGraphStore((s) => s.nodeTypeVisibility);
  const labelFilter = useGraphStore((s) => s.labelFilter);
  const setNodeTypeVisibility = useGraphStore((s) => s.setNodeTypeVisibility);
  const setLabelFilter = useGraphStore((s) => s.setLabelFilter);
  const resetViewFilters = useGraphStore((s) => s.resetViewFilters);

  const [labelInput, setLabelInput] = useState(labelFilter);

  useEffect(() => {
    setLabelInput(labelFilter);
  }, [labelFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setLabelFilter(labelInput);
    }, LABEL_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [labelInput, setLabelFilter]);

  const hasActiveFilter =
    GRAPH_NODE_TYPES.some((t) => !nodeTypeVisibility[t]) || labelFilter.trim() !== "";

  return (
    <div style={styles.bar}>
      <span style={styles.label}>Types</span>
      {GRAPH_NODE_TYPES.map((t) => (
        <label key={t} style={styles.chkRow}>
          <input
            type="checkbox"
            checked={nodeTypeVisibility[t]}
            onChange={(e) => setNodeTypeVisibility(t, e.target.checked)}
          />
          <span style={styles.chkText}>{t}</span>
        </label>
      ))}
      <span style={styles.sep} />
      <label style={styles.searchWrap}>
        <span style={styles.label}>Label</span>
        <input
          type="search"
          style={styles.search}
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          placeholder="Filter labels…"
          aria-label="Filter nodes by label"
        />
      </label>
      <button
        type="button"
        style={{
          ...styles.btn,
          opacity: hasActiveFilter ? 1 : 0.45,
        }}
        disabled={!hasActiveFilter}
        onClick={() => {
          resetViewFilters();
          setLabelInput("");
        }}
        title="Reset filters"
      >
        Reset
      </button>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  bar: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flexShrink: 0,
    height: 40,
    padding: "0 16px",
    background: "#141924",
    borderBottom: "1px solid #2a3144",
    fontFamily: "IBM Plex Sans, sans-serif",
    fontSize: 12,
    color: "#8b95b3",
  },
  label: {
    fontFamily: "IBM Plex Mono, monospace",
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "#5a6480",
    marginRight: 2,
  },
  chkRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    cursor: "pointer",
    userSelect: "none",
  },
  chkText: {
    color: "#c9d1e8",
    textTransform: "capitalize",
  },
  sep: {
    width: 1,
    height: 18,
    background: "#2a3144",
    margin: "0 4px",
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flex: 1,
    maxWidth: 280,
  },
  search: {
    flex: 1,
    minWidth: 120,
    background: "#0f1117",
    border: "1px solid #2a3144",
    borderRadius: 4,
    padding: "4px 8px",
    color: "#c9d1e8",
    fontSize: 12,
    outline: "none",
  },
  btn: {
    marginLeft: "auto",
    padding: "4px 10px",
    borderRadius: 4,
    border: "1px solid #2a3144",
    background: "#1e2538",
    color: "#c9d1e8",
    fontSize: 11,
    fontFamily: "IBM Plex Sans, sans-serif",
    cursor: "pointer",
  },
};
