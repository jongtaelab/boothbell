/**
 * 주문 저장소.
 *
 * 모든 함수가 Tx 를 받는다. withBooth() 밖에서는 부를 수 없다.
 * booth_id 를 인자로 받지 않는 이유 — 컨텍스트가 이미 정하고 있고,
 * RLS 가 강제한다. 여기서 또 받으면 "다른 부스 id 를 넘기는" 실수가 가능해진다.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { order, orderItem, menuItem } from "../schema";
import type { Tx } from "../tx";
import { ConflictError } from "../context";
import {
  assertTransition, computeChange, needsRefund,
  canChangePaymentMethod, cashEffectOfPaymentChange,
  type OrderStatus, type PaymentMethod, type OrderSteps, DISPLAY_STATUSES,
} from "@/lib/order-status";
import { nextQueueNumber } from "@/lib/queue";

export type NewOrderLine = { menuItemId: string; quantity: number };

/** 주문 큐 (B1) — 부스의 오늘 주문. RLS 가 남의 부스를 막는다. */
export async function listForQueue(tx: Tx, serviceDate: string) {
  return tx.select().from(order)
    .where(and(eq(order.serviceDate, serviceDate),
               inArray(order.status, ["PENDING", "PAID", "PREPARING"])))
    .orderBy(order.createdAt);
}

/** 호출 화면 (K4) — 준비 완료 6건 + 조리 중 */
export async function listForDisplay(tx: Tx, serviceDate: string) {
  return tx.select({
      id: order.id, queueNumber: order.queueNumber,
      status: order.status, calledAt: order.calledAt,
    }).from(order)
    .where(and(eq(order.serviceDate, serviceDate),
               inArray(order.status, [...DISPLAY_STATUSES])))
    .orderBy(desc(order.calledAt));
}

/**
 * 주문 생성.
 * 멱등키로 중복 생성을 막고, 가격은 스냅샷으로 굳힌다.
 * 품절 메뉴가 섞여 있으면 만들지 않고 알려준다 — 손님이 송금하기 전에 잡아야 한다.
 *
 * serviceDate 는 열린 business_day 의 값이다. 호출자가 getOpenBusinessDay() 로
 * 먼저 확인한다 — 영업일이 안 열려 있으면 주문을 받지 않는다 (409).
 */
export async function createOrder(
  tx: Tx,
  args: {
    boothId: string; kioskId: string; serviceDate: string;
    lines: NewOrderLine[]; idempotencyKey: string;
    paymentMethod: PaymentMethod;
    phoneEnc?: string; notifyConsent?: boolean;
  },
) {
  if (args.lines.length === 0) throw new Error("주문할 메뉴가 없습니다.");

  // 1) 멱등 — 이미 만든 주문이면 그대로 돌려준다
  const [dup] = await tx.select().from(order)
    .where(eq(order.idempotencyKey, args.idempotencyKey)).limit(1);
  if (dup) return { order: dup, deduped: true as const };

  // 2) 가격을 DB 에서 다시 읽는다. 화면이 보낸 금액을 믿지 않는다.
  const ids = args.lines.map((l) => l.menuItemId);
  const menus = await tx.select().from(menuItem).where(inArray(menuItem.id, ids));
  const byId = new Map(menus.map((m) => [m.id, m]));

  const soldOut = args.lines
    .map((l) => byId.get(l.menuItemId))
    .filter((m) => !m || m.isSoldOut || !m.isActive);
  if (soldOut.length > 0) {
    throw new ConflictError(
      `품절된 메뉴가 있습니다: ${soldOut.map((m) => m?.name ?? "삭제된 메뉴").join(", ")}`,
    );
  }

  const items = args.lines.map((l) => {
    const m = byId.get(l.menuItemId)!;
    return {
      menuItemId: m.id, nameSnapshot: m.name, priceSnapshot: m.price,
      quantity: l.quantity, subtotal: m.price * l.quantity,
    };
  });
  const total = items.reduce((s, i) => s + i.subtotal, 0);

  // 3) 대기번호 — 원자적 UPSERT. 동시 주문에도 중복이 없다.
  const queueNumber = await nextQueueNumber(tx, args.boothId, args.serviceDate);

  const [created] = await tx.insert(order).values({
    boothId: args.boothId, kioskId: args.kioskId,
    serviceDate: args.serviceDate, queueNumber, totalAmount: total,
    status: "PENDING",
    paymentMethod: args.paymentMethod,
    idempotencyKey: args.idempotencyKey,
    phoneEnc: args.phoneEnc,
    notifyConsent: args.notifyConsent ?? false,
    notifyStatus: args.phoneEnc ? "pending" : "none",
  }).returning();
  if (!created) throw new Error("주문 생성에 실패했습니다.");

  await tx.insert(orderItem).values(
    items.map((i) => ({ ...i, boothId: args.boothId, orderId: created.id })),
  );
  return { order: created, deduped: false as const };
}

/**
 * 상태 변경.
 * 조건부 UPDATE 라 동시에 두 명이 눌러도 한 명만 성공한다 → 409.
 *
 * 현금 주문의 [현금 받음] 은 cashReceived 를 함께 넘긴다 — 거스름돈은 여기서 계산한다.
 * 결제 후 취소는 refund_amount 를 기록한다 (환불은 부스가 직접).
 */
export async function changeStatus(
  tx: Tx,
  args: {
    orderId: string; from: OrderStatus; to: OrderStatus; orderSteps: OrderSteps;
    reason?: string; cashReceived?: number;
  },
) {
  assertTransition(args.from, args.to, args.orderSteps);

  const patch: Record<string, unknown> = { status: args.to };
  const isPayment = args.from === "PENDING" && args.to !== "CANCELLED";

  if (isPayment) {
    const [current] = await tx.select({
        totalAmount: order.totalAmount, paymentMethod: order.paymentMethod,
      }).from(order).where(eq(order.id, args.orderId)).limit(1);
    if (!current) throw new ConflictError("주문을 찾을 수 없습니다.");
    patch.paidAt = sql`now()`;
    if (current.paymentMethod === "cash") {
      if (args.cashReceived == null) throw new Error("받은 금액을 입력해 주세요.");
      patch.cashReceived = args.cashReceived;
      patch.changeAmount = computeChange(current.totalAmount, args.cashReceived);
    }
  }
  if (args.to === "COMPLETED") { patch.completedAt = sql`now()`; patch.calledAt = sql`now()`; }
  if (args.to === "CANCELLED") {
    if (!args.reason?.trim()) throw new Error("취소에는 사유가 필요합니다.");
    patch.cancelReason = args.reason;
    patch.cancelledAt = sql`now()`;
    if (needsRefund(args.from)) patch.refundAmount = sql`${order.totalAmount}`;
  }

  const updated = await tx.update(order).set(patch)
    .where(and(eq(order.id, args.orderId), eq(order.status, args.from)))
    .returning();

  if (updated.length === 0) {
    throw new ConflictError("다른 기기에서 이미 처리했습니다.");
  }
  return updated[0]!;
}

/**
 * 결제 방법 변경 (D-076) — PENDING · PAID · PREPARING 에서 바꿀 수 있다.
 * 완료는 매출 집계 기준점이라 막는다.
 *
 * 시재를 함께 보정한다.
 *   이체 → 현금 : 받은 금액을 입력받아 기록한다 → 시재에 더해진다
 *   현금 → 이체 : cash_received·change_amount 를 비운다 → 시재에서 빠진다
 */
export async function changePaymentMethod(
  tx: Tx,
  args: { orderId: string; to: PaymentMethod; cashReceived?: number },
) {
  const [current] = await tx.select({
      status: order.status, paymentMethod: order.paymentMethod, totalAmount: order.totalAmount,
    }).from(order).where(eq(order.id, args.orderId)).limit(1);
  if (!current) throw new ConflictError("주문을 찾을 수 없습니다.");
  if (!canChangePaymentMethod(current.status)) {
    throw new ConflictError("완료된 주문은 결제 방법을 바꿀 수 없습니다. 취소 후 다시 받아 주세요.");
  }

  const patch: Record<string, unknown> = { paymentMethod: args.to };
  const effect = cashEffectOfPaymentChange(current.paymentMethod, args.to);

  if (effect === "collect" && current.status !== "PENDING") {
    // 이미 결제 확인된 주문을 현금으로 돌리면 받은 금액이 있어야 한다
    if (args.cashReceived == null) throw new Error("받은 금액을 입력해 주세요.");
    patch.cashReceived = args.cashReceived;
    patch.changeAmount = computeChange(current.totalAmount, args.cashReceived);
  }
  if (effect === "clear") {
    patch.cashReceived = null;
    patch.changeAmount = null;
  }

  const updated = await tx.update(order).set(patch)
    .where(and(eq(order.id, args.orderId), eq(order.status, current.status)))
    .returning();
  if (updated.length === 0) throw new ConflictError("다른 기기에서 이미 처리했습니다.");
  return updated[0]!;
}

/** [환불 완료] 체크 — 취소되어 환불이 필요한 주문만 */
export async function markRefundDone(tx: Tx, orderId: string) {
  const updated = await tx.update(order).set({ refundDone: true })
    .where(and(eq(order.id, orderId), eq(order.status, "CANCELLED"),
               sql`${order.refundAmount} IS NOT NULL`))
    .returning();
  if (updated.length === 0) throw new ConflictError("환불할 주문이 아닙니다.");
  return updated[0]!;
}

/** 마감 일괄 취소 — 그 영업일의 결제 대기 주문 전부. 환불 없음. */
export async function cancelPendingForClose(tx: Tx, serviceDate: string) {
  return tx.update(order)
    .set({ status: "CANCELLED", cancelReason: "마감 미결제", cancelledAt: sql`now()` })
    .where(and(eq(order.serviceDate, serviceDate), eq(order.status, "PENDING")))
    .returning({ id: order.id, queueNumber: order.queueNumber });
}

/** 마감 차단 조건 — 조리 중 주문이 남아 있는가 */
export async function countPreparing(tx: Tx, serviceDate: string): Promise<number> {
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(order)
    .where(and(eq(order.serviceDate, serviceDate), eq(order.status, "PREPARING")));
  return row?.n ?? 0;
}

/**
 * 시재 집계 (docs/06 §6).
 *   cashSales   = Σ (현금 주문의 cash_received − change_amount)   ← PAID·PREPARING·COMPLETED
 *   cashRefunds = Σ (현금 주문 중 취소되어 refund_done 인 것의 refund_amount)
 */
export async function sumCashForClose(tx: Tx, serviceDate: string) {
  const [sales] = await tx.select({
      n: sql<number>`coalesce(sum(${order.cashReceived} - ${order.changeAmount}), 0)::int`,
    }).from(order)
    .where(and(eq(order.serviceDate, serviceDate), eq(order.paymentMethod, "cash"),
               inArray(order.status, ["PAID", "PREPARING", "COMPLETED"])));
  const [refunds] = await tx.select({
      n: sql<number>`coalesce(sum(${order.refundAmount}), 0)::int`,
    }).from(order)
    .where(and(eq(order.serviceDate, serviceDate), eq(order.paymentMethod, "cash"),
               eq(order.status, "CANCELLED"), eq(order.refundDone, true)));
  return { cashSales: sales?.n ?? 0, cashRefunds: refunds?.n ?? 0 };
}

/**
 * 문자 발송 결과 기록. 전화번호는 여기서 지우지 않는다 —
 * 마감 후 7일(business_day.phone_purge_at)에 purgePhones() 가 지운다.
 */
export async function recordNotify(tx: Tx, orderId: string, result: "sent" | "failed" | "skipped", err?: string) {
  await tx.update(order)
    .set({ notifyStatus: result, notifiedAt: sql`now()`, notifyError: err ?? null })
    .where(eq(order.id, orderId));
}

/** 전화번호 파기 — 그 영업일 주문 전부. 번호는 DB 에 남지 않는다. */
export async function purgePhones(tx: Tx, serviceDate: string) {
  return tx.update(order).set({ phoneEnc: null })
    .where(and(eq(order.serviceDate, serviceDate), sql`${order.phoneEnc} IS NOT NULL`))
    .returning({ id: order.id });
}
