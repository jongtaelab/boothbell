"use client";

import { useOperationDialog } from "@/components/app/operation-dialog";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, CookingPot, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Pagination, SegmentControl, type Segment } from "@/components/app";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { formatTime, formatWon } from "@/lib/format";
import type { OrderStatus } from "@/lib/order-status";
import { changeOrderStatusAction, changePaymentAction } from "../operation-actions";

type CookingOrder = { id: string; queueNumber: number; totalAmount: number; status: OrderStatus; paymentMethod: "transfer" | "cash"; createdAt: Date; items: { name: string; quantity: number }[] };
type Summary = { name: string; waiting: number; preparing: number };
type WindowKey = "all" | "waiting" | "preparing" | "completed";

export function CookingBoard({ orders, summary, orderSteps, listMode, pageSize, readOnly }: { orders: CookingOrder[]; summary: Summary[]; orderSteps: number; listMode: "scroll" | "pages"; pageSize: number; readOnly: boolean }) {
  const router = useRouter();
  const [windowKey, setWindowKey] = useState<WindowKey>("all");
  const [collapsed, setCollapsed] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => { try { const saved = localStorage.getItem("bb.cooking-window") as WindowKey | null; if (saved) setWindowKey(saved); setCollapsed(localStorage.getItem("bb.cooking-summary") === "collapsed"); } catch { /* 기본값 */ } }, []);
  useEffect(() => { if (windowKey === "waiting" && orderSteps !== 3) setWindowKey("all"); try { localStorage.setItem("bb.cooking-window", windowKey); } catch { /* private mode */ } }, [windowKey, orderSteps]);
  useEffect(() => { try { localStorage.setItem("bb.cooking-summary", collapsed ? "collapsed" : "open"); } catch { /* private mode */ } }, [collapsed]);
  useEffect(() => { const timer = window.setInterval(() => router.refresh(), 2_000); return () => window.clearInterval(timer); }, [router]);
  const segments: Segment<WindowKey>[] = [
    { value: "all", label: "전체", count: orders.filter((order) => order.status === "PAID" || order.status === "PREPARING").length },
    ...(orderSteps === 3 ? [{ value: "waiting" as const, label: "조리 대기", count: orders.filter((order) => order.status === "PAID").length }] : []),
    { value: "preparing", label: "조리 중", count: orders.filter((order) => order.status === "PREPARING").length },
    { value: "completed", label: "완료", count: orders.filter((order) => order.status === "COMPLETED").length },
  ];
  const filtered = useMemo(() => orders.filter((order) => windowKey === "all" ? order.status === "PAID" || order.status === "PREPARING" : windowKey === "waiting" ? order.status === "PAID" : windowKey === "preparing" ? order.status === "PREPARING" : order.status === "COMPLETED"), [orders, windowKey]);
  const pages = listMode === "pages" ? Math.max(1, Math.ceil(filtered.length / pageSize)) : 1;
  const visible = pages > 1 ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered;
  return <>
    <section className="mb-5 rounded-xl border border-ink-100 bg-white p-4"><button type="button" className="flex min-h-11 w-full items-center justify-between font-bold text-ink-900" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed}><span>메뉴별 현황</span>{collapsed ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button>{!collapsed && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{summary.length ? summary.map((item) => <div key={item.name} className="rounded-md bg-ink-50 px-3 py-2"><p className="font-semibold text-ink-900">{item.name}</p><p className="tnum mt-1 text-sm text-ink-600">조리 대기 {item.waiting} · 조리 중 {item.preparing}</p></div>) : <p className="text-sm text-ink-500">현재 만들 메뉴가 없어요.</p>}</div>}</section>
    <SegmentControl value={windowKey} onChange={(value) => { setWindowKey(value); setPage(1); }} items={segments} label="조리 주문 구분" />
    <div className="mt-5 grid gap-3 lg:grid-cols-2">{visible.length ? visible.map((order) => <CookingCard key={order.id} order={order} readOnly={readOnly} />) : <Card className="lg:col-span-2"><EmptyState icon={CookingPot} title="지금은 없어요" description="조리할 주문이 생기면 여기에 표시됩니다." /></Card>}</div>
    <Pagination page={Math.min(page, pages)} pages={pages} onChange={setPage} />
  </>;
}

function CookingCard({ order, readOnly }: { order: CookingOrder; readOnly: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { confirmOperation, promptOperation, operationDialog } = useOperationDialog(readOnly || pending);
  const run = (to: "PREPARING" | "COMPLETED" | "CANCELLED", reason?: string) => startTransition(async () => { const result = await changeOrderStatusAction({ orderId: order.id, from: order.status, to, reason }); if (!result.ok) toast.error(result.error); else toast.success(to === "PREPARING" ? "조리를 시작했습니다" : to === "COMPLETED" ? "완료 번호로 보냈습니다" : "주문을 취소했습니다"); router.refresh(); });
  const cancel = async () => { const reason = await promptOperation(`취소 사유를 적어 주세요. 손님에게 ${formatWon(order.totalAmount)}을 직접 환불해야 합니다.`); if (reason?.trim()) run("CANCELLED", reason); };
  const changePayment = async () => { const to = order.paymentMethod === "cash" ? "transfer" : "cash"; if (!await confirmOperation(`결제 방법을 ${to === "cash" ? "현금으로" : "이체로"} 바꿀까요?`)) return; let cashReceived: number | undefined; if (to === "cash") { const raw = await promptOperation("받은 현금을 입력하세요", String(order.totalAmount)); if (raw == null) return; cashReceived = Number(raw.replace(/\D/g, "")); } startTransition(async () => { const result = await changePaymentAction({ orderId: order.id, to, cashReceived }); if (!result.ok) toast.error(result.error); else toast.success("결제 방법을 바꿨습니다"); router.refresh(); }); };
  return <Card className="p-4">{operationDialog}<div className="flex items-start gap-4"><div className="tnum min-w-14 text-4xl font-black text-ink-900">{order.queueNumber}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><Badge tone={order.status === "PREPARING" ? "cooking" : order.status === "COMPLETED" ? "done" : "waiting"}>{order.status === "PREPARING" ? "조리 중" : order.status === "COMPLETED" ? "완료" : "조리 대기"}</Badge><Badge>{order.paymentMethod === "cash" ? "현금" : "이체"}</Badge></div><p className="mt-2 text-sm font-semibold text-ink-800">{order.items.map((item) => `${item.name} ${item.quantity}`).join(", ")}</p><p className="mt-1 text-xs text-ink-500">접수 {formatTime(order.createdAt)}</p></div>{order.status !== "COMPLETED" && <button type="button" className="touch flex items-center justify-center text-ink-500" onClick={changePayment} disabled={readOnly || pending} aria-label="결제 방법 바꾸기"><MoreHorizontal size={22} /></button>}</div>{order.status !== "COMPLETED" && <div className="mt-4 flex gap-2"><Button type="button" className="flex-1" onClick={() => run(order.status === "PAID" ? "PREPARING" : "COMPLETED")} loading={pending} disabled={readOnly}>{order.status === "PAID" ? "조리 시작" : "완료"}</Button><Button type="button" variant="ghost" onClick={cancel} disabled={readOnly || pending}>취소</Button></div>}</Card>;
}
