/**
 * 결제 원장 저장소 — 결제 처리(system)만 쓴다. (0016 · 2026-09-16)
 *
 * 규칙
 *  - 상태를 바꾸기 전에 **행을 잠근다**(FOR UPDATE). 같은 결제에 두 이벤트가 동시에 들어와도 한 번만 반영된다
 *  - 거래 원장은 덧붙이기만 한다. 같은 공급자 이벤트는 유니크 인덱스가 막는다
 *  - 여기서는 판단하지 않는다. 무엇을 바꿀지는 lib/billing/service.ts 가 정한다
 */
import { sql } from "drizzle-orm";
import type { Tx } from "../tx";

export type CheckoutRow = {
  id: string;
  booth_id: string;
  account_id: string;
  plan_key: string;
  expected_amount: number;
  expected_content_id: string | null;
  expected_option_id: string | null;
  max_coupon_discount: number;
  currency: string;
  /** 시각은 드라이버가 문자열로 돌려준다 (raw SQL). 비교는 Date.parse 로 한다. */
  period_start: string;
  period_end: string;
  status: string;
  merchant_uid: string | null;
  last_event_at: string | null;
  expires_at: string;
};

const CHECKOUT_COLUMNS = sql`id, booth_id, account_id, plan_key, expected_amount,
  expected_content_id, expected_option_id, max_coupon_discount, currency,
  period_start, period_end, status, merchant_uid, last_event_at, expires_at`;

/** 참조값 해시로 결제 의도를 찾아 잠근다. 완료 이벤트가 쓰는 길이다. */
export async function lockCheckoutByReference(tx: Tx, referenceHash: string): Promise<CheckoutRow | null> {
  const rows = await tx.execute(sql`
    SELECT ${CHECKOUT_COLUMNS} FROM billing_checkout WHERE reference_hash = ${referenceHash} FOR UPDATE
  `);
  return (rows as unknown as CheckoutRow[])[0] ?? null;
}

/** merchantUid 로 찾는다. 취소·환불 이벤트에는 참조값이 없다 (03-pricing §5.4 규칙 6). */
export async function lockCheckoutByMerchantUid(tx: Tx, merchantUid: string): Promise<CheckoutRow | null> {
  const rows = await tx.execute(sql`
    SELECT ${CHECKOUT_COLUMNS} FROM billing_checkout WHERE merchant_uid = ${merchantUid} FOR UPDATE
  `);
  return (rows as unknown as CheckoutRow[])[0] ?? null;
}

export async function updateCheckout(tx: Tx, id: string, patch: {
  status?: string;
  merchantUid?: string | null;
  lastEventAt?: string | null;
  refundRequestedAt?: string | null;
}): Promise<void> {
  await tx.execute(sql`
    UPDATE billing_checkout SET
      status = COALESCE(${patch.status ?? null}, status),
      merchant_uid = COALESCE(${patch.merchantUid ?? null}, merchant_uid),
      last_event_at = COALESCE(${patch.lastEventAt ?? null}::timestamptz, last_event_at),
      refund_requested_at = COALESCE(${patch.refundRequestedAt ?? null}::timestamptz, refund_requested_at),
      updated_at = now()
    WHERE id = ${id}
  `);
}

/** 거래 한 줄. 이미 같은 이벤트가 있으면 아무것도 하지 않는다. */
export async function recordTransaction(tx: Tx, e: {
  boothId: string;
  checkoutId: string | null;
  subscriptionId: string | null;
  providerEventId: string;
  merchantUid: string;
  kind: "payment" | "refund";
  amount: number;
  originalAmount?: number | null;
  couponDiscountAmount?: number | null;
  optionDiscountAmount?: number | null;
  currency: string;
  occurredAt: string;
}): Promise<boolean> {
  const rows = await tx.execute(sql`
    INSERT INTO billing_transaction
      (booth_id, checkout_id, subscription_id, provider_event_id, merchant_uid, kind, amount,
       original_amount, coupon_discount_amount, option_discount_amount, currency, occurred_at)
    VALUES (${e.boothId}, ${e.checkoutId}, ${e.subscriptionId}, ${e.providerEventId}, ${e.merchantUid},
            ${e.kind}, ${e.amount}, ${e.originalAmount ?? null}, ${e.couponDiscountAmount ?? null},
            ${e.optionDiscountAmount ?? null}, ${e.currency}, ${e.occurredAt}::timestamptz)
    ON CONFLICT (provider, provider_event_id) DO NOTHING
    RETURNING id
  `);
  return (rows as unknown as unknown[]).length > 0;
}

/** 이용권을 켠다. 같은 결제로 두 번 들어와도 한 건만 남는다 (provider_ref = merchantUid). */
export async function activateSubscription(tx: Tx, e: {
  boothId: string;
  plan: string;
  periodStart: string;
  periodEnd: string;
  merchantUid: string;
  occurredAt: string;
}): Promise<string> {
  const existing = await tx.execute(sql`
    SELECT id FROM subscription WHERE booth_id = ${e.boothId} AND provider = 'groble'
      AND provider_ref = ${e.merchantUid} FOR UPDATE
  `);
  const found = (existing as unknown as { id: string }[])[0];
  if (found) return found.id;
  const rows = await tx.execute(sql`
    INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider, provider_ref, last_event_at)
    VALUES (${e.boothId}, ${e.plan}, 'active', ${e.periodStart}::timestamptz, ${e.periodEnd}::timestamptz,
            'groble', ${e.merchantUid}, ${e.occurredAt}::timestamptz)
    RETURNING id
  `);
  return (rows as unknown as { id: string }[])[0]!.id;
}

/** 환불이 확정되면 접근을 끝낸다. 더 새로운 사건만 반영한다. */
export async function cancelSubscription(tx: Tx, e: {
  boothId: string;
  merchantUid: string;
  occurredAt: string;
}): Promise<string | null> {
  const rows = await tx.execute(sql`
    UPDATE subscription SET status = 'cancelled', period_end = LEAST(period_end, now()),
      last_event_at = ${e.occurredAt}::timestamptz, updated_at = now()
    WHERE booth_id = ${e.boothId} AND provider = 'groble' AND provider_ref = ${e.merchantUid}
      AND (last_event_at IS NULL OR last_event_at <= ${e.occurredAt}::timestamptz)
    RETURNING id
  `);
  return (rows as unknown as { id: string }[])[0]?.id ?? null;
}

/** 거래성 메일 예약. 같은 사건에 두 번 넣지 않는다. */
export async function queueEmail(tx: Tx, e: {
  boothId: string | null;
  accountId: string;
  template: string;
  dedupeKey: string;
  payload?: Record<string, string | number | boolean | null>;
}): Promise<boolean> {
  const rows = await tx.execute(sql`
    INSERT INTO email_outbox (booth_id, account_id, template, dedupe_key, payload)
    VALUES (${e.boothId}, ${e.accountId}, ${e.template}, ${e.dedupeKey}, ${JSON.stringify(e.payload ?? {})}::jsonb)
    ON CONFLICT (template, dedupe_key) DO NOTHING
    RETURNING id
  `);
  return (rows as unknown as unknown[]).length > 0;
}

/* ── 웹훅 이벤트 처리 상태 ─────────────────────────────────── */

export type PendingEvent = {
  id: string;
  event_id: string;
  event_type: string;
  occurred_at: string | null;
  payload: unknown;
  attempts: number;
  /** 처음 받은 뒤 UNMATCHED_AFTER 가 지났다 — 더 기다려도 이을 결제가 생기지 않는다고 본다 */
  expired: boolean;
};

/** 결제와 잇지 못한 이벤트를 다시 시도하는 기간. 결제 의도 TTL(60분)보다 충분히 길다. */
export const UNMATCHED_AFTER = sql`interval '24 hours'`;

/** 처리할 이벤트를 하나 집어 잠근다. 다른 실행과 겹치지 않게 SKIP LOCKED 를 쓴다. */
export async function claimPendingEvent(tx: Tx, eventRowId?: string): Promise<PendingEvent | null> {
  const rows = await tx.execute(sql`
    SELECT id, event_id, event_type, occurred_at, payload, attempts,
           received_at < now() - ${UNMATCHED_AFTER} AS expired
    FROM webhook_event
    WHERE processed_at IS NULL AND signature_ok = true
      AND (next_attempt_at IS NULL OR next_attempt_at <= now())
      ${eventRowId ? sql`AND id = ${eventRowId}` : sql``}
    ORDER BY occurred_at ASC NULLS LAST, received_at ASC
    LIMIT 1 FOR UPDATE SKIP LOCKED
  `);
  return (rows as unknown as PendingEvent[])[0] ?? null;
}

export async function markEventProcessed(tx: Tx, id: string, errorCode: string | null = null): Promise<void> {
  await tx.execute(sql`
    UPDATE webhook_event SET processed_at = now(), attempts = attempts + 1, error_code = ${errorCode},
      next_attempt_at = NULL
    WHERE id = ${id}
  `);
}

/** 다시 시도한다. 시도할수록 간격을 벌린다(1분 → 최대 1시간). */
export async function markEventRetry(tx: Tx, id: string, errorCode: string): Promise<void> {
  await tx.execute(sql`
    UPDATE webhook_event SET attempts = attempts + 1, error_code = ${errorCode},
      next_attempt_at = now() + LEAST(interval '1 hour', interval '1 minute' * power(3, LEAST(attempts, 4)))
    WHERE id = ${id}
  `);
}

/* ── 결제 시작 (owner 문맥) ─────────────────────────────────── */

/** 지금 부스의 이용권 판정 재료. withBooth 안에서만 부른다 — RLS 가 현재 부스만 준다. */
export async function currentEntitlement(tx: Tx): Promise<{
  isDemo: boolean;
  demoExpiresAt: Date | null;
  subscription: { status: "active" | "grace" | "expired" | "cancelled"; periodStart: Date; periodEnd: Date; graceUntil: Date | null } | null;
}> {
  const boothRows = await tx.execute(sql`SELECT is_demo, demo_expires_at FROM booth LIMIT 1`);
  const info = (boothRows as unknown as { is_demo: boolean; demo_expires_at: string | null }[])[0];
  const subRows = await tx.execute(sql`
    SELECT status::text AS status, period_start, period_end, grace_until FROM subscription ORDER BY created_at DESC LIMIT 1
  `);
  const sub = (subRows as unknown as { status: string; period_start: string; period_end: string; grace_until: string | null }[])[0];
  return {
    isDemo: Boolean(info?.is_demo),
    demoExpiresAt: info?.demo_expires_at ? new Date(info.demo_expires_at) : null,
    subscription: sub
      ? {
          status: sub.status as "active" | "grace" | "expired" | "cancelled",
          periodStart: new Date(sub.period_start),
          periodEnd: new Date(sub.period_end),
          graceUntil: sub.grace_until ? new Date(sub.grace_until) : null,
        }
      : null,
  };
}

/** 아직 결과를 모르는 결제. 있으면 새 결제를 시작하지 않는다. */
export async function findOpenCheckout(tx: Tx): Promise<{ id: string; expires_at: string } | null> {
  const rows = await tx.execute(sql`
    SELECT id, expires_at FROM billing_checkout
    WHERE status IN ('created', 'opened') ORDER BY created_at DESC LIMIT 1
  `);
  return (rows as unknown as { id: string; expires_at: string }[])[0] ?? null;
}

/** 결제 의도를 만든다. booth_id 는 넣지 않는다 — RLS 컨텍스트의 부스가 곧 이 행의 부스다. */
export async function createCheckout(tx: Tx, e: {
  accountId: string;
  planKey: string;
  expectedAmount: number;
  expectedContentId: string;
  expectedOptionId: string | null;
  maxCouponDiscount: number;
  currency: string;
  festivalStart: string;
  periodStart: string;
  periodEnd: string;
  referenceHash: string;
  expiresAt: string;
}): Promise<{ id: string; expires_at: string }> {
  const rows = await tx.execute(sql`
    INSERT INTO billing_checkout
      (booth_id, account_id, plan_key, expected_amount, expected_content_id, expected_option_id,
       max_coupon_discount, currency, festival_start,
       period_start, period_end, reference_hash, expires_at)
    VALUES (current_setting('app.booth_id', true)::uuid, ${e.accountId}, ${e.planKey}, ${e.expectedAmount},
            ${e.expectedContentId}, ${e.expectedOptionId}, ${e.maxCouponDiscount}, ${e.currency},
            ${e.festivalStart}::date, ${e.periodStart}::timestamptz, ${e.periodEnd}::timestamptz,
            ${e.referenceHash}, ${e.expiresAt}::timestamptz)
    RETURNING id, expires_at
  `);
  return (rows as unknown as { id: string; expires_at: string }[])[0]!;
}

/* ── 화면용 조회 (owner 문맥) ───────────────────────────────── */

export type CheckoutSummary = {
  id: string;
  plan_key: string;
  expected_amount: number;
  currency: string;
  status: string;
  period_start: string;
  period_end: string;
  refund_requested_at: string | null;
  expires_at: string;
  created_at: string;
};

/** 가장 최근 결제 시도 하나. 결제 복귀 화면이 "지금 어떤 상태인가" 를 여기서 읽는다. */
export async function latestCheckout(tx: Tx): Promise<CheckoutSummary | null> {
  const rows = await tx.execute(sql`
    SELECT id, plan_key, expected_amount, currency, status, period_start, period_end,
           refund_requested_at, expires_at, created_at
    FROM billing_checkout ORDER BY created_at DESC LIMIT 1
  `);
  return (rows as unknown as CheckoutSummary[])[0] ?? null;
}

export type TransactionSummary = {
  id: string;
  kind: "payment" | "refund";
  amount: number;
  original_amount: number | null;
  coupon_discount_amount: number | null;
  option_discount_amount: number | null;
  currency: string;
  occurred_at: string;
};

/** 내 이용권 화면의 결제·환불 내역. 금액과 시각만 — 구매자 정보는 애초에 없다. */
export async function recentTransactions(tx: Tx, limit = 20): Promise<TransactionSummary[]> {
  const rows = await tx.execute(sql`
    SELECT id, kind, amount, original_amount, coupon_discount_amount, option_discount_amount,
           currency, occurred_at
    FROM billing_transaction ORDER BY occurred_at DESC LIMIT ${limit}
  `);
  return rows as unknown as TransactionSummary[];
}
