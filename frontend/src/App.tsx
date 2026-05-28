import React, { useEffect } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { Toolbar } from "./components/Toolbar";
import { FilterBar } from "./components/FilterBar";
import { GraphCanvas } from "./components/GraphCanvas";
import { InspectorPanel } from "./components/InspectorPanel";
import { Toast } from "./components/Toast";
import { ImportWizard } from "./components/ImportWizard";
import { useGraphStore } from "./store/graphStore";

export default function App() {
  const loadGraph = useGraphStore((s) => s.loadGraph);
  const isLoading = useGraphStore((s) => s.isLoading);
  const isDirty = useGraphStore((s) => s.isDirty);
  const isSaving = useGraphStore((s) => s.isSaving);
  const flushSaveNow = useGraphStore((s) => s.flushSaveNow);
  const undo = useGraphStore((s) => s.undo);
  const redo = useGraphStore((s) => s.redo);
  const pendingImport = useGraphStore((s) => s.pendingImport);
  const confirmImport = useGraphStore((s) => s.confirmImport);
  const cancelImport = useGraphStore((s) => s.cancelImport);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        void flushSaveNow();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [flushSaveNow]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty || isSaving) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, isSaving]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isMeta = event.ctrlKey || event.metaKey;
      if (!isMeta) return;
      const key = event.key.toLowerCase();
      const isRedo = key === "y" || (key === "z" && event.shiftKey);
      const isUndo = key === "z" && !event.shiftKey;
      if (!isUndo && !isRedo) return;
      event.preventDefault();
      if (isRedo) {
        redo();
        return;
      }
      undo();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  return (
    <ReactFlowProvider>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          width: "100vw",
          overflow: "hidden",
        }}
      >
        <Toolbar />
        <FilterBar />
        <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
          {isLoading && (
            <div
              style={{
                position: "absolute",
                top: 88,
                left: 0,
                right: 0,
                bottom: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(15,17,23,0.8)",
                zIndex: 100,
                fontFamily: "IBM Plex Mono, monospace",
                color: "#5a6480",
                fontSize: 13,
              }}
            >
              Loading graph…
            </div>
          )}
          <GraphCanvas />
          <InspectorPanel />
        </div>
        <Toast />
        {pendingImport && (
          <ImportWizard
            key={pendingImport.labels.join("\0")}
            labels={pendingImport.labels}
            labelCounts={pendingImport.labelCounts}
            initialMapping={pendingImport.initialMapping}
            onConfirm={(m) => void confirmImport(m)}
            onCancel={cancelImport}
          />
        )}
      </div>
    </ReactFlowProvider>
  );
}
