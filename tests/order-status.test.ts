import { describe, expect, it } from "vitest";
import {
  ORDER_STATUS, STATUS_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL,
  canTransition, assertTransition, needsRefund, computeChange, expectedCash,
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
  it("간편 모드에서만 PENDING 에서 바로 완료한다 (D-069)", () => {
    expect(canTransition("PENDING", "COMPLETED", false)).toBe(false);
    expect(canTransition("PENDING", "COMPLETED", true)).toBe(true);
    expect(() => assertTransition("PENDING", "COMPLETED", false)).toThrow();
  });
  it("PAID 에서 바로 완료할 수 없다 — 간편 모드여도", () => {
    expect(canTransition("PAID", "COMPLETED", false)).toBe(false);
    expect(canTransition("PAID", "COMPLETED", true)).toBe(false);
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
