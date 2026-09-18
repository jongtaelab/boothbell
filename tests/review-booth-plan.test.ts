import { describe, expect, it } from "vitest";
import {
  KEEP_PENDING, cashReceivedFor, closeTimeFor, dailyOrderKey, kstAt, openTimeFor, orderTimes, seoulDate, targetStatuses,
} from "@/lib/domain/review-booth/plan";

const at = (iso: string) => new Date(iso);

describe("심사 부스 하루 영업 규칙", () => {
  it("한국 날짜로 판단한다 — UTC 자정 전후", () => {
    expect(seoulDate(at("2026-09-18T15:30:00Z"))).toBe("2026-09-19");
    expect(seoulDate(at("2026-09-18T14:59:00Z"))).toBe("2026-09-18");
  });

  it("전날 마감은 그날 23:30, 아직 안 지났으면 지금 10분 전 — 미래가 아니다", () => {
    const now = kstAt("2026-09-19", "11:30");
    expect(closeTimeFor("2026-09-18", now)).toEqual(kstAt("2026-09-18", "23:30"));
    const early = kstAt("2026-09-18", "23:00");
    expect(closeTimeFor("2026-09-18", early).getTime()).toBe(early.getTime() - 10 * 60_000);
  });

  it("영업 시작은 오전 10시, 10:30 전 실행이면 30분 전, 전날 마감 뒤", () => {
    expect(openTimeFor("2026-09-19", kstAt("2026-09-19", "11:30"), kstAt("2026-09-18", "23:30"))).toEqual(kstAt("2026-09-19", "10:00"));
    expect(openTimeFor("2026-09-19", kstAt("2026-09-19", "10:10"), null)).toEqual(kstAt("2026-09-19", "09:40"));
    const closed = kstAt("2026-09-19", "10:05");
    expect(openTimeFor("2026-09-19", kstAt("2026-09-19", "10:15"), closed).getTime()).toBe(closed.getTime() + 60_000);
  });

  it("주문 시각은 모두 영업 시작 뒤·실행 전이고 오래된 순서다", () => {
    const opened = kstAt("2026-09-19", "10:00");
    const now = kstAt("2026-09-19", "11:30");
    for (const jitter of [() => 0, (max: number) => max - 1]) {
      const times = orderTimes(opened, now, 12, jitter);
      expect(times).toHaveLength(12);
      for (const [i, t] of times.entries()) {
        expect(t.getTime()).toBeGreaterThan(opened.getTime());
        expect(t.getTime()).toBeLessThan(now.getTime());
        if (i > 0) expect(t.getTime()).toBeGreaterThan(times[i - 1]!.getTime());
      }
    }
    expect(orderTimes(opened, kstAt("2026-09-19", "10:05"), 12, () => 0)).toEqual([]);
  });

  it("멱등키는 부스·날짜·순번마다 고정된 UUID", () => {
    const key = dailyOrderKey("b", "2026-09-19", 0);
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(dailyOrderKey("b", "2026-09-19", 0)).toBe(key);
    expect(dailyOrderKey("b", "2026-09-19", 1)).not.toBe(key);
    expect(dailyOrderKey("b", "2026-09-20", 0)).not.toBe(key);
  });

  it("최신 4건은 결제 대기, 그 앞 2건 조리 중, 1건 결제 확인, 나머지 완료", () => {
    const t = targetStatuses(12);
    expect(t.slice(-KEEP_PENDING)).toEqual(["PENDING", "PENDING", "PENDING", "PENDING"]);
    expect(t.slice(-7, -KEEP_PENDING)).toEqual(["PAID", "PREPARING", "PREPARING"]);
    expect(t.slice(0, 5).every((s) => s === "COMPLETED")).toBe(true);
    expect(targetStatuses(3)).toEqual(["PENDING", "PENDING", "PENDING"]);
  });

  it("현금은 1만 원 단위로 올려 받는다", () => {
    expect(cashReceivedFor(8000)).toBe(10000);
    expect(cashReceivedFor(10000)).toBe(10000);
    expect(cashReceivedFor(13500)).toBe(20000);
  });
});
