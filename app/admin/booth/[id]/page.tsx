import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { BoothManager } from "./booth-manager";
import { AdminPageShell } from "../../_components/admin-page-shell";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "부스 상세" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdmin())) redirect("/admin/login");
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  return (
    <AdminPageShell
      eyebrow="부스 관제"
      title="부스 상세"
      description="지원 사유를 기록한 뒤 이 부스의 주문·결제·기기·메시지·변경 기록을 한곳에서 확인합니다."
    >
      <BoothManager boothId={id} />
    </AdminPageShell>
  );
}
