export type OnboardingTaskId =
  | "profile_complete"
  | "avatar_added"
  | "explore_tools"
  | "first_file_operation"
  | "pin_favorite_tool"
  | "create_collection"
  | "explore_community"
  | "publish_workflow"
  | "setup_workspace"
  | "explore_sharing";

export type OnboardingCategory =
  | "profile"
  | "tools"
  | "workspace"
  | "community"
  | "sharing";

export interface OnboardingTask {
  id: OnboardingTaskId;
  title: string;
  description: string;
  helpText?: string;
  destinationUrl: string;
  actionLabel: string;
  completed: boolean;
  isOptional: boolean;
  category: OnboardingCategory;
}

export interface OnboardingState {
  tasks: OnboardingTask[];
  completedCount: number;
  totalCount: number;
  requiredCompletedCount: number;
  requiredTotalCount: number;
  percentage: number;
  isDismissed: boolean;
  celebrationShown: boolean;
  isComplete: boolean;
}

export const ONBOARDING_TASKS_TEMPLATE: Omit<OnboardingTask, "completed">[] = [
  {
    id: "profile_complete",
    title: "Complete your profile",
    description: "Set your public display name and creator biography.",
    helpText: "Customize how your name and identity appear across creator showcases and community posts.",
    destinationUrl: "/app/settings#profile",
    actionLabel: "Edit Profile",
    isOptional: false,
    category: "profile",
  },
  {
    id: "avatar_added",
    title: "Add a profile avatar",
    description: "Select an avatar icon or upload a custom photo.",
    helpText: "Choose from standard avatar identities or upload an image on Pro and Developer plans.",
    destinationUrl: "/app/settings#profile",
    actionLabel: "Choose Avatar",
    isOptional: false,
    category: "profile",
  },
  {
    id: "explore_tools",
    title: "Explore FileFlow tools",
    description: "Browse browser-native utilities for images, PDFs, videos, and archives.",
    helpText: "All tools run 100% locally on your device without transmitting files over the network.",
    destinationUrl: "/app#tools",
    actionLabel: "Browse Tools",
    isOptional: false,
    category: "tools",
  },
  {
    id: "first_file_operation",
    title: "Complete your first file operation",
    description: "Convert, compress, or edit any file using a FileFlow browser tool.",
    helpText: "Try the Image Converter, PDF Merger, or Image Compressor to see instant local processing.",
    destinationUrl: "/app/tools/image-converter",
    actionLabel: "Run Converter",
    isOptional: false,
    category: "tools",
  },
  {
    id: "pin_favorite_tool",
    title: "Pin your first favorite tool",
    description: "Pin frequently used utilities or bookmark tools for quick access.",
    helpText: "Pinned tools appear directly on your dashboard and personal workspace for one-click launches.",
    destinationUrl: "/app/workspace",
    actionLabel: "Pin Tools",
    isOptional: false,
    category: "workspace",
  },
  {
    id: "create_collection",
    title: "Create your first saved collection",
    description: "Group tools, workflows, or community resources into custom project collections.",
    helpText: "Collections help organize project resources and can be kept private or shared publicly.",
    destinationUrl: "/app/saved",
    actionLabel: "New Collection",
    isOptional: false,
    category: "workspace",
  },
  {
    id: "explore_community",
    title: "Explore the Creator Community",
    description: "Discover community workflows, presets, and follow creative contributors.",
    helpText: "Inspect productivity pipelines published by verified creators and exchange techniques.",
    destinationUrl: "/app/community",
    actionLabel: "Explore Community",
    isOptional: false,
    category: "community",
  },
  {
    id: "publish_workflow",
    title: "Publish your first workflow (optional)",
    description: "Build an automated multi-step image pipeline and share it with peers.",
    helpText: "This step is optional. Chain crop, resize, convert, and compress steps in the Workflow Builder.",
    destinationUrl: "/app/tools/workflow-builder",
    actionLabel: "Workflow Builder",
    isOptional: true,
    category: "community",
  },
  {
    id: "setup_workspace",
    title: "Set up your personal workspace",
    description: "Create project sections to organize related tools and resources.",
    helpText: "Group tools into custom categories like Daily PDF Operations or Client Batching.",
    destinationUrl: "/app/workspace",
    actionLabel: "Open Workspace",
    isOptional: false,
    category: "workspace",
  },
  {
    id: "explore_sharing",
    title: "Explore file sharing",
    description: "Create a direct peer-to-peer file share with download controls and expiration.",
    helpText: "Send files to friends via Chat with end-to-end download limits and access tracking.",
    destinationUrl: "/app/chat",
    actionLabel: "Open Chat",
    isOptional: false,
    category: "sharing",
  },
];
