import "server-only";

import { boothContext, type ResolvedSession } from "@/lib/auth";
import { billing, booth } from "@/lib/db/repo";
import { withBooth } from "@/lib/db/tx";
import { latestSubscription, resolveEntitlement } from "@/lib/subscription";

/**
 * 결제 복귀·내 이용권 화면이 읽는 **한 가지 진실**.
 *
 * URL 파라미터(`?success=1` 같은 것)는 보지 않는다. 결제가 됐는지는 **우리 DB 가 안다**.
 * 그래서 화면은 저장된 결제 시도와 이용권만 읽는다. → 그로블 폴더 02 §9
 */
export type BillingView =
  /** 결제를 시작한 적이 없다 */
  | "none"
  /** 결제창으로 갔고 아직 결과를 모른다 */
  | "pending"
  /** 확인이 평소보다 늦다 (10분 넘게 대기) */
  | "delayed"
  /** 결제 확인 · 이용권 활성 */
  | "active"
  /** 결제 시도가 만료됐다 */
  | "expired"
  /** 금액·상품이 달라 자동 처리하지 않았다 */
  | "conflict"
  /** 환불 요청을 받았고 결과를 기다린다 */
  | "refund_pending"
  /** 환불이 끝났다 */
  | "refunded";

export type BillingOverview = {
  boothName: string;
  view: BillingView;
  /** 문의할 때 쓰는 짧은 요청번호. 결제 시도 id 의 앞 8자 — 그 자체로는 아무것도 열지 못한다. */
  requestCode: string | null;
  planKey: string | null;
  amount: number | null;
  periodStart: string | null;
  periodEnd: string | null;
  subscription: { plan: string; status: string; periodStart: Date; periodEnd: Date; provider: string } | null;
  transactions: {
    id: string;
    kind: "payment" | "refund";
    amount: number;
    originalAmount: number | null;
    couponDiscountAmount: number | null;
    optionDiscountAmount: number | null;
    currency: string;
    occurredAt: string;
  }[];
};

/** 이보다 오래 기다리면 "확인 지연" 으로 보여 준다. 그로블 재시도 간격(1분)보다 넉넉히. */
const DELAYED_AFTER_MS = 10 * 60 * 1000;

export async function billingOverview(session: ResolvedSession, now = Date.now()): Promise<BillingOverview> {
  const data = await withBooth(boothContext(session), async (tx) => ({
    booth: await booth.current(tx),
    checkout: await billing.latestCheckout(tx),
    subscription: await latestSubscription(tx),
    transactions: await billing.recentTransactions(tx),
  }));

  const checkout = data.checkout;
  const entitlement = data.subscription
    ? resolveEntitlement({
        isDemo: false,
        demoExpiresAt: null,
        subscription: {
          status: data.subscription.status,
          periodStart: data.subscription.periodStart,
          periodEnd: data.subscription.periodEnd,
          graceUntil: null,
        },
      }, new Date(now))
    : "none";

  return {
    boothName: data.booth?.name ?? "부스",
    view: decide(checkout, entitlement, now),
    requestCode: checkout ? checkout.id.slice(0, 8) : null,
    planKey: checkout?.plan_key ?? null,
    amount: checkout?.expected_amount ?? null,
    periodStart: checkout?.period_start ?? null,
    periodEnd: checkout?.period_end ?? null,
    subscription: data.subscription
      ? {
          plan: data.subscription.plan,
          status: data.subscription.status,
          periodStart: data.subscription.periodStart,
          periodEnd: data.subscription.periodEnd,
          provider: data.subscription.provider,
        }
      : null,
    transactions: data.transactions.map((row) => ({
      id: row.id,
      kind: row.kind,
      amount: row.amount,
      originalAmount: row.original_amount,
      couponDiscountAmount: row.coupon_discount_amount,
      optionDiscountAmount: row.option_discount_amount,
      currency: row.currency,
      occurredAt: row.occurred_at,
    })),
  };
}

function decide(
  checkout: { status: string; refund_requested_at: string | null; expires_at: string; created_at: string } | null,
  entitlement: string,
  now: number,
): BillingView {
  if (!checkout) return entitlement === "active" || entitlement === "scheduled" ? "active" : "none";
  switch (checkout.status) {
    case "completed":
      // 환불 요청을 받았어도 돈이 돌아가기 전까지는 이용권이 살아 있다.
      return checkout.refund_requested_at ? "refund_pending" : "active";
    case "refunded":
      return "refunded";
    case "conflict":
      return "conflict";
    case "expired":
    case "cancelled":
    case "failed":
      return "expired";
    default: {
      // created · opened — 아직 결과를 모른다
      if (Date.parse(checkout.expires_at) < now) return "expired";
      return now - Date.parse(checkout.created_at) > DELAYED_AFTER_MS ? "delayed" : "pending";
    }
  }
}
