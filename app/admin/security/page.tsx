import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { listAdminSessions } from "@/lib/admin/commands";
import { SecurityManager } from "./security-manager";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "관리자 보안" };

export default async function Page() {
  const identity = await requireAdmin();
  if (!identity) redirect("/admin/login");
  const sessions = await listAdminSessions();
  return <main className="mx-auto max-w-3xl space-y-6 px-4 py-8"><h1 className="text-2xl font-bold">관리자 보안 설정</h1>
    <SecurityManager currentId={identity.sessionId} sessions={sessions.map(session => ({ ...session, createdAt: session.createdAt.toISOString(), expiresAt: session.expiresAt.toISOString() }))} />
  </main>;
}
