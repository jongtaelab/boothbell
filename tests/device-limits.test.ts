import { describe, expect, it } from "vitest";
import { deviceLimitMessage, deviceLimitsFor } from "@/lib/subscription/device-limits";

describe("플랜별 기기 한도", () => {
  it.each([
    ["one-day", { order: 2, display: 1 }],
    ["festival", { order: 3, display: 2 }],
    ["festival-large", { order: 6, display: 3 }],
  ] as const)("유효한 %s 플랜의 정본 대수를 쓴다", (plan, limits) => {
    expect(deviceLimitsFor({ entitlement: "active", plan })).toMatchObject({ limits, source: plan, warning: null });
  });

  it("예약·유예·취소 후 유효 기간에도 구매한 플랜을 유지한다", () => {
    for (const entitlement of ["scheduled", "grace", "cancelled-valid"] as const) {
      expect(deviceLimitsFor({ entitlement, plan: "festival" }).limits).toEqual({ order: 3, display: 2 });
    }
  });

  it("미구매·만료·체험은 1일권 대수로 안전하게 준비한다", () => {
    expect(deviceLimitsFor({ entitlement: "none", plan: null })).toMatchObject({ source: "setup", limits: { order: 2, display: 1 } });
    expect(deviceLimitsFor({ entitlement: "expired", plan: "festival-large" })).toMatchObject({ source: "setup", limits: { order: 2, display: 1 } });
    expect(deviceLimitsFor({ entitlement: "pilot", plan: null })).toMatchObject({ source: "pilot", limits: { order: 2, display: 1 } });
  });

  it("지원 이용권은 대형 한도, 알 수 없는 이용권은 경고와 기본 한도를 쓴다", () => {
    expect(deviceLimitsFor({ entitlement: "active", plan: "support" })).toMatchObject({ source: "support", limits: { order: 6, display: 3 } });
    const unknown = deviceLimitsFor({ entitlement: "active", plan: "legacy" });
    expect(unknown).toMatchObject({ source: "unknown", limits: { order: 2, display: 1 } });
    expect(unknown.warning).toContain("확인하지 못해");
  });

  it("연결 화면에 대수와 해결 방법이 함께 보이는 문구를 만든다", () => {
    expect(deviceLimitMessage("order", 3)).toBe("손님 주문 태블릿은 3대까지 연결할 수 있어요. 기존 기기를 해제하거나 이용권을 확인해 주세요.");
  });
});
