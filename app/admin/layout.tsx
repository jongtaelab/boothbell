import { AdminNav } from "./admin-nav";
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-ink-25">
      <AdminNav />
      {children}
    </div>
  );
}
