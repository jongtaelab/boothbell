import "server-only";

import { createHash } from "node:crypto";
import { billing } from "@/lib/db/repo";
import type { Tx } from "@/lib/db/tx";
import type { SanitizedEvent } from "./sanitize-event";

/**
 * 결제 이벤트 → 이용권. **돈의 상태와 접근권이 어긋나지 않게** 한 트랜잭션에서 바꾼다.
 *
 * 지키는 것 (03-pricing §5.4 · 그로블 폴더 02 §8)
 *  - 서명이 맞아도 **금액·통화가 결제 의도와 다르면 켜지 않는다** (conflict 로 격리)
 *  - 같은 이벤트가 두 번 와도 원장·이용권이 한 번만 반영된다
 *  - `occurredAt` 이 이미 반영한 사건보다 오래됐으면 상태를 되돌리지 않는다
 *  - 취소 "요청" 은 환불이 아니다. 돈이 돌아간 것은 `payment.refunded` 로만 확정한다
 *  - 결제·환불 메일은 보내지 않는다. 상태는 결제 복귀 화면과 내 이용권에서 확인한다
 */
export type ProcessOutcome =
  | { result: "applied"; detail: string }
  | { result: "ignored"; detail: string }
  | { result: "conflict"; code: ConflictCode }
  | { result: "retry"; code: "UNKNOWN_REFERENCE" | "UNKNOWN_MERCHANT" };

export type ConflictCode =
  | "AMOUNT_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "PRODUCT_MISMATCH"
  | "OPTION_MISMATCH"
  | "ORIGINAL_AMOUNT_MISMATCH"
  | "COUPON_NOT_ALLOWED"
  | "DISCOUNT_MISMATCH"
  | "CHECKOUT_EXPIRED"
  | "ALREADY_PAID";

export const referenceHash = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");

export async function applyGrobleEvent(tx: Tx, event: SanitizedEvent): Promise<ProcessOutcome> {
  switch (event.type) {
    case "payment.completed":
      return completePayment(tx, event);
    case "payment.cancel_requested":
      return requestCancel(tx, event);
    case "payment.refunded":
      return refund(tx, event);
    default:
      // 정기결제 등 이번 범위 밖. 저장은 돼 있으니 나중에 다시 볼 수 있다.
      return { result: "ignored", detail: "unsupported_type" };
  }
}

async function completePayment(tx: Tx, event: SanitizedEvent): Promise<ProcessOutcome> {
  if (!event.sellerReference) return { result: "retry", code: "UNKNOWN_REFERENCE" };
  const checkout = await billing.lockCheckoutByReference(tx, referenceHash(event.sellerReference));
  // 참조값이 우리 것이 아니다 — 형식만 맞고 내용이 틀린 값일 수 있다. 사람이 볼 수 있게 남긴다.
  if (!checkout) return { result: "retry", code: "UNKNOWN_REFERENCE" };

  if (checkout.status === "completed" || checkout.status === "refunded") {
    // 이미 반영했다. merchantUid 가 같으면 중복, 다르면 같은 참조값으로 두 번 결제된 것이다.
    return checkout.merchant_uid === event.merchantUid
      ? { result: "ignored", detail: "already_completed" }
      : conflict(tx, checkout.id, event, "ALREADY_PAID");
  }
  if (event.currency !== checkout.currency) return conflict(tx, checkout.id, event, "CURRENCY_MISMATCH");
  // 0020 이전에 열린 checkout 은 스냅숏이 없다. 이 경우에만 기존 정상가 규칙으로 처리한다.
  if (checkout.expected_content_id === null) {
    if (event.finalAmount !== checkout.expected_amount) {
      return conflict(tx, checkout.id, event, "AMOUNT_MISMATCH");
    }
  } else {
    if (event.contentId !== checkout.expected_content_id) {
      return conflict(tx, checkout.id, event, "PRODUCT_MISMATCH");
    }
    if (!matchesExpectedOption(event, checkout.expected_option_id)) {
      return conflict(tx, checkout.id, event, "OPTION_MISMATCH");
    }
    const priceConflict = validatePricing(event, checkout.expected_amount, checkout.max_coupon_discount);
    if (priceConflict) return conflict(tx, checkout.id, event, priceConflict);
  }
  if (Date.parse(checkout.expires_at) < Date.parse(event.occurredAt)) {
    return conflict(tx, checkout.id, event, "CHECKOUT_EXPIRED");
  }

  const subscriptionId = await billing.activateSubscription(tx, {
    boothId: checkout.booth_id,
    plan: checkout.plan_key,
    periodStart: checkout.period_start,
    periodEnd: checkout.period_end,
    merchantUid: event.merchantUid,
    occurredAt: event.occurredAt,
  });
  await billing.recordTransaction(tx, {
    boothId: checkout.booth_id,
    checkoutId: checkout.id,
    subscriptionId,
    providerEventId: event.eventId,
    merchantUid: event.merchantUid,
    kind: "payment",
    amount: event.finalAmount,
    originalAmount: event.originalAmount ?? checkout.expected_amount,
    couponDiscountAmount: event.couponDiscountAmount ?? 0,
    optionDiscountAmount: event.optionDiscountAmount ?? 0,
    currency: event.currency,
    occurredAt: event.occurredAt,
  });
  await billing.updateCheckout(tx, checkout.id, {
    status: "completed",
    merchantUid: event.merchantUid,
    lastEventAt: event.occurredAt,
  });
  return { result: "applied", detail: "activated" };
}

async function requestCancel(tx: Tx, event: SanitizedEvent): Promise<ProcessOutcome> {
  const checkout = await billing.lockCheckoutByMerchantUid(tx, event.merchantUid);
  if (!checkout) return { result: "retry", code: "UNKNOWN_MERCHANT" };
  if (!isNewer(checkout.last_event_at, event.occurredAt)) {
    return { result: "ignored", detail: "stale_event" };
  }
  // 요청일 뿐이다. 이용권은 그대로 두고 화면에만 "환불 확인 중" 으로 보인다.
  await billing.updateCheckout(tx, checkout.id, {
    refundRequestedAt: event.occurredAt,
    lastEventAt: event.occurredAt,
  });
  return { result: "applied", detail: "refund_requested" };
}

async function refund(tx: Tx, event: SanitizedEvent): Promise<ProcessOutcome> {
  const checkout = await billing.lockCheckoutByMerchantUid(tx, event.merchantUid);
  if (!checkout) return { result: "retry", code: "UNKNOWN_MERCHANT" };

  const amount = event.refund?.amount ?? event.finalAmount;
  const currency = event.refund?.currency ?? event.currency;
  const recorded = await billing.recordTransaction(tx, {
    boothId: checkout.booth_id,
    checkoutId: checkout.id,
    subscriptionId: null,
    providerEventId: event.eventId,
    merchantUid: event.merchantUid,
    kind: "refund",
    amount,
    currency,
    occurredAt: event.occurredAt,
  });
  if (!recorded) return { result: "ignored", detail: "already_refunded" };

  // 부분 환불은 접근권을 자동으로 끊지 않는다. 얼마를 돌려줬는지만 남기고 사람이 판단한다.
  if (event.refund?.partialRefund) {
    await billing.updateCheckout(tx, checkout.id, { lastEventAt: event.occurredAt });
    return { result: "applied", detail: "partial_refund_recorded" };
  }

  await billing.cancelSubscription(tx, {
    boothId: checkout.booth_id,
    merchantUid: event.merchantUid,
    occurredAt: event.occurredAt,
  });
  await billing.updateCheckout(tx, checkout.id, { status: "refunded", lastEventAt: event.occurredAt });
  return { result: "applied", detail: "refunded" };
}

async function conflict(tx: Tx, checkoutId: string, event: SanitizedEvent, code: ConflictCode): Promise<ProcessOutcome> {
  // 돈은 들어왔는데 우리가 기대한 것과 다르다. **이용권을 켜지 않고** 격리한다.
  await billing.updateCheckout(tx, checkoutId, {
    status: "conflict",
    merchantUid: event.merchantUid,
    lastEventAt: event.occurredAt,
  });
  return { result: "conflict", code };
}

function isNewer(lastEventAt: string | null, occurredAt: string): boolean {
  return lastEventAt === null || Date.parse(lastEventAt) <= Date.parse(occurredAt);
}

function matchesExpectedOption(
  event: SanitizedEvent,
  expectedOptionId: string | null,
): boolean {
  const options = event.options ?? event.optionIds?.map((optionId) => ({ optionId, quantity: 1 })) ?? [];
  if (expectedOptionId === null) return options.length === 0;
  return options.length === 1 && options[0]?.optionId === expectedOptionId && options[0].quantity === 1;
}

function validatePricing(
  event: SanitizedEvent,
  expectedAmount: number,
  maxCouponDiscount: number,
): Extract<ConflictCode, "ORIGINAL_AMOUNT_MISMATCH" | "COUPON_NOT_ALLOWED" | "DISCOUNT_MISMATCH"> | null {
  const originalAmount = event.originalAmount ?? expectedAmount;
  const couponDiscountAmount = event.couponDiscountAmount ?? 0;
  const optionDiscountAmount = event.optionDiscountAmount ?? 0;

  if (originalAmount !== expectedAmount) return "ORIGINAL_AMOUNT_MISMATCH";
  if (couponDiscountAmount > maxCouponDiscount) return "COUPON_NOT_ALLOWED";
  if (
    couponDiscountAmount > 0 &&
    (typeof event.originalAmount !== "number" || typeof event.optionDiscountAmount !== "number")
  ) {
    return "DISCOUNT_MISMATCH";
  }
  if (optionDiscountAmount !== 0) return "DISCOUNT_MISMATCH";
  if (event.finalAmount !== originalAmount - couponDiscountAmount) return "DISCOUNT_MISMATCH";
  return null;
}
