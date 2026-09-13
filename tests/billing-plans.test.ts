import { describe, expect, it } from "vitest";
import { FESTIVAL_PLANS, festivalPlanByKey } from "@/lib/billing/plans";
import { festivalPeriod, festivalPeriodLabel, todayInSeoul } from "@/lib/billing/period";

describe("축제 기간형 플랜", () => {
  it("기능 차등 없이 1일·2일·3일 세 플랜만 제공한다", () => {
    expect(FESTIVAL_PLANS.map((plan) => ({ key: plan.key, days: plan.days }))).toEqual([
      { key: "festival-1-day", days: 1 },
      { key: "festival-2-day", days: 2 },
      { key: "festival-3-day", days: 3 },
    ]);
    expect(festivalPlanByKey("festival-2-day")?.name).toBe("축제 2일권");
    expect(festivalPlanByKey("unknown")).toBeNull();
  });

  it("시작일 00시부터 마지막 날 다음 날 06시까지 계산한다", () => {
    const period = festivalPeriod("2026-09-21", 2);
    expect(period?.start.toISOString()).toBe("2026-09-20T15:00:00.000Z");
    expect(period?.end.toISOString()).toBe("2026-09-22T21:00:00.000Z");
    expect(festivalPeriodLabel("2026-09-21", 2)).toContain("9월 23일 06:00");
  });

  it("존재하지 않는 날짜와 비정상 기간을 거부한다", () => {
    expect(festivalPeriod("2026-02-30", 1)).toBeNull();
    expect(festivalPeriod("2026/09/21", 1)).toBeNull();
    expect(festivalPeriod("2026-09-21", 0)).toBeNull();
    expect(festivalPeriod("2026-09-21", 1.5)).toBeNull();
  });

  it("서울 기준 오늘을 YYYY-MM-DD로 반환한다", () => {
    expect(todayInSeoul(new Date("2026-09-12T15:30:00.000Z"))).toBe("2026-09-13");
  });
});
