import { eq, and, sql } from "drizzle-orm";
import { account, booth } from "@/lib/db/schema";
import { boothContext, requireAccount } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { WithdrawalForm } from "./withdrawal-form";

export default async function AccountPage() {
  const s = await requireAccount();
  const data = await withBooth(boothContext(s), async (tx) => {
    const [b] = await tx.select({ name: booth.name }).from(booth).where(eq(booth.id, s.boothId));
    const [owners] = await tx.select({ count: sql<number>`count(*)::int` }).from(account).where(and(eq(account.boothId, s.boothId), eq(account.role, "owner")));
    return { boothName: b?.name ?? "", isLastOwner: s.role === "owner" && (owners?.count ?? 0) < 2 };
  });
  return <main className="mx-auto max-w-[560px] p-6"><h1 className="text-2xl font-bold">계정 탈퇴</h1><p className="mt-3 text-sm text-ink-500">기본 삭제 유예는 7일입니다. 부스 전체 삭제는 처리 중 주문·환불·연결 구독이 없어야 합니다.</p><WithdrawalForm {...data} /></main>;
}
