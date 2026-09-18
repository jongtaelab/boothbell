import { afterEach, describe, expect, it, vi } from "vitest";
import { authorize, CAPABILITIES, isSharedReviewBooth, SHARED_REVIEW_REASON, type AccessContext, type Capability } from "@/lib/policy";
import { parseSharedReviewBoothIds, SHARED_REVIEW_LOCKED } from "@/lib/policy/shared-review";

const REVIEW = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-8888-4777-8666-555555555555";

const owner = (boothId: string): AccessContext => ({
  actor: { type: "account", boothId, accountId: "owner", role: "owner" },
  emailVerified: true,
  boothStatus: "active",
  entitlement: "active",
});

const allowed = (ctx: AccessContext, capability: Capability) => authorize(ctx, capability).allowed;

afterEach(() => vi.unstubAllEnvs());

describe("공유 심사 부스", () => {
  it("환경변수의 올바른 부스 id만 대상으로 읽는다", () => {
    expect(parseSharedReviewBoothIds(undefined).size).toBe(0);
    expect(parseSharedReviewBoothIds("").size).toBe(0);
    expect([...parseSharedReviewBoothIds(` ${REVIEW.toUpperCase()} , not-a-uuid,,${OTHER}`)]).toEqual([REVIEW, OTHER]);
  });

  it("환경변수가 비어 있으면 어떤 부스도 막지 않는다", () => {
    vi.stubEnv("SHARED_REVIEW_BOOTH_IDS", "");
    expect(isSharedReviewBooth(REVIEW)).toBe(false);
    for (const capability of SHARED_REVIEW_LOCKED) expect(allowed(owner(REVIEW), capability)).toBe(true);
  });

  it("대상 부스에서는 탈취·방해로 이어지는 권한만 거부하고 나머지 소유자 권한은 그대로 둔다", () => {
    vi.stubEnv("SHARED_REVIEW_BOOTH_IDS", REVIEW);
    for (const capability of CAPABILITIES) {
      const before = (() => { vi.stubEnv("SHARED_REVIEW_BOOTH_IDS", ""); const r = allowed(owner(REVIEW), capability); vi.stubEnv("SHARED_REVIEW_BOOTH_IDS", REVIEW); return r; })();
      const after = authorize(owner(REVIEW), capability);
      if (SHARED_REVIEW_LOCKED.has(capability)) {
        expect(after).toEqual({ allowed: false, code: "FORBIDDEN", reason: SHARED_REVIEW_REASON });
      } else {
        expect(after.allowed).toBe(before);
      }
    }
    expect(allowed(owner(REVIEW), "menu.write")).toBe(true);
    expect(allowed(owner(REVIEW), "order.transition")).toBe(true);
    expect(allowed(owner(REVIEW), "device.manage")).toBe(true);
    expect(allowed(owner(REVIEW), "business-day.open")).toBe(true);
    expect(allowed(owner(REVIEW), "menu.archive")).toBe(false);
    expect(allowed(owner(REVIEW), "business-day.close")).toBe(false);
  });

  it("다른 부스와 키오스크는 영향을 받지 않는다", () => {
    vi.stubEnv("SHARED_REVIEW_BOOTH_IDS", REVIEW);
    for (const capability of SHARED_REVIEW_LOCKED) expect(allowed(owner(OTHER), capability)).toBe(true);
    expect(allowed({ actor: { type: "kiosk", boothId: REVIEW, kioskId: "k", mode: "order" }, boothStatus: "active", entitlement: "active" }, "order.create")).toBe(true);
  });
});
