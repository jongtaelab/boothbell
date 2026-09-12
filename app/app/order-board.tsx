"use client";

import { useOperationDialog } from "@/components/app/operation-dialog";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Banknote, MoreHorizontal, Phone, ReceiptText, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Pagination, SegmentControl, type Segment } from "@/components/app";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { formatTime, formatWon } from "@/lib/format";
import { paidTarget, type OrderStatus, type OrderSteps } from "@/lib/order-status";
import { changeOrderStatusAction, changePaymentAction, markRefundDoneAction, undoPaymentConfirmationAction } from "./operation-actions";

export type OperationOrder = {
  id: string; queueNumber: number; totalAmount: number; status: OrderStatus;
  paymentMethod: "transfer" | "cash"; refundAmount: number | null; refundDone: boolean;
  cancelReason: string | null; cancelledAt: Date | null; createdAt: Date; phone: string | null;
  cashReceived: number | null; items: { name: string; quantity: number }[];
};

type WindowKey = "pending" | "refund" | "cancelled" | "completed";

export function OrderBoard({ orders, orderSteps, listMode, pageSize, readOnly }: { orders: OperationOrder[]; orderSteps: OrderSteps; listMode: "scroll" | "pages"; pageSize: number; readOnly: boolean }) {
  const router = useRouter();
  const refund = orders.filter((order) => order.status === "CANCELLED" && order.refundAmount && !order.refundDone);
  const [windowKey, setWindowKey] = useState<WindowKey>("pending");
  const [page, setPage] = useState(1);
  const [newCount, setNewCount] = useState(0);
  const seen = useRef(new Set(orders.map((order) => order.id)));
  useEffect(() => {
    try { const saved = localStorage.getItem("bb.order-window") as WindowKey | null; if (saved) setWindowKey(saved); } catch { /* 기본 창 */ }
  }, []);
  useEffect(() => {
    if (windowKey === "refund" && refund.length === 0) setWindowKey("pending");
    try { localStorage.setItem("bb.order-window", windowKey); } catch { /* private mode */ }
  }, [windowKey, refund.length]);
  useEffect(() => { const timer = window.setInterval(() => router.refresh(), 2_000 + Math.round(Math.random() * 800 - 400)); return () => window.clearInterval(timer); }, [router]);
  useEffect(() => {
    const fresh = orders.filter((order) => order.status === "PENDING" && !seen.current.has(order.id));
    for (const order of orders) seen.current.add(order.id);
    if (fresh.length > 0) {
      setNewCount((count) => count + fresh.length);
      navigator.vibrate?.(80);
    }
  }, [orders]);

  const segments: Segment<WindowKey>[] = [
    { value: "pending", label: "결제 대기", count: orders.filter((order) => order.status === "PENDING").length },
    ...(refund.length ? [{ value: "refund" as const, label: "환불 필요", count: refund.length, danger: true }] : []),
    { value: "cancelled", label: "취소", count: orders.filter((order) => order.status === "CANCELLED").length },
    ...(orderSteps === 1 ? [{ value: "completed" as const, label: "완료", count: orders.filter((order) => order.status === "COMPLETED").length }] : []),
  ];
  const filtered = useMemo(() => orders.filter((order) => windowKey === "pending" ? order.status === "PENDING" : windowKey === "refund" ? order.status === "CANCELLED" && Boolean(order.refundAmount) && !order.refundDone : windowKey === "cancelled" ? order.status === "CANCELLED" : order.status === "COMPLETED"), [orders, windowKey]);
  const pages = listMode === "pages" && windowKey !== "refund" ? Math.max(1, Math.ceil(filtered.length / pageSize)) : 1;
  const visible = pages > 1 ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered;
  const changeWindow = (next: WindowKey) => { setWindowKey(next); setPage(1); };
  return <>
    {refund.length > 0 && <button type="button" onClick={() => changeWindow("refund")} className="mb-4 flex min-h-12 w-full items-center justify-between rounded-md border border-danger-line bg-danger-bg px-4 text-left font-semibold text-danger"><span>환불 {refund.length}건 · {formatWon(refund.reduce((sum, order) => sum + (order.refundAmount ?? 0), 0))}</span><span aria-hidden>›</span></button>}
    <SegmentControl value={windowKey} onChange={changeWindow} items={segments} label="주문 구분" />
    {newCount > 0 && <button type="button" className="mt-3 flex min-h-12 w-full items-center justify-center rounded-md border border-brand-100 bg-brand-50 px-4 font-bold text-brand-700" onClick={() => { setNewCount(0); setWindowKey("pending"); setPage(1); }} aria-live="polite">새 주문 {newCount}건 보기</button>}
    <div className="mt-5 grid gap-3 lg:grid-cols-2">{visible.length ? visible.map((order) => <OperationCard key={order.id} order={order} orderSteps={orderSteps} view={windowKey} readOnly={readOnly} />) : <Card className="lg:col-span-2"><EmptyState icon={ReceiptText} title="지금은 없어요" description="새 주문이나 처리할 내역이 생기면 여기에 표시됩니다." /></Card>}</div>
    <Pagination page={Math.min(page, pages)} pages={pages} onChange={setPage} />
  </>;
}

function OperationCard({ order, orderSteps, view, readOnly }: { order: OperationOrder; orderSteps: OrderSteps; view: WindowKey; readOnly: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { confirmOperation, promptOperation, operationDialog } = useOperationDialog(readOnly || pending);
  const run = (input: Parameters<typeof changeOrderStatusAction>[0], success: string) => startTransition(async () => {
    const result = await changeOrderStatusAction(input);
    if (!result.ok) toast.error(result.error);
    else if (result.undoStatus) {
      toast.success(success, {
        duration: 5_000,
        action: {
          label: "실행 취소",
          onClick: () => startTransition(async () => {
            const undone = await undoPaymentConfirmationAction({ orderId: order.id, expectedStatus: result.undoStatus });
            if (!undone.ok) toast.error(undone.error);
            else toast.success("결제 확인을 되돌렸습니다");
            router.refresh();
          }),
        },
      });
    } else toast.success(success);
    router.refresh();
  });
  const pay = async () => {
    const to = paidTarget(orderSteps);
    if (order.paymentMethod === "cash") {
      const raw = await promptOperation(`주문 금액 ${formatWon(order.totalAmount)} · 받은 현금을 숫자로 입력하세요`, String(order.totalAmount));
      if (raw == null) return;
      const cashReceived = Number(raw.replace(/\D/g, ""));
      if (cashReceived < order.totalAmount) return toast.error("주문 금액보다 적어요");
      run({ orderId: order.id, from: "PENDING", to, cashReceived }, `거스름돈 ${formatWon(cashReceived - order.totalAmount)}`);
    } else run({ orderId: order.id, from: "PENDING", to }, orderSteps === 1 ? "결제를 확인하고 완료했습니다" : "입금을 확인했습니다");
  };
  const cancel = async () => {
    const reason = await promptOperation(`주문 ${order.queueNumber}번 취소 사유를 적어 주세요${order.status !== "PENDING" ? `\n손님에게 ${formatWon(order.totalAmount)}을 직접 환불해야 합니다.` : ""}`);
    if (!reason?.trim()) return;
    run({ orderId: order.id, from: order.status, to: "CANCELLED", reason }, "주문을 취소했습니다");
  };
  const refundDone = async () => { if (!await confirmOperation("부스에서 손님에게 직접 환불을 마쳤나요?")) return; startTransition(async () => { const result = await markRefundDoneAction(order.id); if (!result.ok) toast.error(result.error); else toast.success("환불 완료로 표시했습니다"); router.refresh(); }); };
  const changePayment = async () => {
    const to = order.paymentMethod === "cash" ? "transfer" : "cash";
    if (!await confirmOperation(`${order.paymentMethod === "cash" ? "현금" : "이체"}에서 ${to === "cash" ? "현금으로" : "이체로"} 바꿀까요?`)) return;
    let cashReceived: number | undefined;
    if (to === "cash" && order.status !== "PENDING") { const raw = await promptOperation("이미 결제 확인된 주문입니다. 받은 현금을 입력하세요", String(order.totalAmount)); if (raw == null) return; cashReceived = Number(raw.replace(/\D/g, "")); }
    startTransition(async () => { const result = await changePaymentAction({ orderId: order.id, to, cashReceived }); if (!result.ok) toast.error(result.error); else toast.success("결제 방법을 바꿨습니다"); router.refresh(); });
  };
  return <Card className="p-4">{operationDialog}<div className="flex items-start gap-4"><div className="tnum min-w-14 text-4xl font-black text-ink-900">{order.queueNumber}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><Badge>{order.paymentMethod === "cash" ? "현금" : "이체"}</Badge><strong className="tnum text-lg text-ink-900">{formatWon(order.totalAmount)}</strong></div><p className="mt-2 line-clamp-2 text-sm text-ink-700">{order.items.map((item) => `${item.name} ${item.quantity}`).join(", ") || "주문 항목"}</p><p className="mt-1 text-xs text-ink-500">접수 {formatTime(order.createdAt)}</p>{order.phone && <a href={`tel:${order.phone.replace(/\D/g, "")}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700"><Phone size={15} /> {order.phone}</a>}</div><button type="button" className="touch flex items-center justify-center text-ink-500 disabled:opacity-40" disabled={readOnly || pending || order.status === "COMPLETED" || order.status === "CANCELLED"} onClick={changePayment} aria-label="결제 방법 바꾸기"><MoreHorizontal size={22} /></button></div>
    {view === "pending" && <div className="mt-4 flex gap-2"><Button type="button" className="flex-1" onClick={pay} loading={pending} disabled={readOnly}>{order.paymentMethod === "cash" ? <><Banknote size={18} /> 현금 받음</> : "입금 확인"}</Button><Button type="button" variant="ghost" onClick={cancel} disabled={readOnly || pending}>취소</Button></div>}
    {view === "refund" && <div className="mt-4 rounded-md bg-danger-bg p-3"><p className="text-sm font-semibold text-danger">직접 환불할 금액 {formatWon(order.refundAmount ?? 0)}</p><p className="mt-1 text-sm text-ink-600">{order.cancelReason}</p><Button type="button" variant="outline" className="mt-3 w-full" onClick={refundDone} loading={pending} disabled={readOnly}><RotateCcw size={17} /> 환불 완료</Button></div>}
    {view === "cancelled" && <div className="mt-4 border-t border-ink-100 pt-3 text-sm text-ink-600"><p>취소 {formatTime(order.cancelledAt)}</p><p className="mt-1">{order.cancelReason}</p>{order.refundAmount && <p className="mt-1 font-semibold">환불 {order.refundDone ? "완료" : "필요"} · {formatWon(order.refundAmount)}</p>}</div>}
  </Card>;
}
