/**
 * 주문 상태 머신.
 * 출처: docs/06-flows.md §1
 *
 * PAID 와 PREPARING 은 화면에서 배지와 버튼으로 구분한다. (D-054)
 *   PAID      = 회색 「조리 대기」 + [조리 시작] (외곽선)
 *   PREPARING = 초록 「조리 중」   + [완료]      (채움)
 */
export const ORDER_STATUS = [
  "PENDING", "PAID", "PREPARING", "COMPLETED", "CANCELLED", "EXPIRED",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

/** 허용된 전이만 정의한다. 여기 없으면 거부된다. */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING:   ["PAID", "EXPIRED", "CANCELLED"],
  PAID:      ["PREPARING", "COMPLETED", "CANCELLED"], // COMPLETED 는 simple_mode 만
  PREPARING: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED:   ["PAID"],   // 늦게 입금된 경우 운영자가 복구
};

export function canTransition(from: OrderStatus, to: OrderStatus, simpleMode = false): boolean {
  if (from === "PAID" && to === "COMPLETED" && !simpleMode) return false;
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
  PENDING:   "입금 확인 대기",
  PAID:      "조리 대기",
  PREPARING: "조리 중",
  COMPLETED: "완료",
  CANCELLED: "취소됨",
  EXPIRED:   "시간 초과",
};
