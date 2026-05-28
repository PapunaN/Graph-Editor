import React, { useState } from "react";
import type { GraphNodeType } from "../utils/graphFilter";
import { GRAPH_NODE_TYPES } from "../utils/graphFilter";

const TYPE_COLORS: Record<GraphNodeType, string> = {
  component: "#4A90D9",
  entity: "#7B68EE",
  event: "#E07B54",
};

export interface ImportWizardProps {
  labels: string[];
  labelCounts: Record<string, number>;
  initialMapping: Record<string, GraphNodeType>;
  onConfirm: (mapping: Record<string, GraphNodeType>) => void;
  onCancel: () => void;
}

export function ImportWizard({
  labels,
  labelCounts,
  initialMapping,
  onConfirm,
  onCancel,
}: ImportWizardProps) {
  const [mapping, setMapping] = useState<Record<string, GraphNodeType>>(() => ({
    ...initialMapping,
  }));

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        background: "rgba(10, 12, 18, 0.92)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "IBM Plex Mono, ui-monospace, monospace",
      }}
    >
      <div
        style={{
          width: "min(640px, calc(100vw - 48px))",
          maxHeight: "min(85vh, 720px)",
          display: "flex",
          flexDirection: "column",
          background: "#161922",
          border: "1px solid #2a3142",
          borderRadius: 10,
          boxShadow: "0 24px 48px rgba(0,0,0,0.45)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "18px 20px 14px",
            borderBottom: "1px solid #2a3142",
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 600,
              color: "#e8eaef",
              letterSpacing: "0.02em",
            }}
          >
            Map Neo4j labels to types
          </h2>
          <p
            style={{
              margin: "8px 0 0",
              fontSize: 12,
              color: "#7d8699",
              lineHeight: 1.45,
            }}
          >
            Choose how each Neo4j label is imported. Defaults are guessed from the
            name; adjust rows as needed, then Import.
          </p>
        </div>

        <div style={{ overflow: "auto", flex: 1, padding: "0 12px 12px" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: 12,
              color: "#c4cad6",
            }}
          >
            <thead>
              <tr style={{ textAlign: "left", color: "#7d8699" }}>
                <th style={{ padding: "10px 8px", fontWeight: 500 }}>Label</th>
                <th style={{ padding: "10px 8px", fontWeight: 500 }}>Count</th>
                <th style={{ padding: "10px 8px", fontWeight: 500 }}>POC type</th>
                <th style={{ padding: "10px 8px", fontWeight: 500 }} />
              </tr>
            </thead>
            <tbody>
              {labels.map((label) => {
                const count = labelCounts[label] ?? 0;
                const selected = mapping[label] ?? "component";
                return (
                  <tr
                    key={label}
                    style={{ borderTop: "1px solid #252a38" }}
                  >
                    <td style={{ padding: "10px 8px", color: "#e8eaef" }}>
                      {label}
                    </td>
                    <td style={{ padding: "10px 8px", color: "#7d8699" }}>
                      ({count} node{count === 1 ? "" : "s"})
                    </td>
                    <td style={{ padding: "8px" }}>
                      <select
                        value={selected}
                        onChange={(e) => {
                          const v = e.target.value as GraphNodeType;
                          setMapping((m) => ({ ...m, [label]: v }));
                        }}
                        style={{
                          width: "100%",
                          maxWidth: 160,
                          padding: "6px 8px",
                          borderRadius: 6,
                          border: "1px solid #2a3142",
                          background: "#0f1117",
                          color: "#e8eaef",
                          fontSize: 12,
                          fontFamily: "inherit",
                          cursor: "pointer",
                        }}
                      >
                        {GRAPH_NODE_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: "8px", width: 28 }}>
                      <span
                        title={selected}
                        style={{
                          display: "inline-block",
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: TYPE_COLORS[selected],
                          boxShadow: `0 0 0 2px rgba(255,255,255,0.06)`,
                          verticalAlign: "middle",
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {labels.length === 0 && (
            <p
              style={{
                margin: "16px 8px",
                fontSize: 12,
                color: "#7d8699",
              }}
            >
              No labels found on nodes; all imported nodes will use fallback
              typing.
            </p>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 10,
            padding: "14px 20px",
            borderTop: "1px solid #2a3142",
            background: "#12151c",
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: "8px 16px",
              fontSize: 12,
              fontFamily: "inherit",
              borderRadius: 6,
              border: "1px solid #2a3142",
              background: "transparent",
              color: "#9aa3b5",
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(mapping)}
            style={{
              padding: "8px 16px",
              fontSize: 12,
              fontFamily: "inherit",
              borderRadius: 6,
              border: "none",
              background: "#3d5a8c",
              color: "#fff",
              cursor: "pointer",
              fontWeight: 500,
            }}
          >
            Import
          </button>
        </div>
      </div>
    </div>
  );
}
