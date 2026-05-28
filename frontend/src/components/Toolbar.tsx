import React, { useRef } from "react";
import { useGraphStore } from "../store/graphStore";
import { useReactFlow } from "@xyflow/react";
import { shallow } from "zustand/shallow";

export function Toolbar() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    addNode,
    runLayout,
    isDirty,
    isSaving,
    lastSaveError,
    undo,
    redo,
    canUndo,
    canRedo,
    prepareImport,
    exportGraphDownload,
  } = useGraphStore(
    (s) => ({
      addNode: s.addNode,
      runLayout: s.runLayout,
      isDirty: s.isDirty,
      isSaving: s.isSaving,
      lastSaveError: s.lastSaveError,
      undo: s.undo,
      redo: s.redo,
      canUndo: s.canUndo,
      canRedo: s.canRedo,
      prepareImport: s.prepareImport,
      exportGraphDownload: s.exportGraphDownload,
    }),
    shallow,
  );
  const { getViewport, fitView } = useReactFlow();

  function handleAddNode() {
    const vp = getViewport();
    const x =
      (-vp.x + window.innerWidth / 2) / vp.zoom + (Math.random() * 80 - 40);
    const y =
      (-vp.y + window.innerHeight / 2) / vp.zoom + (Math.random() * 80 - 40);
    addNode({ x, y });
  }

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void prepareImport(file);
  }

  function handleAutoLayout() {
    runLayout();
    // Two frames: first layout commit from Zustand, then measure/fit viewport.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        fitView({ padding: 0.15, duration: 400 });
      });
    });
  }

  return (
    <div style={styles.toolbar}>
      <div style={styles.brand}>
        <span style={styles.brandIcon}>◈</span>
        <span style={styles.brandText}>GraphEdit</span>
      </div>

      <div style={styles.actions}>
        <button
          style={styles.btn}
          onClick={handleAddNode}
          title="Add a new node"
        >
          + Add Node
        </button>
        <button
          style={{ ...styles.btn, ...styles.btnSecondary }}
          onClick={handleAutoLayout}
          title="Run auto-layout"
        >
          ⊞ Auto Layout
        </button>
        <button
          style={{ ...styles.btn, opacity: canUndo ? 1 : 0.5 }}
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl/Cmd+Z)"
        >
          ↶ Undo
        </button>
        <button
          style={{ ...styles.btn, opacity: canRedo ? 1 : 0.5 }}
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl/Cmd+Y, Ctrl/Cmd+Shift+Z)"
        >
          ↷ Redo
        </button>
        <button
          style={{ ...styles.btn, ...styles.btnSecondary }}
          type="button"
          onClick={handleImportClick}
          title="Import graph from JSON (replaces server data)"
        >
          ↑ Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={handleFileChange}
        />
        <button
          style={{ ...styles.btn, ...styles.btnSecondary }}
          type="button"
          onClick={() => void exportGraphDownload()}
          title="Export current server graph as graph.json"
        >
          ↓ Export
        </button>
      </div>

      <div style={styles.status}>
        {isSaving ? (
          <span style={styles.saving}>◌ Saving…</span>
        ) : lastSaveError ? (
          <span style={styles.saveError} title={lastSaveError}>
            ⚠ Sync failed — retrying…
          </span>
        ) : isDirty ? (
          <span style={styles.unsaved}>● Pending sync</span>
        ) : (
          <span style={styles.saved}>✓ Synced</span>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  toolbar: {
    height: 48,
    background: "#161b27",
    borderBottom: "1px solid #2a3144",
    display: "flex",
    alignItems: "center",
    padding: "0 16px",
    gap: 12,
    flexShrink: 0,
    zIndex: 10,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginRight: 8,
  },
  brandIcon: {
    fontSize: 18,
    color: "#7c83f5",
  },
  brandText: {
    fontFamily: "IBM Plex Mono, monospace",
    fontWeight: 500,
    fontSize: 14,
    color: "#c9d1e8",
    letterSpacing: "0.02em",
  },
  actions: {
    display: "flex",
    gap: 8,
    flex: 1,
  },
  btn: {
    padding: "5px 12px",
    borderRadius: 4,
    border: "1px solid #2a3144",
    background: "#1e2538",
    color: "#c9d1e8",
    fontSize: 12,
    fontFamily: "IBM Plex Sans, sans-serif",
    cursor: "pointer",
    transition: "background 0.15s",
    fontWeight: 500,
  },
  btnSecondary: {
    background: "#1a2035",
    borderColor: "#2a3655",
  },
  status: {
    marginLeft: "auto",
    fontSize: 11,
    fontFamily: "IBM Plex Mono, monospace",
  },
  unsaved: {
    color: "#f59e0b",
  },
  saving: {
    color: "#93c5fd",
  },
  saveError: {
    color: "#f87171",
  },
  saved: {
    color: "#34d399",
  },
};
