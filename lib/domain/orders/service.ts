import "server-only";

import type { ClientMeta, ResolvedSession } from "@/lib/auth";
import { accountAccess, boothContext } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { ConflictError } from "@/lib/db/context";
import { booth, notifications, orders } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { assertAuthorized } from "@/lib/policy";
import type { OrderStatus, PaymentMethod } from "@/lib/order-status";

const actorOf = (s: ResolvedSession) => boothContext(s);

export async function changeOrderStatus(
  session: ResolvedSession,
  input: { orderId: string; expectedFrom: OrderStatus; to: OrderStatus; reason?: string; cashReceived?: number },
  meta?: ClientMeta,
) {
  return withBooth(boothContext(session), async (tx) => {
    const current = await orders.getForUpdate(tx, input.orderId);
    if (!current) throw new ConflictError("주문을 찾을 수 없습니다.");
    if (current.status !== input.expectedFrom) throw new ConflictError("다른 기기에서 이미 처리했습니다.");
    assertAuthorized(accountAccess(session), input.to === "CANCELLED" && current.status !== "PENDING"
      ? "order.cancel-paid"
      : "order.transition");
    if (input.to === "CANCELLED" && !input.reason?.trim()) throw new ConflictError("취소 사유를 입력해 주세요.");
    const info = await booth.current(tx);
    if (!info) throw new ConflictError("부스를 찾을 수 없습니다.");
    const updated = await orders.changeStatus(tx, {
      orderId: input.orderId,
      from: current.status,
      to: input.to,
      orderSteps: info.orderSteps as 1 | 2 | 3,
      reason: input.reason,
      cashReceived: input.cashReceived,
    });
    if (updated.status === "COMPLETED") await notifications.enqueueCompleted(tx, updated.id);
    await writeAudit(tx, {
      actor: actorOf(session),
      action: "order.status_changed",
      targetType: "order",
      targetId: current.id,
      before: { status: current.status, paymentMethod: current.paymentMethod, refundDone: current.refundDone },
      after: {
        status: updated.status,
        paymentMethod: updated.paymentMethod,
        refundAmount: updated.refundAmount,
        refundDone: updated.refundDone,
      },
      reason: input.reason,
      meta,
    });
    return updated;
  });
}

export async function undoPaymentConfirmation(
  session: ResolvedSession,
  input: { orderId: string; expectedStatus: "PAID" | "PREPARING" },
  meta?: ClientMeta,
) {
  assertAuthorized(accountAccess(session), "order.transition");
  return withBooth(boothContext(session), async (tx) => {
    const current = await orders.getForUpdate(tx, input.orderId);
    if (!current || current.status !== input.expectedStatus) throw new ConflictError("다른 기기에서 이미 처리했습니다.");
    const updated = await orders.undoPaymentConfirmation(tx, input);
    await writeAudit(tx, {
      actor: actorOf(session), action: "order.status_changed", targetType: "order", targetId: current.id,
      before: { status: current.status }, after: { status: updated.status }, reason: "결제 확인 실행 취소", meta,
    });
    return updated;
  });
}

export async function changePaymentMethod(
  session: ResolvedSession,
  input: { orderId: string; to: PaymentMethod; cashReceived?: number },
  meta?: ClientMeta,
) {
  assertAuthorized(accountAccess(session), "order.transition");
  return withBooth(boothContext(session), async (tx) => {
    const current = await orders.getForUpdate(tx, input.orderId);
    if (!current) throw new ConflictError("주문을 찾을 수 없습니다.");
    const updated = await orders.changePaymentMethod(tx, input);
    if (current.paymentMethod !== updated.paymentMethod) {
      await writeAudit(tx, {
        actor: actorOf(session), action: "order.payment_changed", targetType: "order", targetId: current.id,
        before: { paymentMethod: current.paymentMethod, cashReceived: current.cashReceived, changeAmount: current.changeAmount },
        after: { paymentMethod: updated.paymentMethod, cashReceived: updated.cashReceived, changeAmount: updated.changeAmount },
        meta,
      });
    }
    return updated;
  });
}

export async function markRefundCompleted(session: ResolvedSession, orderId: string, meta?: ClientMeta) {
  assertAuthorized(accountAccess(session), "order.refund-complete");
  return withBooth(boothContext(session), async (tx) => {
    const current = await orders.getForUpdate(tx, orderId);
    if (!current) throw new ConflictError("주문을 찾을 수 없습니다.");
    const updated = await orders.markRefundDone(tx, orderId);
    await writeAudit(tx, {
      actor: actorOf(session), action: "order.refund_completed", targetType: "order", targetId: current.id,
      before: { refundDone: current.refundDone, refundAmount: current.refundAmount, paymentMethod: current.paymentMethod },
      after: { refundDone: updated.refundDone, refundAmount: updated.refundAmount, paymentMethod: updated.paymentMethod },
      reason: "부스가 손님에게 직접 환불 완료", meta,
    });
    return updated;
  });
}
