import React, { useEffect } from "react";
import { useGraphStore } from "../store/graphStore";

export function Toast() {
  const toast = useGraphStore((s) => s.toast);
  const clearToast = useGraphStore((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(clearToast, 2500);
    return () => clearTimeout(t);
  }, [toast, clearToast]);

  if (!toast) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: 24,
        left: "50%",
        transform: "translateX(-50%)",
        background: toast.type === "success" ? "#065f46" : "#7f1d1d",
        border: `1px solid ${toast.type === "success" ? "#059669" : "#dc2626"}`,
        color: "#f0fdf4",
        padding: "10px 20px",
        borderRadius: 6,
        fontSize: 13,
        fontFamily: "IBM Plex Sans, sans-serif",
        fontWeight: 500,
        zIndex: 9999,
        boxShadow: "0 4px 20px rgba(0,0,0,0.5)",
        pointerEvents: "none",
      }}
    >
      {toast.type === "success" ? "✓ " : "✕ "}
      {toast.message}
    </div>
  );
}
