/**
 * 공모전 심사 부스 하루 영업(lib/domain/review-booth) 전용 쓰기.
 *
 * 앱의 주문·마감 경로와 같은 칸을 쓰되, 시각을 "지금"이 아니라 지나간 시각으로 넣는다
 * (오전 10시 영업 시작 ~ 실행 직전에 흩어진 주문). 모두 withBooth 안에서 부르므로 RLS가 그대로 걸린다:
 *   주문·주문 항목·대기번호 = 주문 키오스크 행위자, 영업일·상태 변경 = 부스 소유자 행위자.
 * 미래 시각은 쓰지 않는다 — 호출하는 쪽이 now 이전 값만 넘긴다.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { account, businessDay, kiosk, menuItem, order, orderItem } from "../schema";
import type { Tx } from "../tx";

export async function ownerAccountId(tx: Tx) {
  const [row] = await tx.select({ id: account.id }).from(account)
    .where(eq(account.role, "owner")).orderBy(account.createdAt).limit(1);
  return row?.id ?? null;
}

/** 주문의 kiosk_id — 연결된 주문 기기, 없으면 이 부스의 가장 최근 기기 행. 새 기기는 만들지 않는다 */
export async function kioskForAutomation(tx: Tx) {
  const [row] = await tx.select({ id: kiosk.id }).from(kiosk)
    .orderBy(sql`(${kiosk.revokedAt} IS NULL AND ${kiosk.pairedAt} IS NOT NULL AND ${kiosk.mode} = 'order') DESC`, desc(kiosk.createdAt))
    .limit(1);
  return row?.id ?? null;
}

export async function sellableMenu(tx: Tx) {
  return tx.select({ id: menuItem.id, name: menuItem.name, price: menuItem.price }).from(menuItem)
    .where(and(eq(menuItem.isActive, true), eq(menuItem.isSoldOut, false)))
    .orderBy(menuItem.sortOrder);
}

/** 같은 날 다시 돌 때 이미 만든 주문인가 (멱등키) */
export async function orderKeyExists(tx: Tx, idempotencyKey: string) {
  const [dup] = await tx.select({ id: order.id }).from(order).where(eq(order.idempotencyKey, idempotencyKey)).limit(1);
  return Boolean(dup);
}

/** 마감 직전 정리 — 결제 확인·조리 중 주문을 완료로 (앱 마감은 이 둘이 남아 있으면 막는다) */
export async function finishForCloseAt(tx: Tx, serviceDate: string, at: Date) {
  const done = sql`GREATEST(${order.createdAt} + interval '8 minutes', ${at.toISOString()}::timestamptz - interval '20 minutes')`;
  return tx.update(order).set({ status: "COMPLETED", completedAt: done, calledAt: done })
    .where(and(eq(order.serviceDate, serviceDate), inArray(order.status, ["PAID", "PREPARING"])))
    .returning({ id: order.id });
}

/** 앱 마감 규칙(orders.cancelPendingForClose)과 같은 사유 */
export async function cancelPendingAt(tx: Tx, serviceDate: string, at: Date) {
  return tx.update(order).set({ status: "CANCELLED", cancelReason: "마감 미결제", cancelledAt: at })
    .where(and(eq(order.serviceDate, serviceDate), eq(order.status, "PENDING")))
    .returning({ id: order.id });
}

export async function closeDayAt(tx: Tx, dayId: string, args: { closedAt: Date; closedBy: string; cash: number }) {
  const [row] = await tx.update(businessDay).set({
    closedAt: args.closedAt, closedBy: args.closedBy, countedCash: args.cash, expectedCash: args.cash,
    phonePurgeAt: sql`${args.closedAt.toISOString()}::timestamptz + interval '7 days'`,
  }).where(and(eq(businessDay.id, dayId), sql`${businessDay.closedAt} IS NULL`)).returning({ id: businessDay.id });
  return row ?? null;
}

export async function openDayAt(tx: Tx, args: { serviceDate: string; openedAt: Date; openedBy: string; openingCash: number }) {
  const [row] = await tx.insert(businessDay).values({
    boothId: sql`current_setting('app.booth_id', true)::uuid`,
    serviceDate: args.serviceDate, openedAt: args.openedAt, openedBy: args.openedBy, openingCash: args.openingCash,
  }).returning();
  return row!;
}

/**
 * 결제 대기 주문 하나 — orders.createOrder 와 같은 칸. 키오스크 행위자로 부른다.
 * 대기번호는 부르는 쪽이 lib/queue nextQueueNumber 로 받아 넘긴다(저장소는 대기번호 규칙을 모른다).
 */
export async function insertOrderAt(tx: Tx, args: {
  serviceDate: string; queueNumber: number; createdAt: Date; idempotencyKey: string; paymentMethod: "transfer" | "cash";
  lines: { id: string; name: string; price: number; quantity: number }[];
}) {
  const total = args.lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const [created] = await tx.insert(order).values({
    boothId: sql`current_setting('app.booth_id', true)::uuid`,
    kioskId: sql`nullif(current_setting('app.kiosk_id', true), '')::uuid`,
    serviceDate: args.serviceDate, queueNumber: args.queueNumber, totalAmount: total, status: "PENDING",
    paymentMethod: args.paymentMethod, idempotencyKey: args.idempotencyKey, createdAt: args.createdAt,
  }).returning({ id: order.id, queueNumber: order.queueNumber, totalAmount: order.totalAmount });
  await tx.insert(orderItem).values(args.lines.map((l) => ({
    boothId: sql`current_setting('app.booth_id', true)::uuid`,
    orderId: created!.id, menuItemId: l.id, nameSnapshot: l.name, priceSnapshot: l.price, quantity: l.quantity, subtotal: l.price * l.quantity,
  })));
  return created!;
}

/** 결제 대기 → 결제 확인·조리 중·완료. 현금이면 받은 금액·거스름돈(orders.changeStatus 와 같은 칸) */
export async function advanceAt(tx: Tx, args: {
  orderId: string; to: "PAID" | "PREPARING" | "COMPLETED"; paidAt: Date; doneAt: Date; cashReceived: number | null; total: number;
}) {
  const completed = args.to === "COMPLETED" ? args.doneAt : null;
  const [row] = await tx.update(order).set({
    status: args.to, paidAt: args.paidAt, completedAt: completed, calledAt: completed,
    cashReceived: args.cashReceived, changeAmount: args.cashReceived === null ? null : args.cashReceived - args.total,
  }).where(and(eq(order.id, args.orderId), eq(order.status, "PENDING"))).returning({ id: order.id });
  return row ?? null;
}

/** 마감 시재 — orders.sumCashForClose 와 같은 규칙 */
export async function cashForClose(tx: Tx, serviceDate: string) {
  const [row] = await tx.select({
    sales: sql<number>`coalesce(sum(${order.cashReceived} - ${order.changeAmount}) FILTER (WHERE ${order.status} IN ('PAID','PREPARING','COMPLETED')), 0)::int`,
    refunds: sql<number>`coalesce(sum(${order.refundAmount}) FILTER (WHERE ${order.status} = 'CANCELLED' AND ${order.refundDone}), 0)::int`,
  }).from(order).where(and(eq(order.serviceDate, serviceDate), eq(order.paymentMethod, "cash")));
  return { sales: Number(row?.sales ?? 0), refunds: Number(row?.refunds ?? 0) };
}
