/**
 * 웹훅 이벤트에서 **저장할 값만 남긴다.**
 *
 * 그로블 페이로드에는 구매자 이름·이메일·전화번호·배송지·설문 답변·카드 마스킹 번호가 들어 있다.
 * 부스벨은 이용권을 켜는 데 그 값이 하나도 필요 없다. 필요 없는 개인정보는 받되 **저장하지 않는다.**
 * → 11-legal-privacy §3 · 그로블 폴더 02 §5.3
 *
 * 그래서 빼는 방식(blocklist)이 아니라 **넣는 방식(allowlist)** 으로 만든다.
 * 그로블이 필드를 추가해도 새 개인정보가 저절로 저장되는 일이 없다.
 */
import { isValidSellerReference, type GrobleEvent } from "./groble-schema";

export type SanitizedEvent = {
  eventId: string;
  type: string;
  version: string;
  occurredAt: string;
  merchantUid: string;
  /** 완료 이벤트에만 있다. 형식이 틀리면 버린다(결제는 됐지만 연결은 우리가 다시 판단). */
  sellerReference: string | null;
  contentId: string;
  options: { optionId: string; quantity: number | null }[];
  /** 0020 배포 전에 저장된 미처리 웹훅 payload 호환용. 새 정제 결과에는 넣지 않는다. */
  optionIds?: string[];
  currency: string;
  finalAmount: number;
  originalAmount: number | null;
  couponDiscountAmount: number | null;
  optionDiscountAmount: number | null;
  /** 환불 이벤트의 실제 환불 금액. 부분 환불 여부까지 같이 본다. */
  refund: { amount: number; currency: string; partialRefund: boolean } | null;
  cancelRequested: boolean;
};

/** 저장에서 반드시 빠져야 하는 키. 테스트가 이 목록으로 정제 결과를 훑는다. */
export const FORBIDDEN_KEYS = [
  "buyer",
  "email",
  "phoneNumber",
  "displayName",
  "questionAnswers",
  "paymentMethod",
  "maskedCardNumber",
  "cardName",
  "shipping",
  "address",
  "streetAddress",
  "detailAddress",
  "deliveryRequest",
  "detailReason",
  "reason",
  "trackingLink",
] as const;

export function sanitizeGrobleEvent(event: GrobleEvent): SanitizedEvent {
  const object = event.data.object;
  return {
    eventId: event.id,
    type: event.type,
    version: event.version,
    occurredAt: new Date(event.occurredAt).toISOString(),
    merchantUid: object.merchantUid,
    sellerReference: isValidSellerReference(object.sellerReference) ? object.sellerReference : null,
    contentId: object.content.id,
    options: (object.options ?? []).map((option) => ({
      optionId: option.optionId,
      quantity: option.quantity ?? null,
    })),
    currency: object.pricing.currency,
    finalAmount: object.pricing.finalAmount,
    originalAmount: object.pricing.originalAmount ?? null,
    couponDiscountAmount: object.pricing.couponDiscountAmount ?? null,
    optionDiscountAmount: object.pricing.optionDiscountAmount ?? null,
    refund: object.refund
      ? {
          amount: object.refund.amount,
          currency: object.refund.currency,
          partialRefund: object.refund.partialRefund ?? false,
        }
      : null,
    cancelRequested: Boolean(object.cancelRequest),
  };
}
