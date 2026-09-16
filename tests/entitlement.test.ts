import { describe, expect, it } from "vitest";
import { resolveEntitlement } from "@/lib/subscription";

const NOW = new Date("2026-09-12T00:00:00.000Z");
const future = new Date("2026-09-13T00:00:00.000Z");
const past = new Date("2026-09-11T00:00:00.000Z");
const source = (status: "active" | "grace" | "expired" | "cancelled", periodEnd = future, graceUntil: Date | null = null, periodStart = past) => ({
  isDemo: false,
  demoExpiresAt: null,
  subscription: { status, periodStart, periodEnd, graceUntil },
});

describe("entitlement 해석", () => {
  it("명시적 만료일이 남은 pilot만 허용한다", () => {
    expect(resolveEntitlement({ isDemo: true, demoExpiresAt: future, subscription: null }, NOW)).toBe("pilot");
    expect(resolveEntitlement({ isDemo: true, demoExpiresAt: past, subscription: null }, NOW)).toBe("none");
  });

  it("구독이 없으면 none이다", () => {
    expect(resolveEntitlement({ isDemo: false, demoExpiresAt: null, subscription: null }, NOW)).toBe("none");
  });

  it("active 기간과 grace를 시간으로 재검사한다", () => {
    expect(resolveEntitlement(source("active"), NOW)).toBe("active");
    expect(resolveEntitlement(source("active", past, future), NOW)).toBe("grace");
    expect(resolveEntitlement(source("active", past, past), NOW)).toBe("expired");
  });

  it("시작 전 이용권은 scheduled로 분리해 영업을 열지 않는다", () => {
    expect(resolveEntitlement(source("active", future, null, future), NOW)).toBe("scheduled");
  });

  it("cancelled는 periodEnd까지 유효하다", () => {
    expect(resolveEntitlement(source("cancelled", future), NOW)).toBe("cancelled-valid");
    expect(resolveEntitlement(source("cancelled", past), NOW)).toBe("expired");
  });

  it("grace와 expired를 fail closed로 해석한다", () => {
    expect(resolveEntitlement(source("grace", future, future), NOW)).toBe("grace");
    expect(resolveEntitlement(source("grace", future, past), NOW)).toBe("expired");
    expect(resolveEntitlement(source("expired"), NOW)).toBe("expired");
  });
});
