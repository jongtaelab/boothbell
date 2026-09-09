/**
 * 주문 상태 머신.
 * 출처: docs/06-flows.md §1
 *
 * 입금 제한 시간·EXPIRED 는 없다 (D-060). 미결제 주문은 마감 때 일괄 취소된다.
 * 간편 모드(simple_mode)는 PENDING 에서 COMPLETED 로 직행한다 (D-069).
 *
 * PAID 와 PREPARING 은 화면에서 배지와 버튼으로 구분한다. (D-054)
 *   PAID      = 회색 「조리 대기」 + [조리 시작] (외곽선)
 *   PREPARING = 초록 「조리 중」   + [완료]      (채움)
 */
export const ORDER_STATUS = [
  "PENDING", "PAID", "PREPARING", "COMPLETED", "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

/** 허용된 전이만 정의한다. 여기 없으면 거부된다. */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING:   ["PAID", "COMPLETED", "CANCELLED"], // COMPLETED 는 간편 모드만
  PAID:      ["PREPARING", "CANCELLED"],
  PREPARING: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus, simpleMode = false): boolean {
  if (from === "PENDING" && to === "COMPLETED" && !simpleMode) return false;
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus, simpleMode = false): void {
  if (!canTransition(from, to, simpleMode)) {
    throw new Error(`허용되지 않는 상태 전이입니다: ${from} → ${to}`);
  }
}

/** 취소·환불이 필요한 상태인가 — 부스가 손님에게 직접 환불해야 한다 */
export function needsRefund(from: OrderStatus): boolean {
  return from === "PAID" || from === "PREPARING";
}

/** 호출 화면에 띄우는 상태 */
export const DISPLAY_STATUSES: readonly OrderStatus[] = ["PAID", "PREPARING", "COMPLETED"];

/** 화면 표기 — 「대기」를 단독으로 쓰지 않는다 (D-055) */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING:   "결제 대기",
  PAID:      "조리 대기",
  PREPARING: "조리 중",
  COMPLETED: "완료",
  CANCELLED: "취소됨",
};

/* ── 결제 방법 (D-067) ─────────────────────────────────────── */
export const PAYMENT_METHODS = ["transfer", "cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  transfer: "이체",
  cash:     "현금",
};

/**
 * 거스름돈. 받은 금액이 주문 금액보다 적으면 확인할 수 없다 (docs/06 §6).
 * 정수 연산만 쓴다 — 1원 단위 오류가 없어야 한다.
 */
export function computeChange(totalAmount: number, cashReceived: number): number {
  if (!Number.isInteger(totalAmount) || !Number.isInteger(cashReceived)) {
    throw new Error("금액은 원 단위 정수여야 합니다.");
  }
  if (cashReceived < totalAmount) {
    throw new Error("주문 금액보다 적어요.");
  }
  return cashReceived - totalAmount;
}

/**
 * 예상 시재 (마감).
 *   시작 현금 + 현금 매출(cash_received − change_amount 합) − 현금 환불(refund_done 인 것의 refund_amount 합)
 */
export function expectedCash(args: { openingCash: number; cashSales: number; cashRefunds: number }): number {
  return args.openingCash + args.cashSales - args.cashRefunds;
}
