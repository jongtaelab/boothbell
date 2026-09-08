import { describe, expect, it } from "vitest";
import { serviceDateOf, QUEUE_MAX } from "@/lib/queue";
import { canTransition, needsRefund } from "@/lib/order-status";

describe("영업일 계산", () => {
  // business_day_start 기본 05:00 — 자정을 넘겨 여는 축제 때문
  it("새벽 2시 주문은 전날 영업일이다", () => {
    const at2am = new Date("2026-09-08T17:00:00Z"); // KST 09-09 02:00
    expect(serviceDateOf(at2am, "05:00:00")).toBe("2026-09-08");
  });
  it("오전 6시 주문은 그날 영업일이다", () => {
    const at6am = new Date("2026-09-08T21:00:00Z"); // KST 09-09 06:00
    expect(serviceDateOf(at6am, "05:00:00")).toBe("2026-09-09");
  });
  it("저녁 7시 주문은 그날 영업일이다", () => {
    const at7pm = new Date("2026-09-09T10:00:00Z"); // KST 09-09 19:00
    expect(serviceDateOf(at7pm, "05:00:00")).toBe("2026-09-09");
  });
});

describe("주문 상태 전이", () => {
  it("입금 확인은 PENDING 에서만 된다", () => {
    expect(canTransition("PENDING", "PAID")).toBe(true);
    expect(canTransition("COMPLETED", "PAID")).toBe(false);
  });
  it("간편 모드가 아니면 PAID 에서 바로 완료할 수 없다", () => {
    expect(canTransition("PAID", "COMPLETED", false)).toBe(false);
    expect(canTransition("PAID", "COMPLETED", true)).toBe(true);
  });
  it("완료된 주문은 되돌릴 수 없다", () => {
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false);
  });
  it("입금 후 취소는 환불이 필요하다 — 부스가 직접 해야 한다", () => {
    expect(needsRefund("PAID")).toBe(true);
    expect(needsRefund("PREPARING")).toBe(true);
    expect(needsRefund("PENDING")).toBe(false);
  });
});

describe("대기번호", () => {
  it("999 를 넘지 않는다 — 입금자명으로 쓰기 불편하다", () => {
    expect(QUEUE_MAX).toBe(999);
  });
});
