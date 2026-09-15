import { describe, expect, it } from "vitest";
import {
  FESTIVAL_PLANS,
  comparePrice,
  festivalPlanByKey,
  formatWon,
  planDevicesLabel,
  planPeriodLabel,
  savingsRate,
} from "@/lib/billing/plans";
import { festivalPeriod, festivalPeriodLabel, todayInSeoul } from "@/lib/billing/period";

describe("축제 기간형 플랜 (D-086)", () => {
  it("1일권·축제권·대형 축제권 세 플랜의 key·일수·대수·가격이 D-086과 같다", () => {
    expect(
      FESTIVAL_PLANS.map(({ key, name, days, devices, price }) => ({ key, name, days, devices, price })),
    ).toEqual([
      { key: "one-day", name: "1일권", days: 1, devices: { order: 2, display: 1 }, price: 9900 },
      { key: "festival", name: "축제권", days: 3, devices: { order: 3, display: 2 }, price: 19900 },
      { key: "festival-large", name: "대형 축제권", days: 5, devices: { order: 6, display: 3 }, price: 34900 },
    ]);
    expect(FESTIVAL_PLANS.filter((plan) => plan.featured).map((plan) => plan.key)).toEqual(["festival"]);
    expect(festivalPlanByKey("festival")?.name).toBe("축제권");
    expect(festivalPlanByKey("festival-2-day")).toBeNull();
    expect(festivalPlanByKey("unknown")).toBeNull();
  });

  it("비교가는 1일권 × 일수, 절약률은 내림이며 1일권에는 둘 다 없다", () => {
    const [oneDay, festival, large] = FESTIVAL_PLANS;
    expect(comparePrice(oneDay)).toBeNull();
    expect(savingsRate(oneDay)).toBeNull();
    expect(comparePrice(festival)).toBe(29700);
    expect(savingsRate(festival)).toBe(33);
    expect(comparePrice(large)).toBe(49500);
    expect(savingsRate(large)).toBe(29);
  });

  it("금액·기간·대수 표시 문구", () => {
    expect(formatWon(19900)).toBe("19,900원");
    expect(planPeriodLabel(FESTIVAL_PLANS[0])).toBe("시작일 0시 ~ 다음 날 6시");
    expect(planPeriodLabel(FESTIVAL_PLANS[1])).toBe("최대 3일 · 시작일 0시 ~ 마지막 날 다음 날 6시");
    expect(planDevicesLabel(FESTIVAL_PLANS[2])).toBe("주문 태블릿 6대 · 주문 현황판 3대");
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
