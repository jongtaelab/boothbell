/**
 * 주문 저장소.
 *
 * 모든 함수가 Tx 를 받는다. withBooth() 밖에서는 부를 수 없다.
 * booth_id 를 인자로 받지 않는 이유 — 컨텍스트가 이미 정하고 있고,
 * RLS 가 강제한다. 여기서 또 받으면 "다른 부스 id 를 넘기는" 실수가 가능해진다.
 */
import { and, asc, desc, eq, gt, gte, inArray, lte, or, sql } from "drizzle-orm";
import { getTableColumns } from "drizzle-orm";
import { booth, businessDay, order, orderItem, menuItem } from "../schema";
import type { Tx } from "../tx";
import { ConflictError, DomainError } from "../context";
import {
  assertTransition, computeChange, needsRefund,
  canChangePaymentMethod, cashEffectOfPaymentChange,
  type OrderStatus, type PaymentMethod, type OrderSteps, DISPLAY_STATUSES,
} from "@/lib/order-status";
import { lockOrderIntake, requireOpenBusinessDay } from "./business-day";
import { nextQueueNumber } from "@/lib/queue";

export type NewOrderLine = {
  menuItemId: string;
  quantity: number;
  expectedPrice?: number;
};

/** 주문 큐 (B1) — 부스의 오늘 주문. RLS 가 남의 부스를 막는다. */
export async function listForQueue(tx: Tx, serviceDate: string) {
  return tx.select().from(order)
    .where(and(eq(order.serviceDate, serviceDate),
               inArray(order.status, ["PENDING", "PAID", "PREPARING"])))
    .orderBy(order.createdAt);
}

/** B1/B2 — 열린 영업일의 모든 주문. 화면에서 상태별 창으로 나눈다. */
export async function listForDay(tx: Tx, serviceDate: string) {
  return tx.select({
    ...getTableColumns(order),
    phoneEnc: sql<string | null>`case
      when ${businessDay.closedAt} is null or ${businessDay.phonePurgeAt} > now() then ${order.phoneEnc}
      else null end`,
  }).from(order).innerJoin(businessDay, and(
    eq(businessDay.boothId, order.boothId),
    eq(businessDay.serviceDate, order.serviceDate),
  )).where(eq(order.serviceDate, serviceDate)).orderBy(order.createdAt);
}

export async function listItemsForDay(tx: Tx, serviceDate: string) {
  return tx.select({
    id: orderItem.id,
    orderId: orderItem.orderId,
    name: orderItem.nameSnapshot,
    quantity: orderItem.quantity,
    subtotal: orderItem.subtotal,
    status: order.status,
  }).from(orderItem).innerJoin(order, eq(order.id, orderItem.orderId))
    .where(eq(order.serviceDate, serviceDate)).orderBy(orderItem.id);
}

export async function listForDateRange(tx: Tx, from: string, to: string, limit?: number) {
  return tx.select({
    ...getTableColumns(order),
    phoneEnc: sql<string | null>`case
      when ${businessDay.closedAt} is null or ${businessDay.phonePurgeAt} > now() then ${order.phoneEnc}
      else null end`,
  }).from(order).innerJoin(businessDay, and(
    eq(businessDay.boothId, order.boothId),
    eq(businessDay.serviceDate, order.serviceDate),
  )).where(and(gte(order.serviceDate, from), lte(order.serviceDate, to)))
    .orderBy(desc(order.serviceDate), desc(order.createdAt))
    .limit(limit ?? 100_000);
}

export async function listItemsForDateRange(tx: Tx, from: string, to: string) {
  return tx.select({ orderId: orderItem.orderId, name: orderItem.nameSnapshot, quantity: orderItem.quantity, subtotal: orderItem.subtotal, status: order.status })
    .from(orderItem).innerJoin(order, eq(order.id, orderItem.orderId))
    .where(and(gte(order.serviceDate, from), lte(order.serviceDate, to)));
}

/** 호출 화면 (K4) — 준비 완료 6건 + 조리 중 */
export async function listForDisplay(tx: Tx, serviceDate: string) {
  const fields = { id: order.id, queueNumber: order.queueNumber, status: order.status, calledAt: order.calledAt };
  const ready = await tx.select(fields).from(order).where(and(
    eq(order.serviceDate, serviceDate), eq(order.status, "COMPLETED"),
    gt(order.calledAt, sql`now() - interval '5 minutes'`),
  )).orderBy(desc(order.calledAt)).limit(6);
  const cooking = await tx.select(fields).from(order).where(and(
    eq(order.serviceDate, serviceDate), inArray(order.status, ["PAID", "PREPARING"]),
  )).orderBy(asc(order.createdAt), asc(order.queueNumber)).limit(12);
  return [...ready, ...cooking];
}

/** 주문 키오스크가 자기 기기에서 만든 주문 한 건을 되읽는다. */
export async function getOwnOrder(tx: Tx, id: string) {
  const [row] = await tx.select({
    id: order.id,
    queueNumber: order.queueNumber,
    totalAmount: order.totalAmount,
    status: order.status,
    paymentMethod: order.paymentMethod,
    notifyConsent: order.notifyConsent,
    createdAt: order.createdAt,
  }).from(order).where(eq(order.id, id)).limit(1);
  return row ?? null;
}

/** mutation 직전 현재 상태를 잠그고 최소 필드만 읽는다. */
export async function getForUpdate(tx: Tx, id: string) {
  await lockOrderIntake(tx);
  const [row] = await tx
    .select({
      id: order.id,
      status: order.status,
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount,
      refundAmount: order.refundAmount,
      refundDone: order.refundDone,
      cashReceived: order.cashReceived,
      changeAmount: order.changeAmount,
    })
    .from(order)
    .where(eq(order.id, id))
    .for("update")
    .limit(1);
  return row ?? null;
}

/** K1 상단 호출 배너 — 이 태블릿에서 만든 최근 완료 주문만. */
export async function listOwnRecentCompleted(tx: Tx, serviceDate: string) {
  return tx.select({ queueNumber: order.queueNumber }).from(order)
    .where(and(eq(order.serviceDate, serviceDate), eq(order.status, "COMPLETED"), gt(order.calledAt, sql`now() - interval '5 minutes'`)))
    .orderBy(desc(order.calledAt)).limit(3);
}

/**
 * 결제 확인 직후 실행 취소.
 *
 * UI 는 5초 동안만 이 동작을 노출한다. 서버는 느린 네트워크 왕복을 감안해
 * 10초 안의 결제 확인만 받으며, 그 사이 다음 단계로 넘어간 주문은 조건부
 * UPDATE 에 걸려 되돌리지 않는다. COMPLETED 는 매출 기준점이므로 대상이 아니다.
 */
export async function undoPaymentConfirmation(
  tx: Tx,
  args: { orderId: string; expectedStatus: "PAID" | "PREPARING" },
) {
  const [reverted] = await tx.update(order).set({
    status: "PENDING",
    paidAt: null,
    cashReceived: null,
    changeAmount: null,
  }).where(and(
    eq(order.id, args.orderId),
    eq(order.status, args.expectedStatus),
    gt(order.paidAt, sql`now() - interval '10 seconds'`),
  )).returning();
  if (!reverted) throw new ConflictError("실행 취소 시간이 지났거나 다른 기기에서 이미 처리했습니다.");
  return reverted;
}

/** 처리 단계를 낮춘 뒤에도 조리 탭에 남겨야 하는 진행 주문 수. */
export async function countActiveCooking(tx: Tx): Promise<number> {
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(order)
    .where(inArray(order.status, ["PAID", "PREPARING"]));
  return row?.n ?? 0;
}

/** 제한된 SECURITY DEFINER 함수만 전화번호 관련 칸을 갱신한다. */
export async function setKioskContact(tx: Tx, orderId: string, phoneEnc: string) {
  const rows = await tx.execute<{ updated: boolean }>(sql`
    SELECT set_kiosk_order_contact(${orderId}::uuid, ${phoneEnc}) AS updated
  `);
  return rows[0]?.updated ?? false;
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
    serviceDate?: string;
    lines: NewOrderLine[];
    idempotencyKey: string;
    paymentMethod: PaymentMethod;
    phoneEnc?: string;
    notifyConsent?: boolean;
  },
) {
  if (
    args.lines.length === 0 ||
    args.lines.length > 100 ||
    new Set(args.lines.map((l) => l.menuItemId)).size !== args.lines.length ||
    args.lines.some(
      (l) => !Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 99,
    ) ||
    args.lines.reduce((sum, l) => sum + l.quantity, 0) > 500
  )
    throw new ConflictError("주문 수량을 확인해 주세요.");
  await lockOrderIntake(tx);

  // 1) 같은 부스·멱등키를 트랜잭션 동안 직렬화한다. 동시 재시도도 주문·대기번호를 하나만 만든다.
  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtextextended(current_setting('app.booth_id', true) || ':' || ${args.idempotencyKey}, 0)
    )
  `);
  const [dup] = await tx
    .select()
    .from(order)
    .where(eq(order.idempotencyKey, args.idempotencyKey))
    .limit(1);
  if (dup) return { order: dup, deduped: true as const };

  // 이미 생성된 요청은 마감 뒤에도 같은 주문으로 복구한다.
  const day = await requireOpenBusinessDay(tx);
  if (args.serviceDate && args.serviceDate !== day.serviceDate)
    throw new ConflictError(
      "영업일이 바뀌었습니다. 메뉴를 다시 확인해 주세요.",
    );
  const [payment] = await tx
    .select({
      status: booth.status,
      holder: booth.accountHolder,
      bank: booth.bankName,
      account: booth.accountNumberEnc,
    })
    .from(booth)
    .limit(1);
  if (!payment || payment.status !== "active")
    throw new ConflictError("지금은 주문을 받을 수 없습니다.");
  if (
    args.paymentMethod === "transfer" &&
    !(payment.holder && payment.bank && payment.account)
  )
    throw new ConflictError(
      "부스 계좌가 준비되지 않았어요. 현금을 선택하거나 운영자에게 문의해 주세요.",
    );

  // 탈취·오작동한 한 기기가 임의 멱등키로 주문을 쏟아내지 못하게 한다.
  // 같은 키 재시도는 위에서 기존 주문을 먼저 반환하므로 제한에 걸리지 않는다.
  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(hashtextextended(
      'boothbell:order-rate:' || current_setting('app.kiosk_id', true) || ':' || date_trunc('minute', now())::text,
      0
    ))
  `);
  const [recent] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(order)
    .where(
      and(
        eq(
          order.kioskId,
          sql`nullif(current_setting('app.kiosk_id', true), '')::uuid`,
        ),
        gt(order.createdAt, sql`now() - interval '1 minute'`),
      ),
    );
  if (Number(recent?.n ?? 0) >= 30)
    throw new ConflictError(
      "주문 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    );

  // 2) 가격을 DB 에서 다시 읽는다. 화면이 보낸 금액을 믿지 않는다.
  const ids = args.lines.map((l) => l.menuItemId);
  const menus = await tx
    .select()
    .from(menuItem)
    .where(inArray(menuItem.id, ids));
  const byId = new Map(menus.map((m) => [m.id, m]));

  const soldOut = args.lines
    .map((l) => byId.get(l.menuItemId))
    .filter((m) => !m || m.isSoldOut || !m.isActive);
  if (soldOut.length > 0) {
    throw new ConflictError(
      `품절된 메뉴가 있습니다: ${soldOut.map((m) => m?.name ?? "삭제된 메뉴").join(", ")}`,
    );
  }

  if (
    args.lines.some(
      (l) =>
        l.expectedPrice !== undefined &&
        byId.get(l.menuItemId)?.price !== l.expectedPrice,
    )
  )
    throw new ConflictError(
      "메뉴 가격이 바뀌었어요. 새 금액을 확인한 뒤 다시 주문해 주세요.",
    );

  const items = args.lines.map((l) => {
    const m = byId.get(l.menuItemId)!;
    return {
      menuItemId: m.id,
      nameSnapshot: m.name,
      priceSnapshot: m.price,
      quantity: l.quantity,
      subtotal: m.price * l.quantity,
    };
  });
  const total = items.reduce((s, i) => s + i.subtotal, 0);
  if (!Number.isSafeInteger(total) || total > 100_000_000)
    throw new ConflictError("한 주문의 총액은 1억원을 넘을 수 없습니다.");

  // 3) 대기번호 — 원자적 UPSERT. 동시 주문에도 중복이 없다.
  const queueNumber = await nextQueueNumber(tx, day.serviceDate);

  const [created] = await tx
    .insert(order)
    .values({
      boothId: sql`current_setting('app.booth_id', true)::uuid`,
      kioskId: sql`nullif(current_setting('app.kiosk_id', true), '')::uuid`,
      serviceDate: day.serviceDate,
      queueNumber,
      totalAmount: total,
      status: "PENDING",
      paymentMethod: args.paymentMethod,
      idempotencyKey: args.idempotencyKey,
      phoneEnc: args.phoneEnc,
      notifyConsent: args.notifyConsent ?? false,
      notifyStatus: args.phoneEnc ? "pending" : "none",
    })
    .returning();
  if (!created) throw new DomainError("주문 생성에 실패했습니다.", { code: "ORDER_CREATE_FAILED", status: 500 });

  await tx.insert(orderItem).values(
    items.map((i) => ({
      ...i,
      boothId: sql`current_setting('app.booth_id', true)::uuid`,
      orderId: created.id,
    })),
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
    orderId: string;
    from: OrderStatus;
    to: OrderStatus;
    orderSteps: OrderSteps;
    reason?: string;
    cashReceived?: number;
  },
) {
  await lockOrderIntake(tx);
  assertTransition(args.from, args.to, args.orderSteps);

  const patch: Record<string, unknown> = { status: args.to };
  const isPayment = args.from === "PENDING" && args.to !== "CANCELLED";

  if (isPayment) {
    const [current] = await tx
      .select({
        totalAmount: order.totalAmount,
        paymentMethod: order.paymentMethod,
      })
      .from(order)
      .where(eq(order.id, args.orderId))
      .limit(1);
    if (!current) throw new ConflictError("주문을 찾을 수 없습니다.");
    patch.paidAt = sql`now()`;
    if (current.paymentMethod === "cash") {
      if (args.cashReceived == null)
        throw new DomainError("받은 금액을 입력해 주세요.");
      patch.cashReceived = args.cashReceived;
      patch.changeAmount = computeChange(
        current.totalAmount,
        args.cashReceived,
      );
    }
  }
  if (args.to === "COMPLETED") {
    patch.completedAt = sql`now()`;
    patch.calledAt = sql`now()`;
  }
  if (args.to === "CANCELLED") {
    if (!args.reason?.trim()) throw new DomainError("취소에는 사유가 필요합니다.");
    patch.cancelReason = args.reason;
    patch.cancelledAt = sql`now()`;
    if (needsRefund(args.from)) patch.refundAmount = sql`${order.totalAmount}`;
  }

  const updated = await tx
    .update(order)
    .set(patch)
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
    if (args.cashReceived == null) throw new DomainError("받은 금액을 입력해 주세요.");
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
               eq(order.refundDone, false), sql`${order.refundAmount} IS NOT NULL`))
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

/** 마감 전 완료·취소해야 하는 결제 확인 이후 주문(PAID/PREPARING). */
export async function countBlockingForClose(tx: Tx, serviceDate: string): Promise<number> {
  const [row] = await tx.select({ n: sql<number>`count(*)::int` }).from(order)
    .where(and(eq(order.serviceDate, serviceDate), inArray(order.status, ["PAID", "PREPARING"])));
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
