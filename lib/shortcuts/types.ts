export interface ShortcutDefinition {
  id: string;
  title: string;
  description: string;
  category: "Navigation" | "Actions" | "Tools";
  defaultKeys: string;
  customizable: boolean;
}

export const DEFAULT_SHORTCUTS: ShortcutDefinition[] = [
  // Overlays & Actions
  {
    id: "action_palette",
    title: "Command Palette",
    description: "Open unified search across all tools, pages, and actions.",
    category: "Actions",
    defaultKeys: "Mod+K",
    customizable: false,
  },
  {
    id: "action_shortcuts_help",
    title: "Keyboard Shortcuts Reference",
    description: "Display searchable overlay of all active keyboard shortcuts.",
    category: "Actions",
    defaultKeys: "Mod+/",
    customizable: true,
  },
  {
    id: "action_customize_dashboard",
    title: "Customize Dashboard",
    description: "Toggle edit mode to reorder and resize dashboard widgets.",
    category: "Actions",
    defaultKeys: "Mod+Shift+E",
    customizable: true,
  },

  // Navigation
  {
    id: "nav_dashboard",
    title: "Go to Overview / Dashboard",
    description: "Navigate directly to the main productivity dashboard.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+D",
    customizable: true,
  },
  {
    id: "nav_workspace",
    title: "Go to My Workspace",
    description: "Navigate to your personal workspace hub with pinned tools.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+W",
    customizable: true,
  },
  {
    id: "nav_saved",
    title: "Go to Saved Items",
    description: "Navigate to universal bookmarks and saved collections.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+B",
    customizable: true,
  },
  {
    id: "nav_activity",
    title: "Go to Activity Timeline",
    description: "Open chronological timeline of conversions and events.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+A",
    customizable: true,
  },
  {
    id: "nav_notifications",
    title: "Go to Notifications",
    description: "Open Notification Center and view unread updates.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+N",
    customizable: true,
  },
  {
    id: "nav_settings",
    title: "Go to Settings",
    description: "Open account settings, profile, and preferences.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+S",
    customizable: true,
  },
  {
    id: "nav_community",
    title: "Go to Community",
    description: "Explore creator workflows, resources, and community feed.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+C",
    customizable: true,
  },
  {
    id: "nav_onboarding",
    title: "Go to Onboarding Checklist",
    description: "Open smart onboarding checklist and progress walkthrough.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+O",
    customizable: true,
  },
  {
    id: "nav_usage",
    title: "Go to Storage & Usage Center",
    description: "Open storage quota accounting and operation allowances.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+U",
    customizable: true,
  },
  {
    id: "nav_security",
    title: "Go to Account Security Center",
    description: "Open authentication methods, active sessions, and privacy controls.",
    category: "Navigation",
    defaultKeys: "Mod+Shift+X",
    customizable: true,
  },

  // Direct Tool Launches
  {
    id: "tool_image_converter",
    title: "Launch Image Converter",
    description: "Quick-launch browser-local Image Converter utility.",
    category: "Tools",
    defaultKeys: "Alt+1",
    customizable: true,
  },
  {
    id: "tool_pdf_merger",
    title: "Launch PDF Merger",
    description: "Quick-launch PDF Merger utility to combine documents.",
    category: "Tools",
    defaultKeys: "Alt+2",
    customizable: true,
  },
  {
    id: "tool_image_compressor",
    title: "Launch Image Compressor",
    description: "Quick-launch Image Compressor with live quality preview.",
    category: "Tools",
    defaultKeys: "Alt+3",
    customizable: true,
  },
  {
    id: "tool_bulk_processor",
    title: "Launch Bulk Processor",
    description: "Quick-launch multi-file batch processing engine.",
    category: "Tools",
    defaultKeys: "Alt+4",
    customizable: true,
  },
];

export const RESERVED_BROWSER_SHORTCUTS = new Set([
  "Mod+T", // New Tab
  "Mod+W", // Close Tab
  "Mod+N", // New Window
  "Mod+Q", // Quit Browser
  "Mod+R", // Reload
  "Mod+Shift+R", // Hard Reload
  "Mod+P", // Print
  "Mod+O", // Open File
  "Mod+H", // Hide Window
  "Mod+M", // Minimize
  "Mod+Shift+T", // Reopen closed tab
  "F5", // Refresh
  "F11", // Fullscreen
  "F12", // DevTools
  "Ctrl+Alt+Delete",
]);

/**
 * Normalizes a keyboard combo string for consistent comparison and storage.
 * e.g. "ctrl+shift+w" -> "Mod+Shift+W"
 */
export function normalizeShortcut(combo: string): string {
  const parts = combo
    .split("+")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  const modifiers: string[] = [];
  let key = "";

  for (const part of parts) {
    if (part === "mod" || part === "cmd" || part === "command" || part === "ctrl" || part === "control") {
      if (!modifiers.includes("Mod")) modifiers.push("Mod");
    } else if (part === "alt" || part === "option") {
      if (!modifiers.includes("Alt")) modifiers.push("Alt");
    } else if (part === "shift") {
      if (!modifiers.includes("Shift")) modifiers.push("Shift");
    } else {
      key = part.toUpperCase();
    }
  }

  return [...modifiers, key].join("+");
}

/**
 * Detects duplicate key assignments across user shortcuts and defaults.
 * Returns null if no conflict, or the conflicting shortcut title.
 */
export function findShortcutConflict(
  targetId: string,
  targetCombo: string,
  userShortcuts: Record<string, string>
): { conflictingId: string; conflictingTitle: string } | null {
  const normalizedTarget = normalizeShortcut(targetCombo);

  for (const def of DEFAULT_SHORTCUTS) {
    if (def.id === targetId) continue;
    const activeCombo = userShortcuts[def.id]
      ? normalizeShortcut(userShortcuts[def.id])
      : normalizeShortcut(def.defaultKeys);

    if (activeCombo === normalizedTarget) {
      return { conflictingId: def.id, conflictingTitle: def.title };
    }
  }

  return null;
}

/** Formats modifier keys for user display based on platform */
export function formatShortcutDisplay(combo: string, isMac: boolean): string {
  return combo
    .replace(/\bMod\b/g, isMac ? "⌘" : "Ctrl")
    .replace(/\bAlt\b/g, isMac ? "⌥" : "Alt")
    .replace(/\bShift\b/g, isMac ? "⇧" : "Shift")
    .replace(/\+/g, " + ");
}
