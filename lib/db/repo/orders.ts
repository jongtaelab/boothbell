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
import { assertTransition, type OrderStatus, DISPLAY_STATUSES } from "@/lib/order-status";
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
 */
export async function createOrder(
  tx: Tx,
  args: {
    boothId: string; kioskId: string; serviceDate: string;
    lines: NewOrderLine[]; idempotencyKey: string;
    memo?: string; phoneEnc?: string; notifyConsent?: boolean;
    orderExpireSec: number;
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
    status: "PENDING", memo: args.memo,
    idempotencyKey: args.idempotencyKey,
    phoneEnc: args.phoneEnc,
    notifyConsent: args.notifyConsent ?? false,
    notifyStatus: args.phoneEnc ? "pending" : "none",
    expiresAt: sql`now() + make_interval(secs => ${args.orderExpireSec})`,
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
 */
export async function changeStatus(
  tx: Tx,
  args: { orderId: string; from: OrderStatus; to: OrderStatus; simpleMode: boolean; reason?: string },
) {
  assertTransition(args.from, args.to, args.simpleMode);

  const patch: Record<string, unknown> = { status: args.to };
  if (args.to === "PAID")      patch.paidAt = sql`now()`;
  if (args.to === "COMPLETED") { patch.completedAt = sql`now()`; patch.calledAt = sql`now()`; }
  if (args.to === "CANCELLED") {
    if (!args.reason?.trim()) throw new Error("취소에는 사유가 필요합니다.");
    patch.cancelReason = args.reason;
  }

  const updated = await tx.update(order).set(patch)
    .where(and(eq(order.id, args.orderId), eq(order.status, args.from)))
    .returning();

  if (updated.length === 0) {
    throw new ConflictError("다른 기기에서 이미 처리했습니다.");
  }
  return updated[0]!;
}

/** 만료 처리 — PENDING 중 시간이 지난 것 */
export async function expireStale(tx: Tx, serviceDate: string) {
  return tx.update(order).set({ status: "EXPIRED" })
    .where(and(eq(order.serviceDate, serviceDate), eq(order.status, "PENDING"),
               sql`${order.expiresAt} < now()`))
    .returning({ id: order.id, queueNumber: order.queueNumber });
}

/** 문자 발송 직후 전화번호를 지운다. 번호는 DB 에 남지 않는다. */
export async function clearPhone(tx: Tx, orderId: string, result: "sent" | "failed" | "skipped", err?: string) {
  await tx.update(order)
    .set({ phoneEnc: null, notifyStatus: result, notifiedAt: sql`now()`, notifyError: err ?? null })
    .where(eq(order.id, orderId));
}
