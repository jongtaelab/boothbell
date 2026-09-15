/**
 * 영업일 저장소 — 영업 시작 · 마감 · 시재.
 * 출처: docs/06-flows.md §3.4 · docs/05-data-model.md §4.11
 *
 * 모든 함수가 Tx 를 받는다. withBooth() 밖에서는 부를 수 없다.
 * booth_id 는 컨텍스트가 정한다 — 인자로 받지 않는다.
 * INSERT 도 세션의 app.booth_id 를 그대로 쓴다 (withBooth 가 SET LOCAL 로 넣은 값).
 *
 * 부스당 열린 영업일은 최대 1개 (partial unique: business_day_open_uq).
 */
import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { businessDay } from "../schema";
import type { Tx } from "../tx";
import { ConflictError, DomainError } from "../context";
import { expectedCash } from "@/lib/order-status";
import * as orders from "./orders";

/** 조리 중 주문이 남아 있어 마감할 수 없다 → 409 */
export class PreparingOrdersRemainError extends ConflictError {
  readonly preparingCount: number;
  constructor(count: number) {
    super(`결제 확인된 진행 주문 ${count}건을 완료·취소한 뒤 마감해 주세요.`);
    this.name = "PreparingOrdersRemainError";
    this.preparingCount = count;
  }
}

/** 열린 영업일이 없다 → 409. 키오스크는 「곧 시작해요」 화면 */
export class NoOpenBusinessDayError extends ConflictError {
  constructor() {
    super("영업이 시작되지 않았습니다.");
    this.name = "NoOpenBusinessDayError";
  }
}

/** 생성·마감·재개를 같은 부스 안에서 직렬화한다. kiosk의 UPDATE 권한은 늘리지 않는다. */
export async function lockOrderIntake(tx: Tx) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:intake:' || current_setting('app.booth_id', true), 0))`,
  );
}

/** 지금 열린 영업일. 없으면 null — 주문을 받지 않는다. */
export async function getOpenBusinessDay(tx: Tx) {
  const [row] = await tx.select().from(businessDay)
    .where(isNull(businessDay.closedAt)).limit(1);
  return row ?? null;
}

export async function getLatestBusinessDay(tx: Tx) {
  const [row] = await tx.select().from(businessDay).orderBy(desc(businessDay.openedAt)).limit(1);
  return row ?? null;
}

export async function listForDateRange(tx: Tx, from: string, to: string) {
  return tx.select().from(businessDay)
    .where(and(gte(businessDay.serviceDate, from), lte(businessDay.serviceDate, to)))
    .orderBy(desc(businessDay.serviceDate));
}

/** 열린 영업일이 있어야 하는 곳(주문 생성)에서 부른다. */
export async function requireOpenBusinessDay(tx: Tx) {
  const day = await getOpenBusinessDay(tx);
  if (!day) throw new NoOpenBusinessDayError();
  return day;
}

/**
 * 영업 시작.
 * 같은 날짜의 마감된 영업일이 있으면 새로 만들지 않고 **다시 연다**
 * (closed_at = NULL, 대기번호 이어서). 이미 열린 영업일이 있으면 409.
 */
export async function openBusinessDay(
  tx: Tx,
  args: { serviceDate: string; openingCash?: number; openedBy: string },
) {
  await lockOrderIntake(tx);
  const already = await getOpenBusinessDay(tx);
  if (already) {
    throw new ConflictError(`이미 영업 중입니다 (${already.serviceDate}).`);
  }

  const [existing] = await tx
    .select()
    .from(businessDay)
    .where(eq(businessDay.serviceDate, args.serviceDate))
    .limit(1);
  if (existing) {
    const [reopened] = await tx
      .update(businessDay)
      .set({
        closedAt: null,
        closedBy: null,
        countedCash: null,
        expectedCash: null,
        cashNote: null,
        phonePurgeAt: null,
      })
      .where(eq(businessDay.id, existing.id))
      .returning();
    if (!reopened) throw new DomainError("영업일을 다시 여는 데 실패했습니다.", { code: "BUSINESS_DAY_REOPEN_FAILED", status: 500 });
    return { day: reopened, reopened: true as const };
  }

  const [created] = await tx
    .insert(businessDay)
    .values({
      // withBooth() 가 넣은 컨텍스트. 다른 부스 id 를 넘길 방법 자체를 없앤다.
      boothId: sql`current_setting('app.booth_id', true)::uuid`,
      serviceDate: args.serviceDate,
      openingCash: args.openingCash ?? 0,
      openedBy: args.openedBy,
    })
    .returning();
  if (!created) throw new DomainError("영업 시작에 실패했습니다.", { code: "BUSINESS_DAY_OPEN_FAILED", status: 500 });
  return { day: created, reopened: false as const };
}

/**
 * 마감 (B9).
 *  (a) 조리 중 주문이 있으면 거부 (409)
 *  (b) 결제 대기 주문을 '마감 미결제' 로 일괄 취소
 *  (c) 예상 시재 계산 — 시작 현금 + 현금 매출 − 현금 환불
 *  (d) closed_at · phone_purge_at(= closed_at + 7일) 기록
 * 전부 한 트랜잭션 안에서. 하나라도 실패하면 아무것도 바뀌지 않는다.
 */
export async function closeBusinessDay(
  tx: Tx,
  args: { countedCash: number; cashNote?: string; closedBy: string },
) {
  await lockOrderIntake(tx);
  const day = await requireOpenBusinessDay(tx);

  // (a)
  const preparing = await orders.countBlockingForClose(tx, day.serviceDate);
  if (preparing > 0) throw new PreparingOrdersRemainError(preparing);

  // (b)
  const cancelled = await orders.cancelPendingForClose(tx, day.serviceDate);

  // (c)
  const { cashSales, cashRefunds } = await orders.sumCashForClose(
    tx,
    day.serviceDate,
  );
  const expected = expectedCash({
    openingCash: day.openingCash,
    cashSales,
    cashRefunds,
  });

  // (d)
  const [closed] = await tx
    .update(businessDay)
    .set({
      closedAt: sql`now()`,
      closedBy: args.closedBy,
      countedCash: args.countedCash,
      expectedCash: expected,
      cashNote: args.cashNote?.trim() || null,
      phonePurgeAt: sql`now() + interval '7 days'`,
    })
    .where(and(eq(businessDay.id, day.id), isNull(businessDay.closedAt)))
    .returning();
  if (!closed) throw new ConflictError("다른 기기에서 이미 마감했습니다.");

  return {
    day: closed,
    cancelledPending: cancelled.length,
    cashSales,
    cashRefunds,
    expectedCash: expected,
    difference: args.countedCash - expected,
  };
}
