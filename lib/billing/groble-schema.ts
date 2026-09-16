/**
 * 그로블 웹훅 페이로드의 **런타임 검증**.
 *
 * 공식 가이드(2026-09-15 확인)의 봉투는 다음과 같다.
 *   { id, type, version, occurredAt, data: { object: { ... } } }
 *
 * 우리가 처리하는 것은 **일반결제 3종**뿐이다. 정기결제(subscription*)는 이번 범위가 아니라
 * 알 수 없는 type 으로 취급해 자동 반영하지 않는다. → 03-pricing §5.2 · 그로블 폴더 02 §2
 *
 * 필드는 **쓰는 것만** 읽는다. 모르는 필드가 늘어나도 검증이 깨지지 않게 두되,
 * 저장은 `sanitize-event.ts` 의 allowlist 를 지난 값만 한다(구매자 개인정보 저장 금지).
 */
import { z } from "zod";

/** 이번 범위에서 처리하는 이벤트. 그 밖의 type 은 저장만 하고 상태를 바꾸지 않는다. */
export const SUPPORTED_EVENT_TYPES = [
  "payment.completed",
  "payment.cancel_requested",
  "payment.refunded",
] as const;

export type GrobleEventType = (typeof SUPPORTED_EVENT_TYPES)[number];

/** 링크의 `?ref=` 로 돌려받는 값. base64url 계열만, 1~128자. → 03-pricing §5.3 */
export const SELLER_REFERENCE_PATTERN = /^[A-Za-z0-9\-_.:=~]{1,128}$/;

const isoDateTime = z.string().min(1).max(64).refine(
  (value) => Number.isFinite(Date.parse(value)),
  "시각 형식이 아닙니다",
);

const wonAmount = z.number().int().min(0).max(100_000_000);

const optionSchema = z.object({
  optionId: z.string().min(1).max(200),
  quantity: z.number().int().min(1).max(1000).optional(),
  subtotal: wonAmount.optional(),
});

const pricingSchema = z.object({
  currency: z.string().min(1).max(10),
  finalAmount: wonAmount,
  originalAmount: wonAmount.optional(),
  couponDiscountAmount: wonAmount.optional(),
  optionDiscountAmount: wonAmount.optional(),
});

const objectSchema = z.object({
  merchantUid: z.string().min(1).max(200),
  /** 완료 이벤트에만 온다. 취소·환불에는 없어 merchantUid 로 원 결제를 찾는다(규칙 6). */
  sellerReference: z.string().max(200).optional(),
  content: z.object({
    id: z.string().min(1).max(200),
    paymentType: z.string().max(50).optional(),
  }),
  options: z.array(optionSchema).max(50).optional(),
  pricing: pricingSchema,
  refund: z.object({
    amount: wonAmount,
    currency: z.string().min(1).max(10),
    partialRefund: z.boolean().optional(),
    refundedAt: isoDateTime.optional(),
  }).optional(),
  cancelRequest: z.object({
    requestedBy: z.string().max(50).optional(),
    requestedAt: isoDateTime.optional(),
  }).optional(),
});

export const grobleEventSchema = z.object({
  id: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  version: z.string().min(1).max(50),
  occurredAt: isoDateTime,
  data: z.object({ object: objectSchema }),
});

export type GrobleEvent = z.infer<typeof grobleEventSchema>;
export type GrobleEventObject = GrobleEvent["data"]["object"];

export type ParseResult =
  | { ok: true; event: GrobleEvent }
  | { ok: false; code: "invalid_json" | "invalid_shape" };

/**
 * 원본 문자열을 검증된 이벤트로 바꾼다.
 * 실패 사유에 페이로드 내용을 담지 않는다 — 로그에 구매자 정보가 남지 않게.
 */
export function parseGrobleEvent(raw: string): ParseResult {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { ok: false, code: "invalid_json" };
  }
  const parsed = grobleEventSchema.safeParse(payload);
  return parsed.success ? { ok: true, event: parsed.data } : { ok: false, code: "invalid_shape" };
}

export function isSupportedEventType(type: string): type is GrobleEventType {
  return (SUPPORTED_EVENT_TYPES as readonly string[]).includes(type);
}

export function isValidSellerReference(value: string | undefined): value is string {
  return typeof value === "string" && SELLER_REFERENCE_PATTERN.test(value);
}
