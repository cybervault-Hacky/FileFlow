import Sidebar from "@/components/dashboard/Sidebar";
import AuthGuard from "@/components/dashboard/AuthGuard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell" style={{ display: "flex", alignItems: "flex-start", minHeight: "100dvh" }}>
      <Sidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <AuthGuard>{children}</AuthGuard>
      </div>
    </div>
  );
}
