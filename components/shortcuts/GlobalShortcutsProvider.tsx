"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_SHORTCUTS, normalizeShortcut } from "@/lib/shortcuts/types";
import ShortcutHelpModal from "@/components/shortcuts/ShortcutHelpModal";

export default function GlobalShortcutsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [shortcuts, setShortcuts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const def of DEFAULT_SHORTCUTS) {
      initial[def.id] = def.defaultKeys;
    }
    return initial;
  });

  // Load custom shortcuts from API
  const refreshShortcuts = useCallback(() => {
    fetch("/api/shortcuts", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.shortcuts) {
          setShortcuts((prev) => ({ ...prev, ...data.shortcuts }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshShortcuts();
    const onShortcutsUpdated = () => refreshShortcuts();
    window.addEventListener("fileflow:shortcuts-updated", onShortcutsUpdated);
    return () => window.removeEventListener("fileflow:shortcuts-updated", onShortcutsUpdated);
  }, [refreshShortcuts]);

  // Execute shortcut actions
  const executeShortcut = useCallback(
    (actionId: string) => {
      switch (actionId) {
        case "action_palette":
          window.dispatchEvent(new CustomEvent("fileflow:open-palette"));
          break;
        case "action_shortcuts_help":
          window.dispatchEvent(new CustomEvent("fileflow:open-shortcuts-help"));
          break;
        case "action_customize_dashboard":
          window.dispatchEvent(new CustomEvent("fileflow:customize-dashboard"));
          break;
        case "nav_dashboard":
          router.push("/app");
          break;
        case "nav_workspace":
          router.push("/app/workspace");
          break;
        case "nav_saved":
          router.push("/app/saved");
          break;
        case "nav_activity":
          router.push("/app/activity");
          break;
        case "nav_notifications":
          router.push("/app/notifications");
          break;
        case "nav_settings":
          router.push("/app/settings");
          break;
        case "nav_community":
          router.push("/app/community");
          break;
        case "nav_onboarding":
          router.push("/app/onboarding");
          break;
        case "nav_usage":
          router.push("/app/usage");
          break;
        case "nav_security":
          router.push("/app/security");
          break;
        case "tool_image_converter":
          router.push("/app/tools/image-converter");
          break;
        case "tool_pdf_merger":
          router.push("/app/tools/pdf-merger");
          break;
        case "tool_image_compressor":
          router.push("/app/tools/image-compressor");
          break;
        case "tool_bulk_processor":
          router.push("/app/tools/bulk-processor");
          break;
        default:
          break;
      }
    },
    [router]
  );

  // Global keydown listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // 1. Input safety check: do not intercept standard typing
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      // Never intercept regular keys while typing in input fields
      if (isInput) {
        // Exception: allow Cmd+K or Ctrl+K to toggle Command Palette
        if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
          e.preventDefault();
          executeShortcut("action_palette");
        }
        return;
      }

      // 2. Help overlay on bare '?' key
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        executeShortcut("action_shortcuts_help");
        return;
      }

      // 3. Build current key combo string
      const isMod = e.metaKey || e.ctrlKey;
      const isAlt = e.altKey;
      const isShift = e.shiftKey;

      // Filter out modifier-only presses
      if (["Meta", "Control", "Alt", "Shift"].includes(e.key)) return;

      const comboParts: string[] = [];
      if (isMod) comboParts.push("Mod");
      if (isAlt) comboParts.push("Alt");
      if (isShift) comboParts.push("Shift");

      // Normalize key character
      let keyChar = e.key.toUpperCase();
      if (e.key === "/") keyChar = "/";
      comboParts.push(keyChar);

      const activeCombo = normalizeShortcut(comboParts.join("+"));

      // 4. Match against configured shortcuts
      for (const [id, assignedCombo] of Object.entries(shortcuts)) {
        if (normalizeShortcut(assignedCombo) === activeCombo) {
          e.preventDefault();
          executeShortcut(id);
          return;
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcuts, executeShortcut]);

  return (
    <>
      {children}
      <ShortcutHelpModal />
    </>
  );
}
