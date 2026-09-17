import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { listAdminSessions } from "@/lib/admin/commands";
import { SecurityManager } from "./security-manager";
import { AdminPageShell } from "../_components/admin-page-shell";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "관리자 보안" };

export default async function Page() {
  const identity = await requireAdmin();
  if (!identity) redirect("/admin/login");
  const sessions = await listAdminSessions();
  return (
    <AdminPageShell
      eyebrow="관리자 계정"
      title="관리자 보안 설정"
      description="로그인된 기기를 확인하고 복구 코드·비밀번호를 안전하게 관리합니다."
      className="max-w-[1180px]"
    >
      <div className="mx-auto mt-6 max-w-3xl">
        <SecurityManager
          currentId={identity.sessionId}
          sessions={sessions.map((session) => ({
            ...session,
            createdAt: session.createdAt.toISOString(),
            expiresAt: session.expiresAt.toISOString(),
          }))}
        />
      </div>
    </AdminPageShell>
  );
}
