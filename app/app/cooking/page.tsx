/** B2. 조리 대기와 조리 중 주문 처리. */
import { PageHeader, PageShell } from "@/components/app";
import { Banner } from "@/components/ui";
import { accountAccess, boothContext, requireAccount } from "@/lib/auth";
import { booth, businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { formatTime } from "@/lib/format";
import { showsCookingTab } from "@/lib/order-status";
import { authorize } from "@/lib/policy";
import { CookingBoard } from "./cooking-board";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "조리" };

export default async function Page() {
  const session = await requireAccount();
  const data = await withBooth(boothContext(session), async (tx) => {
    const info = await booth.settings(tx);
    const day = await businessDay.getOpenBusinessDay(tx);
    if (!day) return { info, day, rows: [], items: [] };
    return { info, day, rows: await orders.listForDay(tx, day.serviceDate), items: await orders.listItemsForDay(tx, day.serviceDate) };
  });
  if (!data.info || !data.day) return <PageShell><PageHeader title="조리" description="영업을 시작하면 조리할 주문이 여기에 표시됩니다." /><Banner tone="info">지금은 열린 영업일이 없습니다. 주문 탭에서 영업을 시작한 뒤 다시 확인해 주세요.</Banner></PageShell>;
  const activeCount = data.rows.filter((order) => order.status === "PAID" || order.status === "PREPARING").length;
  if (!showsCookingTab(data.info.orderSteps as 1 | 2 | 3, activeCount)) return <PageShell><PageHeader title="조리" description="현재 주문 처리 방식에서는 별도 조리 단계가 없습니다." /><Banner tone="info">기본 설정의 주문 처리 단계를 3단계로 바꾸면 조리 화면을 사용할 수 있습니다.</Banner></PageShell>;
  const summary = new Map<string, { name: string; waiting: number; preparing: number }>();
  for (const item of data.items) {
    if (item.status !== "PAID" && item.status !== "PREPARING") continue;
    const current = summary.get(item.name) ?? { name: item.name, waiting: 0, preparing: 0 };
    if (item.status === "PAID") current.waiting += item.quantity;
    else current.preparing += item.quantity;
    summary.set(item.name, current);
  }
  const cookingOrders = data.rows.map((row) => ({ id: row.id, queueNumber: row.queueNumber, totalAmount: row.totalAmount, status: row.status, paymentMethod: row.paymentMethod, createdAt: row.createdAt, items: data.items.filter((item) => item.orderId === row.id).map((item) => ({ name: item.name, quantity: item.quantity })) }));
  const readOnly = !authorize(accountAccess(session), "order.transition").allowed;
  return (
    <PageShell wide>
      <PageHeader title="조리" description={`영업 중 · ${formatTime(data.day.openedAt)} 시작`} />
      {readOnly && <Banner tone="warn" className="mb-4">현재 부스는 읽기 전용입니다.</Banner>}
      <CookingBoard orders={cookingOrders} summary={[...summary.values()]} orderSteps={data.info.orderSteps} listMode={data.info.listMode} pageSize={data.info.pageSize} readOnly={readOnly} />
    </PageShell>
  );
}
