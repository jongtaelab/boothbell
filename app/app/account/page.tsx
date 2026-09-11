import { boothContext, requireAccount } from "@/lib/auth";
import { withBooth } from "@/lib/db/tx";
import { booth, team } from "@/lib/db/repo";
import { WithdrawalForm } from "./withdrawal-form";
import { PageHeader, PageShell } from "@/components/app";
import { Card } from "@/components/ui";

export default async function AccountPage() {
  const s = await requireAccount();
  const data = await withBooth(boothContext(s), async (tx) => {
    const [b, current, ownerCount] = await Promise.all([booth.current(tx), team.getCurrentAccount(tx), team.countOwners(tx)]);
    return { boothName: b?.name ?? "", accountEmail: current?.email ?? "", isLastOwner: s.role === "owner" && ownerCount < 2 };
  });
  return <PageShell><PageHeader title="내 계정" description="계정과 탈퇴 범위를 확인합니다." /><Card className="p-5"><p className="font-semibold text-ink-900">{data.boothName}</p><p className="mt-1 text-sm text-ink-600">{data.accountEmail} · {s.role === "owner" ? "주인 계정" : "운영 계정"}</p></Card><section className="mt-8"><h2 className="text-xl font-bold text-danger">위험 영역</h2><p className="mt-2 text-sm leading-relaxed text-ink-500">기본 삭제 유예는 7일입니다. 부스 전체 삭제는 처리 중 주문·환불·연결 구독이 없어야 합니다.</p><WithdrawalForm {...data} /></section></PageShell>;
}
