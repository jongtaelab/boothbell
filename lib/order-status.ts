/**
 * 주문 상태 머신.
 * 출처: docs/06-flows.md §1
 *
 * 입금 제한 시간·EXPIRED 는 없다 (D-060). 미결제 주문은 마감 때 일괄 취소된다.
 *
 * 주문 처리 단계를 부스가 고른다 (D-075). PENDING 에서 어디로 나가는지가 달라진다.
 *   3단계  PENDING → PAID → PREPARING → COMPLETED   결제 확인 → 조리 시작 → 완료
 *   2단계  PENDING → PREPARING → COMPLETED          결제 확인 → 완료
 *   1단계  PENDING → COMPLETED                      결제 확인하면 바로 완료
 *
 * PAID 와 PREPARING 은 화면에서 배지와 버튼으로 구분한다. (D-054)
 *   PAID      = 회색 「조리 대기」 + [조리 시작] (외곽선) — 3단계에만 있다
 *   PREPARING = 초록 「조리 중」   + [완료]      (채움)
 */
import { DomainError } from "@/lib/db/context";

export const ORDER_STATUS = [
  "PENDING", "PAID", "PREPARING", "COMPLETED", "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

/* ── 주문 처리 단계 (D-075) ────────────────────────────────── */
export const ORDER_STEPS = [3, 2, 1] as const;
export type OrderSteps = (typeof ORDER_STEPS)[number];
export const DEFAULT_ORDER_STEPS: OrderSteps = 3;

export const ORDER_STEPS_LABEL: Record<OrderSteps, string> = {
  3: "3단계 · 결제 확인 → 조리 시작 → 완료",
  2: "2단계 · 결제 확인 → 완료",
  1: "1단계 · 결제 확인하면 바로 완료",
};

/** 단계별로 PENDING 이 나가는 곳 */
const PENDING_EXIT: Record<OrderSteps, OrderStatus> = {
  3: "PAID",
  2: "PREPARING",
  1: "COMPLETED",
};

/**
 * 허용된 전이만 정의한다. 여기 없으면 거부된다.
 * PENDING 에서 나가는 결제 목적지는 단계가 정하므로 여기서는 후보만 둔다.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING:   ["PAID", "PREPARING", "COMPLETED", "CANCELLED"],
  PAID:      ["PREPARING", "COMPLETED", "CANCELLED"], // COMPLETED 는 구제 경로
  PREPARING: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

/**
 * `orderSteps` 는 **PENDING 에서 어디로 나가는지**만 정한다.
 * 이미 진행 중인 주문은 현재 상태에서 갈 수 있는 곳으로 계속 간다 (D-075 §구제 경로).
 * 그래서 영업 중에 단계를 낮춰도 PAID 로 남은 주문이 막히지 않는다.
 */
export function canTransition(
  from: OrderStatus,
  to: OrderStatus,
  orderSteps: OrderSteps = DEFAULT_ORDER_STEPS,
): boolean {
  if (!TRANSITIONS[from].includes(to)) return false;
  if (from === "PENDING" && to !== "CANCELLED") return to === PENDING_EXIT[orderSteps];
  return true;
}

export function assertTransition(
  from: OrderStatus,
  to: OrderStatus,
  orderSteps: OrderSteps = DEFAULT_ORDER_STEPS,
): void {
  if (!canTransition(from, to, orderSteps)) {
    // 운영자 화면이 오래된 상태이거나 부스가 처리 단계 설정을 바꾼 경우다. 내부 상태 이름은 보여주지 않는다.
    throw new DomainError("지금 주문 상태나 처리 단계 설정에서는 할 수 없는 처리입니다. 화면을 새로고침해 주세요.");
  }
}

/** 결제 확인 버튼을 눌렀을 때 갈 상태 */
export function paidTarget(orderSteps: OrderSteps = DEFAULT_ORDER_STEPS): OrderStatus {
  return PENDING_EXIT[orderSteps];
}

/** 조리 탭을 띄우나 — 1단계라도 진행 중 주문이 남아 있으면 띄운다 (D-075 §구제 경로) */
export function showsCookingTab(orderSteps: OrderSteps, activeCookingCount = 0): boolean {
  return orderSteps > 1 || activeCookingCount > 0;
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
 * 결제 방법을 바꿀 수 있는 상태인가 (D-076).
 * 결제 확인을 누른 뒤에 알게 되는 경우가 현장에서 가장 흔하다 — 그때 못 바꾸면
 * 장부는 이체인데 현금함에는 돈이 있는 채로 마감된다.
 * 완료는 매출 집계 기준점이라 막는다. 취소 후 새 주문으로 안내한다.
 */
export function canChangePaymentMethod(status: OrderStatus): boolean {
  return status === "PENDING" || status === "PAID" || status === "PREPARING";
}

/**
 * 결제 방법을 바꿀 때 현금 기록을 어떻게 하나 (D-076).
 *   이체 → 현금 : 받은 금액을 새로 입력받는다 ("collect")
 *   현금 → 이체 : cash_received·change_amount 를 비운다 → 시재에서 빠진다 ("clear")
 */
export function cashEffectOfPaymentChange(
  from: PaymentMethod,
  to: PaymentMethod,
): "collect" | "clear" | "none" {
  if (from === to) return "none";
  return to === "cash" ? "collect" : "clear";
}

/**
 * 거스름돈. 받은 금액이 주문 금액보다 적으면 확인할 수 없다 (docs/06 §6).
 * 정수 연산만 쓴다 — 1원 단위 오류가 없어야 한다.
 */
export function computeChange(totalAmount: number, cashReceived: number): number {
  if (!Number.isInteger(totalAmount) || !Number.isInteger(cashReceived)) {
    // 입력 검증(zod)이 먼저 막는 내부 불변식이다. 사용자 문구가 아니므로 DomainError 로 두지 않는다.
    throw new RangeError("금액은 원 단위 정수여야 합니다.");
  }
  if (cashReceived < totalAmount) {
    throw new DomainError("주문 금액보다 적어요.");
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
