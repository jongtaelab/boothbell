/** B1. 결제 확인과 환불 중심 주문 화면. */
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/app";
import { Banner } from "@/components/ui";
import { accountAccess, boothContext, requireAccount } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { booth, businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { formatPhone, formatTime, todaySeoul } from "@/lib/format";
import type { OrderSteps } from "@/lib/order-status";
import { authorize } from "@/lib/policy";
import { OrderBoard } from "./order-board";
import { StartBusinessDay } from "./start-business-day";
import { SetupChecklist } from "./setup-checklist";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "주문" };

export default async function Page() {
  const session = await requireAccount();
  const data = await withBooth(boothContext(session), async (tx) => {
    const info = await booth.settings(tx);
    const day = await businessDay.getOpenBusinessDay(tx);
    const readiness = info?.status === "setup" ? await booth.setupReadiness(tx) : null;
    if (!day) return { info, day, rows: [], items: [], readiness };
    return { info, day, rows: await orders.listForDay(tx, day.serviceDate), items: await orders.listItemsForDay(tx, day.serviceDate), readiness };
  });
  if (!data.info) return null;
  if (data.info.status === "setup" && data.readiness) return <SetupChecklist boothName={data.info.name} readiness={data.readiness} owner={session.role === "owner"} />;
  if (data.info.status !== "active" && !data.day) return <PageShell><PageHeader eyebrow="B1" title="주문" description="현재 이 부스에서는 영업을 시작할 수 없습니다." /><Banner tone="warn">부스 상태가 바뀔 때까지 기록 조회만 할 수 있습니다.</Banner></PageShell>;
  if (!data.day && authorize(accountAccess(session), "business-day.open").allowed) return <StartBusinessDay boothName={data.info.name} today={todaySeoul()} />;
  if (!data.day) return <PageShell><PageHeader eyebrow="B1" title="주문" description="현재 영업 중인 날짜가 없습니다." /><Banner tone="warn">유효한 이용권과 활성 부스 상태가 있어야 영업을 시작할 수 있습니다.</Banner></PageShell>;
  const operationOrders = data.rows.map((row) => ({
    id: row.id,
    queueNumber: row.queueNumber,
    totalAmount: row.totalAmount,
    status: row.status,
    paymentMethod: row.paymentMethod,
    refundAmount: row.refundAmount,
    refundDone: row.refundDone,
    cancelReason: row.cancelReason,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    cashReceived: row.cashReceived,
    phone: row.phoneEnc ? formatPhone(decrypt(row.phoneEnc)) : null,
    items: data.items.filter((item) => item.orderId === row.id).map((item) => ({ name: item.name, quantity: item.quantity })),
  }));
  const readOnly = !authorize(accountAccess(session), "order.transition").allowed;
  return (
    <PageShell wide>
      <PageHeader eyebrow="B1" title="주문" description={`영업 중 · ${formatTime(data.day.openedAt)} 시작`} action={<Link href="/app/close" className="inline-flex h-12 items-center rounded-md border border-ink-200 bg-white px-4 font-semibold text-ink-700">마감</Link>} />
      {readOnly && <Banner tone="warn" className="mb-4">현재 부스는 읽기 전용입니다.</Banner>}
      <OrderBoard orders={operationOrders} orderSteps={data.info.orderSteps as OrderSteps} listMode={data.info.listMode} pageSize={data.info.pageSize} readOnly={readOnly} />
    </PageShell>
  );
}
