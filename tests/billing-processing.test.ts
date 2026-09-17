/**
 * 결제 이벤트 처리 — 실 DB (5단계 · 2026-09-16).
 *
 * 돈과 접근권이 어긋나지 않는지 본다.
 *   완료 → 이용권 켜짐 · 원장 1줄 · 메일 1건 예약
 *   중복·역순 → 아무것도 더 바뀌지 않음
 *   금액·통화·만료·중복 결제 → **이용권을 켜지 않고** conflict 로 격리
 *   취소 요청 → 이용권 유지 (돈이 돌아간 것이 아니다)
 *   환불 → 접근 종료 + 환불 원장 · 부분 환불은 사람이 판단
 *
 * ⚠️ DATABASE_URL 이 없으면 건너뛴다. 건너뛴 것은 통과가 아니다.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";
import { referenceHash } from "@/lib/billing/service";
import type { SanitizedEvent } from "@/lib/billing/sanitize-event";

loadEnvLocal();
const HAS_DB = hasRealDatabase();

const SLUG = "verify-billing-process";
const EMAIL = "verify-billing-process@example.invalid";
const REFERENCE = "bb_process_reference_0001";
const MERCHANT = "mu_process_0001";
const AMOUNT = 19900;
const PERIOD_START = "2026-09-20T00:00:00+09:00";
const PERIOD_END = "2026-09-23T06:00:00+09:00";

let seq = 0;
const eventId = (prefix: string) => `evt_process_${prefix}_${(seq += 1)}`;

function event(partial: Partial<SanitizedEvent> & { type: string; occurredAt: string }): SanitizedEvent {
  return {
    eventId: eventId(partial.type.replace(/\W/g, "_")),
    version: "2026-04-30",
    merchantUid: MERCHANT,
    sellerReference: null,
    contentId: "test_content_0001",
    options: [{ optionId: "test_option_0001", quantity: 1 }],
    currency: "KRW",
    finalAmount: AMOUNT,
    originalAmount: AMOUNT,
    couponDiscountAmount: 0,
    optionDiscountAmount: 0,
    refund: null,
    cancelRequested: false,
    ...partial,
  } as SanitizedEvent;
}

const completed = (over: Partial<SanitizedEvent> = {}) =>
  event({ type: "payment.completed", occurredAt: "2026-09-19T10:00:00.000Z", sellerReference: REFERENCE, ...over });

describe.skipIf(!HAS_DB)("결제 이벤트 처리 — 실 DB", () => {
  async function cleanup(): Promise<void> {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM webhook_event WHERE event_id LIKE 'evt_process_%'`);
      await tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`);
    });
  }

  /** 부스 · owner · 열린 결제 의도 1건 */
  async function seed(overrides: {
    expiresAt?: string;
    expectedContentId?: string | null;
    expectedOptionId?: string | null;
    maxCouponDiscount?: number;
  } = {}): Promise<{ boothId: string; accountId: string }> {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    return withSystem(async (tx) => {
      const booths = (await tx.execute(
        sql`INSERT INTO booth (name, slug) VALUES ('처리검증부스', ${SLUG}) RETURNING id`,
      )) as unknown as { id: string }[];
      const boothId = booths[0]!.id;
      const accounts = (await tx.execute(sql`
        INSERT INTO account (booth_id, name, email, password_hash, role)
        VALUES (${boothId}, '처리검증', ${EMAIL}, 'x', 'owner') RETURNING id
      `)) as unknown as { id: string }[];
      const accountId = accounts[0]!.id;
      await tx.execute(sql`
        INSERT INTO billing_checkout
          (booth_id, account_id, plan_key, expected_amount, expected_content_id, expected_option_id,
           max_coupon_discount, currency, festival_start,
           period_start, period_end, reference_hash, expires_at)
        VALUES (${boothId}, ${accountId}, 'festival', ${AMOUNT},
                ${overrides.expectedContentId === undefined ? "test_content_0001" : overrides.expectedContentId},
                ${overrides.expectedOptionId === undefined ? "test_option_0001" : overrides.expectedOptionId},
                ${overrides.maxCouponDiscount ?? 0}, 'KRW', DATE '2026-09-20',
                ${PERIOD_START}::timestamptz, ${PERIOD_END}::timestamptz, ${referenceHash(REFERENCE)},
                ${overrides.expiresAt ?? "2026-09-20T00:00:00+09:00"}::timestamptz)
      `);
      return { boothId, accountId };
    });
  }

  /** service 를 직접 부른다 — 저장·잠금·상태 전이만 본다 (수신은 4단계 테스트가 본다) */
  async function apply(e: SanitizedEvent) {
    const { withSystem } = await import("@/lib/db/tx");
    const { applyGrobleEvent } = await import("@/lib/billing/service");
    return withSystem((tx) => applyGrobleEvent(tx, e));
  }

  async function state() {
    const { withSystem } = await import("@/lib/db/tx");
    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT
          (SELECT status FROM billing_checkout WHERE reference_hash = ${referenceHash(REFERENCE)}) AS checkout_status,
          (SELECT refund_requested_at IS NOT NULL FROM billing_checkout WHERE reference_hash = ${referenceHash(REFERENCE)}) AS refund_requested,
          (SELECT count(*)::int FROM subscription WHERE provider_ref = ${MERCHANT}) AS subs,
          (SELECT status FROM subscription WHERE provider_ref = ${MERCHANT} LIMIT 1) AS sub_status,
          (SELECT count(*)::int FROM billing_transaction WHERE merchant_uid = ${MERCHANT}) AS txns,
          (SELECT count(*)::int FROM billing_transaction WHERE merchant_uid = ${MERCHANT} AND kind = 'refund') AS refunds,
          (SELECT original_amount FROM billing_transaction WHERE merchant_uid = ${MERCHANT} AND kind = 'payment' LIMIT 1) AS original_amount,
          (SELECT coupon_discount_amount FROM billing_transaction WHERE merchant_uid = ${MERCHANT} AND kind = 'payment' LIMIT 1) AS coupon_discount,
          (SELECT amount FROM billing_transaction WHERE merchant_uid = ${MERCHANT} AND kind = 'payment' LIMIT 1) AS paid_amount,
          (SELECT count(*)::int FROM email_outbox WHERE dedupe_key LIKE ${`${MERCHANT}%`}) AS mails
      `),
    )) as unknown as {
      checkout_status: string; refund_requested: boolean; subs: number; sub_status: string | null;
      txns: number; refunds: number; original_amount: number | null; coupon_discount: number | null;
      paid_amount: number | null; mails: number;
    }[];
    return rows[0]!;
  }

  beforeEach(async () => { await seed(); });

  afterAll(cleanup);

  it("결제 완료 — 이용권과 원장을 남기고 구매자 메일은 만들지 않는다", async () => {
    expect(await apply(completed())).toEqual({ result: "applied", detail: "activated" });
    const after = await state();
    expect(after.checkout_status).toBe("completed");
    expect(after.subs).toBe(1);
    expect(after.sub_status).toBe("active");
    expect(after.txns).toBe(1);
    expect(after.mails).toBe(0);
  });

  it("같은 결제가 두 번 와도 이용권·원장이 늘지 않는다", async () => {
    const first = completed();
    await apply(first);
    expect(await apply(first)).toEqual({ result: "ignored", detail: "already_completed" });
    // 이벤트 id 만 다른 같은 결제(그로블 재전송)도 마찬가지다
    expect(await apply(completed())).toEqual({ result: "ignored", detail: "already_completed" });
    const after = await state();
    expect([after.subs, after.txns, after.mails]).toEqual([1, 1, 0]);
  });

  it("할인 산식과 다른 금액은 이용권을 켜지 않고 conflict 로 격리한다", async () => {
    expect(await apply(completed({ finalAmount: 100 }))).toEqual({ result: "conflict", code: "DISCOUNT_MISMATCH" });
    const after = await state();
    expect(after.checkout_status).toBe("conflict");
    expect([after.subs, after.txns, after.mails]).toEqual([0, 0, 0]);
  });

  it("비율·정액 쿠폰을 동일한 원화 산식으로 적용하고 원장을 분리한다", async () => {
    await seed({ maxCouponDiscount: 5970 });
    expect(await apply(completed({ couponDiscountAmount: 5970, finalAmount: 13930 })))
      .toEqual({ result: "applied", detail: "activated" });
    const after = await state();
    expect([after.original_amount, after.coupon_discount, after.paid_amount]).toEqual([19900, 5970, 13930]);

    await seed({ maxCouponDiscount: 5000 });
    expect(await apply(completed({ couponDiscountAmount: 5000, finalAmount: 14900 })))
      .toEqual({ result: "applied", detail: "activated" });
    expect((await state()).paid_amount).toBe(14900);
  });

  it("100% 쿠폰은 상한이 정가일 때만 0원 이용권을 연다", async () => {
    await seed({ maxCouponDiscount: AMOUNT });
    expect(await apply(completed({ couponDiscountAmount: AMOUNT, finalAmount: 0 })))
      .toEqual({ result: "applied", detail: "activated" });
    expect((await state()).paid_amount).toBe(0);
  });

  it("쿠폰 금지·상한 초과는 COUPON_NOT_ALLOWED 로 격리한다", async () => {
    expect(await apply(completed({ couponDiscountAmount: 1, finalAmount: AMOUNT - 1 })))
      .toEqual({ result: "conflict", code: "COUPON_NOT_ALLOWED" });
    await seed({ maxCouponDiscount: 5000 });
    expect(await apply(completed({ couponDiscountAmount: 5001, finalAmount: 14899 })))
      .toEqual({ result: "conflict", code: "COUPON_NOT_ALLOWED" });
  });

  it("정가·옵션 할인·필수 금액 필드 위조를 구분해 격리한다", async () => {
    await seed({ maxCouponDiscount: 5000 });
    expect(await apply(completed({ originalAmount: 34900 })))
      .toEqual({ result: "conflict", code: "ORIGINAL_AMOUNT_MISMATCH" });
    await seed({ maxCouponDiscount: 5000 });
    expect(await apply(completed({ couponDiscountAmount: 5000, optionDiscountAmount: 1, finalAmount: 14899 })))
      .toEqual({ result: "conflict", code: "DISCOUNT_MISMATCH" });
    await seed({ maxCouponDiscount: 5000 });
    expect(await apply(completed({ couponDiscountAmount: 5000, optionDiscountAmount: null, finalAmount: 14900 })))
      .toEqual({ result: "conflict", code: "DISCOUNT_MISMATCH" });
  });

  it("다른 상품·옵션·수량을 각각 격리한다", async () => {
    expect(await apply(completed({ contentId: "other_content" })))
      .toEqual({ result: "conflict", code: "PRODUCT_MISMATCH" });
    await seed();
    expect(await apply(completed({ options: [{ optionId: "other_option", quantity: 1 }] })))
      .toEqual({ result: "conflict", code: "OPTION_MISMATCH" });
    await seed();
    expect(await apply(completed({ options: [{ optionId: "test_option_0001", quantity: 2 }] })))
      .toEqual({ result: "conflict", code: "OPTION_MISMATCH" });
    await seed();
    expect(await apply(completed({ options: [{ optionId: "test_option_0001", quantity: null }] })))
      .toEqual({ result: "conflict", code: "OPTION_MISMATCH" });
  });

  it("옵션이 없는 checkout 은 빈 옵션 배열만 허용한다", async () => {
    await seed({ expectedOptionId: null });
    expect(await apply(completed({ options: [] }))).toEqual({ result: "applied", detail: "activated" });
    await seed({ expectedOptionId: null });
    expect(await apply(completed())).toEqual({ result: "conflict", code: "OPTION_MISMATCH" });
  });

  it("0020 이전 checkout 은 상품 스냅숏이 없어도 정상가 결제만 호환 처리한다", async () => {
    await seed({ expectedContentId: null, expectedOptionId: null });
    expect(await apply(completed())).toEqual({ result: "applied", detail: "activated" });
    await seed({ expectedContentId: null, expectedOptionId: null });
    expect(await apply(completed({ finalAmount: 100 })))
      .toEqual({ result: "conflict", code: "AMOUNT_MISMATCH" });
  });

  it("통화가 다르면 conflict", async () => {
    expect(await apply(completed({ currency: "USD" }))).toEqual({ result: "conflict", code: "CURRENCY_MISMATCH" });
    expect((await state()).subs).toBe(0);
  });

  it("만료된 결제 의도로 들어온 완료는 conflict", async () => {
    await seed({ expiresAt: "2026-09-19T09:00:00.000Z" });
    expect(await apply(completed())).toEqual({ result: "conflict", code: "CHECKOUT_EXPIRED" });
    expect((await state()).subs).toBe(0);
  });

  it("같은 참조값에 다른 결제가 또 오면 ALREADY_PAID conflict (이중 결제)", async () => {
    await apply(completed());
    expect(await apply(completed({ merchantUid: "mu_process_other" })))
      .toEqual({ result: "conflict", code: "ALREADY_PAID" });
  });

  it("참조값이 없거나 우리 것이 아니면 재시도로 남긴다 (웹훅이 먼저 왔을 수 있다)", async () => {
    expect(await apply(completed({ sellerReference: null }))).toEqual({ result: "retry", code: "UNKNOWN_REFERENCE" });
    expect(await apply(completed({ sellerReference: "bb_unknown_reference" })))
      .toEqual({ result: "retry", code: "UNKNOWN_REFERENCE" });
    expect((await state()).subs).toBe(0);
  });

  it("취소 요청은 이용권을 끊지 않는다 — 돈이 돌아간 것이 아니다", async () => {
    await apply(completed());
    const outcome = await apply(event({ type: "payment.cancel_requested", occurredAt: "2026-09-19T11:00:00.000Z", cancelRequested: true }));
    expect(outcome).toEqual({ result: "applied", detail: "refund_requested" });
    const after = await state();
    expect(after.refund_requested).toBe(true);
    expect(after.sub_status, "취소 요청만으로 이용권이 끊겼습니다").toBe("active");
    expect(after.checkout_status).toBe("completed");
  });

  it("환불이 확정되면 접근을 끝내고 환불 원장을 남긴다", async () => {
    await apply(completed());
    const outcome = await apply(event({
      type: "payment.refunded",
      occurredAt: "2026-09-19T12:00:00.000Z",
      refund: { amount: AMOUNT, currency: "KRW", partialRefund: false },
    }));
    expect(outcome).toEqual({ result: "applied", detail: "refunded" });
    const after = await state();
    expect(after.sub_status).toBe("cancelled");
    expect(after.checkout_status).toBe("refunded");
    expect(after.refunds).toBe(1);
    expect(after.mails).toBe(0);
  });

  it("같은 환불이 두 번 와도 원장은 한 줄이다", async () => {
    await apply(completed());
    const refundEvent = event({
      type: "payment.refunded",
      occurredAt: "2026-09-19T12:00:00.000Z",
      refund: { amount: AMOUNT, currency: "KRW", partialRefund: false },
    });
    await apply(refundEvent);
    expect(await apply(refundEvent)).toEqual({ result: "ignored", detail: "already_refunded" });
    expect((await state()).refunds).toBe(1);
  });

  it("부분 환불은 금액만 남기고 접근권은 사람이 판단한다", async () => {
    await apply(completed());
    const outcome = await apply(event({
      type: "payment.refunded",
      occurredAt: "2026-09-19T12:30:00.000Z",
      refund: { amount: 5000, currency: "KRW", partialRefund: true },
    }));
    expect(outcome).toEqual({ result: "applied", detail: "partial_refund_recorded" });
    const after = await state();
    expect(after.sub_status, "부분 환불로 이용권이 자동으로 끊겼습니다").toBe("active");
    expect(after.refunds).toBe(1);
  });

  it("환불보다 늦게 도착한 옛 취소 요청은 최신 상태를 되돌리지 않는다", async () => {
    await apply(completed());
    await apply(event({
      type: "payment.refunded",
      occurredAt: "2026-09-19T12:00:00.000Z",
      refund: { amount: AMOUNT, currency: "KRW", partialRefund: false },
    }));
    const stale = await apply(event({ type: "payment.cancel_requested", occurredAt: "2026-09-19T11:00:00.000Z" }));
    expect(stale).toEqual({ result: "ignored", detail: "stale_event" });
    expect((await state()).checkout_status).toBe("refunded");
  });

  it("정기결제 등 범위 밖 이벤트는 상태를 바꾸지 않는다", async () => {
    expect(await apply(event({ type: "subscription_payment.completed", occurredAt: "2026-09-19T10:00:00.000Z" })))
      .toEqual({ result: "ignored", detail: "unsupported_type" });
    expect((await state()).subs).toBe(0);
  });
});

describe.skipIf(!HAS_DB)("저장된 이벤트를 집어 처리한다 (수신 → 처리)", () => {
  async function cleanup(): Promise<void> {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM webhook_event WHERE event_id LIKE 'evt_queue_%'`);
      await tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`);
    });
  }

  afterAll(cleanup);

  it("대기 중인 이벤트를 처리하고 처리 표시를 남긴다 · 이을 곳이 없으면 재시도로 미뤄 둔다", async () => {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    const { webhooks } = await import("@/lib/db/repo");
    const { processPendingEvents } = await import("@/lib/billing/process-event");

    const stored = await withSystem(async (tx) => {
      const booths = (await tx.execute(
        sql`INSERT INTO booth (name, slug) VALUES ('처리큐검증', ${SLUG}) RETURNING id`,
      )) as unknown as { id: string }[];
      const boothId = booths[0]!.id;
      const accounts = (await tx.execute(sql`
        INSERT INTO account (booth_id, name, email, password_hash, role)
        VALUES (${boothId}, '큐검증', ${EMAIL}, 'x', 'owner') RETURNING id
      `)) as unknown as { id: string }[];
      await tx.execute(sql`
        INSERT INTO billing_checkout
          (booth_id, account_id, plan_key, expected_amount, currency, festival_start,
           period_start, period_end, reference_hash, expires_at)
        VALUES (${boothId}, ${accounts[0]!.id}, 'festival', ${AMOUNT}, 'KRW', DATE '2026-09-20',
                ${PERIOD_START}::timestamptz, ${PERIOD_END}::timestamptz, ${referenceHash(REFERENCE)},
                ${"2026-09-20T00:00:00+09:00"}::timestamptz)
      `);
      const good = completed({ eventId: "evt_queue_good" } as Partial<SanitizedEvent>);
      const orphan = completed({ eventId: "evt_queue_orphan", sellerReference: "bb_no_such_reference" } as Partial<SanitizedEvent>);
      const rowIds: Record<string, string> = {};
      for (const e of [good, orphan]) {
        const rowId = await webhooks.record(tx, {
          provider: "groble", eventId: e.eventId, eventType: e.type, payload: e,
          signatureOk: true, eventVersion: e.version, occurredAt: e.occurredAt,
        });
        rowIds[e.eventId] = rowId!;
      }
      return { good: good.eventId, orphan: orphan.eventId, rowIds };
    });

    // 다른 테스트 파일이 같은 DB 에 이벤트를 남길 수 있어 최소치로 본다. 행 단위 확인이 본론이다.
    const summary = await processPendingEvents(20);
    expect(summary.claimed).toBeGreaterThanOrEqual(2);
    expect(summary.applied).toBeGreaterThanOrEqual(1);
    expect(summary.retries).toBeGreaterThanOrEqual(1);

    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT event_id, processed_at IS NOT NULL AS done, error_code, next_attempt_at IS NOT NULL AS scheduled
        FROM webhook_event WHERE event_id IN (${stored.good}, ${stored.orphan}) ORDER BY event_id
      `),
    )) as unknown as { event_id: string; done: boolean; error_code: string | null; scheduled: boolean }[];
    const good = rows.find((row) => row.event_id === stored.good);
    const orphan = rows.find((row) => row.event_id === stored.orphan);
    expect(good?.done).toBe(true);
    expect(good?.error_code).toBeNull();
    expect(orphan?.done, "이을 곳이 없는 이벤트를 처리 완료로 표시했습니다").toBe(false);
    expect(orphan?.error_code).toBe("UNKNOWN_REFERENCE");
    expect(orphan?.scheduled, "다시 시도할 시각이 잡히지 않았습니다").toBe(true);

    // 이미 처리한 건은 다시 집지 않고, 미뤄 둔 건도 시간이 되기 전까지는 조용하다
    expect((await processPendingEvents(1, stored.rowIds[stored.good])).claimed).toBe(0);
    expect((await processPendingEvents(1, stored.rowIds[stored.orphan])).claimed).toBe(0);
  });

  it("하루 동안 이을 결제를 찾지 못한 이벤트는 재시도를 멈추고 UNMATCHED 로 닫는다", async () => {
    const { withSystem } = await import("@/lib/db/tx");
    const { webhooks } = await import("@/lib/db/repo");
    const { processPendingEvents } = await import("@/lib/billing/process-event");

    const fresh = completed({ eventId: "evt_queue_unmatched_fresh", sellerReference: "bb_no_such_reference_2" } as Partial<SanitizedEvent>);
    const stale = completed({ eventId: "evt_queue_unmatched_stale", sellerReference: null } as Partial<SanitizedEvent>);
    const rowIds = await withSystem(async (tx) => {
      const ids: string[] = [];
      for (const e of [fresh, stale]) {
        ids.push((await webhooks.record(tx, {
          provider: "groble", eventId: e.eventId, eventType: e.type, payload: e,
          signatureOk: true, eventVersion: e.version, occurredAt: e.occurredAt,
        }))!);
      }
      // 그로블 테스트 웹훅처럼 25시간 전에 받아 두고 그동안 재시도만 했던 건
      await tx.execute(sql`UPDATE webhook_event SET received_at = now() - interval '25 hours', attempts = 12 WHERE id = ${ids[1]!}`);
      return ids;
    });

    expect(await processPendingEvents(1, rowIds[0])).toMatchObject({ claimed: 1, retries: 1, unmatched: 0 });
    expect(await processPendingEvents(1, rowIds[1])).toMatchObject({ claimed: 1, retries: 0, unmatched: 1 });

    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT event_id, processed_at IS NOT NULL AS done, error_code, next_attempt_at IS NULL AS unscheduled
        FROM webhook_event WHERE id IN (${rowIds[0]!}, ${rowIds[1]!})
      `),
    )) as unknown as { event_id: string; done: boolean; error_code: string; unscheduled: boolean }[];
    const freshRow = rows.find((row) => row.event_id === fresh.eventId);
    const staleRow = rows.find((row) => row.event_id === stale.eventId);
    expect(freshRow?.done, "받은 지 하루가 안 된 건을 벌써 닫았습니다").toBe(false);
    expect(staleRow?.done).toBe(true);
    expect(staleRow?.error_code).toBe("UNMATCHED_REFERENCE");
    expect(staleRow?.unscheduled).toBe(true);
    // 닫은 건은 다시 집지 않는다 — 더 이상 매시간 돌지 않는다
    expect((await processPendingEvents(1, rowIds[1])).claimed).toBe(0);

    const { billingHealth } = await import("@/lib/admin/data");
    const health = await withSystem((tx) => billingHealth(tx));
    expect(health.unmatched).toBeGreaterThanOrEqual(1);
  });
});

// 커넥션은 파일의 모든 describe 가 끝난 뒤 한 번만 닫는다.
afterAll(async () => {
  if (!HAS_DB) return;
  const { getSqlClient } = await import("@/lib/db/client");
  await getSqlClient().end({ timeout: 5 });
});
