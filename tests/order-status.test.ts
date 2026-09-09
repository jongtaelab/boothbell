import { describe, expect, it } from "vitest";
import {
  ORDER_STATUS, STATUS_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL,
  canTransition, assertTransition, needsRefund, computeChange, expectedCash,
  ORDER_STEPS, ORDER_STEPS_LABEL, paidTarget, showsCookingTab,
  canChangePaymentMethod, cashEffectOfPaymentChange,
} from "@/lib/order-status";

describe("주문 상태 목록", () => {
  it("EXPIRED 는 없다 — 미결제는 마감 때 일괄 취소한다 (D-060)", () => {
    expect(ORDER_STATUS).not.toContain("EXPIRED");
    expect(Object.keys(STATUS_LABEL)).not.toContain("EXPIRED");
    expect(ORDER_STATUS).toEqual(["PENDING", "PAID", "PREPARING", "COMPLETED", "CANCELLED"]);
  });
  it("PENDING 은 「결제 대기」다 — 현금도 있으니 「입금」이 아니다", () => {
    expect(STATUS_LABEL.PENDING).toBe("결제 대기");
  });
});

describe("주문 상태 전이", () => {
  it("결제 확인은 PENDING 에서만 된다", () => {
    expect(canTransition("PENDING", "PAID")).toBe(true);
    expect(canTransition("COMPLETED", "PAID")).toBe(false);
    expect(canTransition("CANCELLED", "PAID")).toBe(false);
  });

  // 주문 처리 단계 — PENDING 이 어디로 나가는지를 부스가 고른다 (D-075)
  it("3단계는 PENDING → PAID 만 (조리 시작을 따로 누른다)", () => {
    expect(canTransition("PENDING", "PAID", 3)).toBe(true);
    expect(canTransition("PENDING", "PREPARING", 3)).toBe(false);
    expect(canTransition("PENDING", "COMPLETED", 3)).toBe(false);
  });
  it("2단계는 PENDING → PREPARING 만 (조리 시작 버튼이 없다)", () => {
    expect(canTransition("PENDING", "PREPARING", 2)).toBe(true);
    expect(canTransition("PENDING", "PAID", 2)).toBe(false);
    expect(canTransition("PENDING", "COMPLETED", 2)).toBe(false);
  });
  it("1단계는 PENDING → COMPLETED 만 (결제 확인하면 바로 완료)", () => {
    expect(canTransition("PENDING", "COMPLETED", 1)).toBe(true);
    expect(canTransition("PENDING", "PAID", 1)).toBe(false);
    expect(canTransition("PENDING", "PREPARING", 1)).toBe(false);
    expect(() => assertTransition("PENDING", "PAID", 1)).toThrow();
  });
  it("기본값은 3단계다", () => {
    expect(ORDER_STEPS).toEqual([3, 2, 1]);
    expect(canTransition("PENDING", "PAID")).toBe(true);
    expect(paidTarget()).toBe("PAID");
    expect(paidTarget(2)).toBe("PREPARING");
    expect(paidTarget(1)).toBe("COMPLETED");
    expect(Object.keys(ORDER_STEPS_LABEL)).toHaveLength(3);
  });
  it("취소는 어느 단계에서도 PENDING 에서 된다", () => {
    for (const steps of ORDER_STEPS) expect(canTransition("PENDING", "CANCELLED", steps)).toBe(true);
  });

  // 구제 경로 — 영업 중에 단계를 낮춰도 이미 PAID 인 주문이 막히면 안 된다
  it("PAID → COMPLETED 는 단계와 무관하게 항상 된다 (구제 경로)", () => {
    for (const steps of ORDER_STEPS) expect(canTransition("PAID", "COMPLETED", steps)).toBe(true);
  });
  it("1단계여도 남아 있는 조리 주문이 있으면 조리 탭을 띄운다", () => {
    expect(showsCookingTab(1, 0)).toBe(false);
    expect(showsCookingTab(1, 2)).toBe(true);
    expect(showsCookingTab(3, 0)).toBe(true);
    expect(showsCookingTab(2, 0)).toBe(true);
  });

  it("정상 흐름 PAID → PREPARING → COMPLETED", () => {
    expect(canTransition("PAID", "PREPARING")).toBe(true);
    expect(canTransition("PREPARING", "COMPLETED")).toBe(true);
  });
  it("PENDING·PAID·PREPARING 은 취소할 수 있다", () => {
    expect(canTransition("PENDING", "CANCELLED")).toBe(true);
    expect(canTransition("PAID", "CANCELLED")).toBe(true);
    expect(canTransition("PREPARING", "CANCELLED")).toBe(true);
  });
  it("완료·취소된 주문은 되돌릴 수 없다", () => {
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false);
    expect(canTransition("COMPLETED", "PREPARING")).toBe(false);
    expect(canTransition("CANCELLED", "PENDING")).toBe(false);
  });
  it("결제 후 취소는 환불이 필요하다 — 부스가 직접 해야 한다", () => {
    expect(needsRefund("PAID")).toBe(true);
    expect(needsRefund("PREPARING")).toBe(true);
    expect(needsRefund("PENDING")).toBe(false);
  });
});

describe("결제 방법", () => {
  it("계좌이체와 현금 두 가지다 (D-067)", () => {
    expect(PAYMENT_METHODS).toEqual(["transfer", "cash"]);
    expect(PAYMENT_METHOD_LABEL.transfer).toBe("이체");
    expect(PAYMENT_METHOD_LABEL.cash).toBe("현금");
  });

  // D-076 — 결제 확인을 누른 뒤에 알게 되는 경우가 현장에서 가장 흔하다
  it("결제 확인 뒤에도 바꿀 수 있다. 완료된 주문만 막는다", () => {
    expect(canChangePaymentMethod("PENDING")).toBe(true);
    expect(canChangePaymentMethod("PAID")).toBe(true);
    expect(canChangePaymentMethod("PREPARING")).toBe(true);
    expect(canChangePaymentMethod("COMPLETED")).toBe(false);
    expect(canChangePaymentMethod("CANCELLED")).toBe(false);
  });
  it("이체 → 현금은 받은 금액을 받고, 현금 → 이체는 시재에서 뺀다", () => {
    expect(cashEffectOfPaymentChange("transfer", "cash")).toBe("collect");
    expect(cashEffectOfPaymentChange("cash", "transfer")).toBe("clear");
    expect(cashEffectOfPaymentChange("cash", "cash")).toBe("none");
  });
});

describe("거스름돈", () => {
  it("정확히 내면 0원", () => {
    expect(computeChange(13000, 13000)).toBe(0);
  });
  it("더 내면 차액", () => {
    expect(computeChange(13000, 20000)).toBe(7000);
    expect(computeChange(13000, 50000)).toBe(37000);
  });
  it("덜 내면 확인할 수 없다", () => {
    expect(() => computeChange(13000, 10000)).toThrow("주문 금액보다 적어요.");
  });
  it("정수만 받는다 — 1원 단위 오류가 없어야 한다", () => {
    expect(() => computeChange(13000, 13000.5)).toThrow();
  });
});

describe("예상 시재", () => {
  it("시작 현금 + 현금 매출 − 현금 환불", () => {
    expect(expectedCash({ openingCash: 30000, cashSales: 136000, cashRefunds: 8000 })).toBe(158000);
  });
  it("환불·매출이 없으면 시작 현금 그대로", () => {
    expect(expectedCash({ openingCash: 0, cashSales: 0, cashRefunds: 0 })).toBe(0);
    expect(expectedCash({ openingCash: 50000, cashSales: 0, cashRefunds: 0 })).toBe(50000);
  });
});
