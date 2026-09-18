/** B9. 영업일 마감과 시재 확인. */
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/app";
import { Card } from "@/components/ui";
import { accountAccess, boothContext, requireAccount } from "@/lib/auth";
import { businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { formatDate, formatWon } from "@/lib/format";
import { authorize, isSharedReviewBooth } from "@/lib/policy";
import { Banner } from "@/components/ui";
import { CloseForm } from "./close-form";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "영업 마감" };

export default async function Page() {
  const session = await requireAccount();
  const data = await withBooth(boothContext(session), async (tx) => {
    const day = await businessDay.getOpenBusinessDay(tx);
    if (!day) return { day: null, latest: await businessDay.getLatestBusinessDay(tx), rows: [], cash: null };
    return { day, latest: day, rows: await orders.listForDay(tx, day.serviceDate), cash: await orders.sumCashForClose(tx, day.serviceDate) };
  });
  if (!data.day) {
    const exportHref = data.latest ? `/app/report/export?from=${data.latest.serviceDate}&to=${data.latest.serviceDate}` : null;
    return <PageShell><PageHeader title="영업 마감" description="현재 열린 영업일이 없습니다." /><Card className="p-6 text-center"><p className="text-lg font-bold text-ink-900">{data.latest?.closedAt ? `${formatDate(data.latest.closedAt)} 영업을 마쳤어요` : "아직 시작한 영업이 없어요"}</p>{data.latest?.expectedCash != null && <p className="tnum mt-2 text-ink-600">마감 예상 시재 {formatWon(data.latest.expectedCash)}</p>}<div className="mt-5 flex flex-wrap justify-center gap-2"><Link href="/app" className="inline-flex h-12 items-center rounded-md bg-brand-700 px-5 font-semibold text-white">주문 화면으로</Link>{session.role === "owner" && data.latest && <Link href={`/app/report?from=${data.latest.serviceDate}&to=${data.latest.serviceDate}`} className="inline-flex h-12 items-center rounded-md border border-ink-200 bg-white px-5 font-semibold text-ink-700">리포트 보기</Link>}{session.role === "owner" && exportHref && <a href={exportHref} className="inline-flex h-12 items-center rounded-md border border-ink-200 bg-white px-5 font-semibold text-ink-700">정산표 CSV</a>}</div></Card></PageShell>;
  }
  const pendingCount = data.rows.filter((order) => order.status === "PENDING").length;
  const preparingCount = data.rows.filter((order) => order.status === "PREPARING").length;
  const completed = data.rows.filter((order) => order.status === "COMPLETED");
  const cancelled = data.rows.filter((order) => order.status === "CANCELLED");
  const summary = {
    completedCount: completed.length,
    transferTotal: completed.filter((order) => order.paymentMethod === "transfer").reduce((sum, order) => sum + order.totalAmount, 0),
    cashTotal: completed.filter((order) => order.paymentMethod === "cash").reduce((sum, order) => sum + order.totalAmount, 0),
    cancelledCount: cancelled.length,
    pendingRefund: cancelled.filter((order) => order.refundAmount && !order.refundDone).reduce((sum, order) => sum + (order.refundAmount ?? 0), 0),
  };
  return (
    <PageShell>
      <PageHeader title="영업 마감" description={`${data.day.serviceDate} 주문과 현금을 확인하고 하루를 닫아요.`} />
      {isSharedReviewBooth(session.boothId) && <Banner tone="info" className="mb-4">심사용 공유 부스라 실제 마감은 막아 두었어요. 오늘 정리와 예상 시재 계산은 그대로 확인할 수 있어요.</Banner>}
      <CloseForm openingCash={data.day.openingCash} cashSales={data.cash?.cashSales ?? 0} cashRefunds={data.cash?.cashRefunds ?? 0} pendingCount={pendingCount} preparingCount={preparingCount} summary={summary} readOnly={!authorize(accountAccess(session), "business-day.close").allowed} />
    </PageShell>
  );
}
