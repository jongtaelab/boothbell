/** B6. 완료 주문 기준 판매 리포트. */
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { PageHeader, PageShell } from "@/components/app";
import { Badge, Card, EmptyState, Input, Label } from "@/components/ui";
import { boothContext, requireOwner } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { businessDay, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { formatPhone, formatTime, formatWon, todaySeoul } from "@/lib/format";
import { PAYMENT_METHOD_LABEL, STATUS_LABEL } from "@/lib/order-status";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "판매 리포트" };

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; view?: string; status?: string }> }) {
  const session = await requireOwner();
  const query = await searchParams;
  // 날짜를 고르지 않았으면 가장 최근 영업일을 보여 준다 — 자정을 넘긴 영업(영업일은 시작한 날짜)이나 다음 날 확인에도 매출이 비어 보이지 않게
  const picked = Boolean(query.from || query.to);
  const fallback = picked ? todaySeoul() : (await withBooth(boothContext(session), (tx) => businessDay.getLatestBusinessDay(tx)))?.serviceDate ?? todaySeoul();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(query.from ?? "") ? query.from! : fallback;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(query.to ?? "") ? query.to! : fallback;
  const range = from <= to ? { from, to } : { from: to, to: from };
  const data = await withBooth(boothContext(session), async (tx) => ({ rows: await orders.listForDateRange(tx, range.from, range.to), items: await orders.listItemsForDateRange(tx, range.from, range.to), days: await businessDay.listForDateRange(tx, range.from, range.to) }));
  const completed = data.rows.filter((row) => row.status === "COMPLETED");
  const cancelled = data.rows.filter((row) => row.status === "CANCELLED");
  const total = completed.reduce((sum, row) => sum + row.totalAmount, 0);
  const transfer = completed.filter((row) => row.paymentMethod === "transfer").reduce((sum, row) => sum + row.totalAmount, 0);
  const cash = completed.filter((row) => row.paymentMethod === "cash").reduce((sum, row) => sum + row.totalAmount, 0);
  const refundNeeded = cancelled.filter((row) => row.refundAmount && !row.refundDone).reduce((sum, row) => sum + (row.refundAmount ?? 0), 0);
  const menuSales = new Map<string, { name: string; quantity: number; amount: number }>();
  for (const item of data.items) { if (item.status !== "COMPLETED") continue; const current = menuSales.get(item.name) ?? { name: item.name, quantity: 0, amount: 0 }; current.quantity += item.quantity; current.amount += item.subtotal; menuSales.set(item.name, current); }
  const maxMenuAmount = Math.max(1, ...[...menuSales.values()].map((item) => item.amount));
  const showOrders = query.view === "orders";
  const status = ["all", "COMPLETED", "CANCELLED", "PENDING"].includes(query.status ?? "") ? query.status! : "all";
  const detailRows = status === "all" ? data.rows : data.rows.filter((row) => row.status === status);
  return (
    <PageShell wide>
      <PageHeader title="판매 리포트" description="완료된 주문만 매출로 집계합니다." action={<a href={`/app/report/export?from=${range.from}&to=${range.to}`} className="inline-flex h-12 items-center rounded-md border border-brand-700 bg-white px-4 font-semibold text-brand-700">정산표 CSV</a>} />
      <form className="mb-5 grid items-end gap-3 rounded-xl border border-ink-100 bg-white p-4 sm:grid-cols-[1fr_1fr_auto]"><div><Label htmlFor="from">시작일</Label><Input id="from" name="from" type="date" className="mt-2" defaultValue={range.from} /></div><div><Label htmlFor="to">종료일</Label><Input id="to" name="to" type="date" className="mt-2" defaultValue={range.to} /></div><button className="h-12 rounded-md bg-brand-700 px-5 font-semibold text-white">조회</button></form>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5"><Metric label="완료 주문" value={`${completed.length}건`} /><Metric label="합계" value={formatWon(total)} /><Metric label="계좌이체" value={formatWon(transfer)} /><Metric label="현금" value={formatWon(cash)} /><Metric label="취소" value={`${cancelled.length}건 · 환불 필요 ${formatWon(refundNeeded)}`} danger={refundNeeded > 0} /></div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2"><Card className="p-5"><h2 className="text-lg font-bold text-ink-900">메뉴별 완료 매출</h2><div className="mt-4 space-y-4">{menuSales.size ? [...menuSales.values()].sort((a, b) => b.amount - a.amount).map((item) => <div key={item.name}><div className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold text-ink-800">{item.name} · {item.quantity}개</span><span className="tnum text-ink-600">{formatWon(item.amount)}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-50"><div className="h-full rounded-full bg-brand-700" style={{ width: `${Math.max(3, item.amount / maxMenuAmount * 100)}%` }} /></div></div>) : <EmptyState icon={BarChart3} title="완료 매출이 없어요" description="완료한 주문이 생기면 메뉴별로 집계됩니다." />}</div></Card><Card className="p-5"><h2 className="text-lg font-bold text-ink-900">영업일별 시재</h2><div className="mt-4 space-y-3">{data.days.length ? data.days.map((day) => <div key={day.id} className="rounded-md bg-ink-50 p-3"><p className="font-semibold text-ink-900">{day.serviceDate}</p><div className="tnum mt-2 grid grid-cols-2 gap-1 text-sm text-ink-600"><span>시작 {formatWon(day.openingCash)}</span><span>예상 {day.expectedCash == null ? "영업 중" : formatWon(day.expectedCash)}</span><span>실제 {day.countedCash == null ? "—" : formatWon(day.countedCash)}</span><span className={day.countedCash != null && day.expectedCash != null && day.countedCash !== day.expectedCash ? "text-danger" : ""}>차액 {day.countedCash == null || day.expectedCash == null ? "—" : formatWon(day.countedCash - day.expectedCash)}</span></div></div>) : <p className="text-sm text-ink-500">선택 기간의 영업일이 없습니다.</p>}</div></Card></div>
      <div className="mt-6 flex justify-end"><Link href={`?from=${range.from}&to=${range.to}${showOrders ? "" : "&view=orders"}`} className="inline-flex h-12 items-center rounded-md border border-ink-200 bg-white px-4 font-semibold text-ink-700">{showOrders ? "전체 주문 닫기" : "전체 주문 보기"}</Link></div>
      {showOrders && <Card className="mt-4 overflow-hidden p-0"><div className="flex gap-2 overflow-x-auto border-b border-ink-100 p-3">{[["all","전체"],["COMPLETED","완료"],["CANCELLED","취소"],["PENDING","결제 대기"]].map(([value,label]) => <Link key={value} href={`?from=${range.from}&to=${range.to}&view=orders&status=${value}`} className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold ${status === value ? "bg-brand-700 text-white" : "bg-ink-50 text-ink-600"}`}>{label}</Link>)}</div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="bg-ink-50 text-left text-ink-600"><tr><th className="p-3">번호</th><th className="p-3">상태</th><th className="p-3">결제</th><th className="p-3">금액</th><th className="p-3">전화번호</th><th className="p-3">접수</th></tr></thead><tbody className="divide-y divide-ink-100">{detailRows.map((row) => <tr key={row.id}><td className="tnum p-3 font-bold">{row.queueNumber}</td><td className="p-3"><Badge>{STATUS_LABEL[row.status]}</Badge></td><td className="p-3">{PAYMENT_METHOD_LABEL[row.paymentMethod]}</td><td className="tnum p-3">{formatWon(row.totalAmount)}</td><td className="p-3">{row.phoneEnc ? formatPhone(decrypt(row.phoneEnc)) : "—"}</td><td className="p-3">{formatTime(row.createdAt)}</td></tr>)}</tbody></table></div></Card>}
    </PageShell>
  );
}

function Metric({ label, value, danger }: { label: string; value: string; danger?: boolean }) { return <Card className="p-4"><p className="text-sm text-ink-500">{label}</p><p className={`tnum mt-2 font-bold ${danger ? "text-danger" : "text-ink-900"}`}>{value}</p></Card>; }
