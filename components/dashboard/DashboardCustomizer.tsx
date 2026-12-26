"use client";

import React from "react";
import { Sliders, RotateCcw, X, Check, Eye, EyeOff } from "lucide-react";
import type { DashboardWidgetConfig, DashboardWidgetId } from "@/lib/dashboard/types";
import { WIDGET_REGISTRY } from "@/lib/dashboard/types";

interface DashboardCustomizerProps {
  editMode: boolean;
  saving: boolean;
  hasUnsavedChanges: boolean;
  layout: DashboardWidgetConfig[];
  onSave: () => void;
  onCancel: () => void;
  onRestoreDefaults: () => void;
  onRestoreWidget: (id: DashboardWidgetId) => void;
}

export default function DashboardCustomizer({
  editMode,
  saving,
  hasUnsavedChanges,
  layout,
  onSave,
  onCancel,
  onRestoreDefaults,
  onRestoreWidget,
}: DashboardCustomizerProps) {
  if (!editMode) return null;

  const hiddenWidgets = layout.filter((w) => !w.visible);

  return (
    <div
      style={{
        marginTop: 20,
        marginBottom: 10,
        background: "var(--surface)",
        border: "1.5px solid var(--blue)",
        borderRadius: 20,
        padding: "16px 22px",
        boxShadow: "0 12px 30px -10px rgba(36, 91, 255, 0.15)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              background: "rgba(36, 91, 255, 0.12)",
              color: "var(--blue)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Sliders size={16} />
          </span>
          <div>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--ink)" }}>
              Customize Dashboard Layout
            </div>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
              Reorder widgets with arrows, toggle between 1-column and 2-column widths, or hide items.
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={onRestoreDefaults}
            className="btn btn-ghost"
            style={{ padding: "7px 12px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <RotateCcw size={13} /> Defaults
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-ghost"
            style={{ padding: "7px 14px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <X size={14} /> Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="btn btn-blue"
            style={{ padding: "7px 18px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <Check size={14} /> {saving ? "Saving…" : "Save Layout"}
          </button>
        </div>
      </div>

      {/* Hidden Widgets Tray */}
      {hiddenWidgets.length > 0 && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 650, color: "var(--muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <EyeOff size={13} /> Hidden Widgets:
          </span>
          {hiddenWidgets.map((hw) => {
            const meta = WIDGET_REGISTRY[hw.id];
            return (
              <button
                key={hw.id}
                type="button"
                onClick={() => onRestoreWidget(hw.id)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: 650,
                  background: "var(--bg-soft)",
                  border: "1px solid var(--line)",
                  color: "var(--ink)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  cursor: "pointer",
                }}
              >
                <Eye size={12} style={{ color: "var(--blue)" }} /> Show {meta?.title ?? hw.id}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
