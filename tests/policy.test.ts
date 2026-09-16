import { describe, expect, it } from "vitest";
import { authorize, assertAuthorized, CAPABILITIES, type AccessContext, type Capability } from "@/lib/policy";

const account = (role: "owner" | "staff", overrides: Partial<AccessContext> = {}): AccessContext => ({
  actor: { type: "account", boothId: "booth", accountId: role, role },
  emailVerified: true,
  boothStatus: "active",
  entitlement: "active",
  ...overrides,
});

const kiosk = (mode: "order" | "display", overrides: Partial<AccessContext> = {}): AccessContext => ({
  actor: { type: "kiosk", boothId: "booth", kioskId: mode, mode },
  boothStatus: "active",
  entitlement: "active",
  ...overrides,
});

const allowed = (ctx: AccessContext, capability: Capability) => authorize(ctx, capability).allowed;

describe("중앙 capability 정책", () => {
  it("자기 계정 탈퇴는 정지·종료·만료 부스에서도 요청할 수 있고 탈퇴 처리 중·기기·관리자는 거부한다", () => {
    for (const role of ["owner", "staff"] as const) {
      expect(allowed(account(role), "account.withdraw")).toBe(true);
      expect(allowed(account(role, { boothStatus: "closed" }), "account.withdraw")).toBe(true);
      expect(allowed(account(role, { entitlement: "expired" }), "account.withdraw")).toBe(true);
      expect(allowed(account(role, { boothStatus: "setup", entitlement: "none" }), "account.withdraw")).toBe(true);
      expect(authorize(account(role, { boothStatus: "deleting" }), "account.withdraw")).toMatchObject({ allowed: false, code: "BOOTH_INACTIVE" });
    }
    expect(allowed(account("owner", { boothStatus: "suspended" }), "account.withdraw")).toBe(true);
    expect(allowed(kiosk("order"), "account.withdraw")).toBe(false);
    expect(allowed({ actor: { type: "superadmin", superadminId: "admin", sessionTokenHash: "0".repeat(64), reason: "검증" } }, "account.withdraw")).toBe(false);
  });

  it("owner·staff의 미인증 및 인증 상태 누락은 모든 부스 권한에서 거부한다", () => {
    for (const role of ["owner", "staff"] as const) {
      for (const emailVerified of [false, undefined]) {
        for (const capability of CAPABILITIES) {
          expect(authorize(account(role, { emailVerified }), capability)).toMatchObject({ allowed: false, code: "EMAIL_UNVERIFIED" });
        }
      }
    }
  });
  it("목록에 없는 조합은 기본 거부한다", () => {
    for (const capability of CAPABILITIES) {
      expect(typeof allowed({ actor: { type: "guest" } }, capability)).toBe("boolean");
    }
    expect(authorize({ actor: { type: "guest" } }, "menu.read")).toMatchObject({
      allowed: false,
      code: "UNAUTHENTICATED",
    });
  });

  it("staff와 owner 관리 경계를 분리한다", () => {
    expect(allowed(account("staff"), "menu.write")).toBe(true);
    expect(allowed(account("staff"), "order.cancel-paid")).toBe(true);
    expect(allowed(account("staff"), "order.refund-complete")).toBe(true);
    expect(allowed(account("staff"), "menu.archive")).toBe(false);
    expect(allowed(account("staff"), "device.manage")).toBe(false);
    expect(allowed(account("staff"), "report.export")).toBe(false);
    expect(allowed(account("owner"), "menu.archive")).toBe(true);
    expect(allowed(account("owner"), "device.manage")).toBe(true);
    expect(allowed(account("owner"), "report.export")).toBe(true);
  });

  it("order와 display kiosk의 데이터 표면을 나눈다", () => {
    expect(allowed(kiosk("order"), "order.create")).toBe(true);
    expect(allowed(kiosk("order"), "order.read-display")).toBe(false);
    expect(allowed(kiosk("display"), "order.read-display")).toBe(true);
    expect(allowed(kiosk("display"), "menu.read")).toBe(false);
    expect(allowed(kiosk("display"), "order.create")).toBe(false);
  });

  it("setup에서는 준비는 되지만 영업은 열리지 않는다", () => {
    expect(allowed(account("owner", { boothStatus: "setup", entitlement: "none" }), "booth.settings.write")).toBe(true);
    expect(allowed(account("staff", { boothStatus: "setup", entitlement: "none" }), "menu.write")).toBe(true);
    expect(authorize(account("owner", { boothStatus: "setup" }), "business-day.open")).toMatchObject({
      allowed: false,
      code: "BOOTH_INACTIVE",
    });
  });

  it("유효한 네 entitlement만 운영을 허용한다", () => {
    for (const entitlement of ["active", "grace", "cancelled-valid", "pilot"] as const) {
      expect(allowed(kiosk("order", { entitlement }), "order.create")).toBe(true);
    }
    expect(authorize(kiosk("order", { entitlement: "none" }), "order.create")).toMatchObject({
      allowed: false,
      code: "ENTITLEMENT_REQUIRED",
    });
    expect(authorize(account("owner", { entitlement: "scheduled" }), "business-day.open")).toMatchObject({
      allowed: false,
      code: "ENTITLEMENT_REQUIRED",
    });
    expect(allowed(account("owner", { entitlement: "scheduled" }), "menu.write")).toBe(true);
    expect(authorize(account("owner", { entitlement: "expired" }), "booth.settings.write")).toMatchObject({
      allowed: false,
      code: "READ_ONLY",
    });
    expect(allowed(account("owner", { entitlement: "expired" }), "order.read-report")).toBe(true);
  });

  it("suspended는 owner 읽기만, staff와 kiosk는 차단한다", () => {
    expect(allowed(account("owner", { boothStatus: "suspended" }), "order.read-report")).toBe(true);
    expect(authorize(account("owner", { boothStatus: "suspended" }), "team.manage")).toMatchObject({ allowed: false, code: "READ_ONLY" });
    expect(allowed(account("staff", { boothStatus: "suspended" }), "order.read-operational")).toBe(false);
    expect(allowed(kiosk("order", { boothStatus: "suspended" }), "menu.read")).toBe(false);
  });

  it("closed는 account 읽기만 허용하고 deleting은 모두 차단한다", () => {
    expect(allowed(account("owner", { boothStatus: "closed" }), "order.read-report")).toBe(true);
    expect(allowed(account("owner", { boothStatus: "closed" }), "booth.settings.write")).toBe(false);
    expect(allowed(account("owner", { boothStatus: "deleting" }), "order.read-report")).toBe(false);
  });

  it("superadmin과 system의 전용 권한을 섞지 않는다", () => {
    const superadmin: AccessContext = { actor: { type: "superadmin", superadminId: "admin", sessionTokenHash: "0".repeat(64), reason: "지원" } };
    const system: AccessContext = { actor: { type: "system" } };
    expect(allowed(superadmin, "audit.read")).toBe(true);
    expect(allowed(superadmin, "report.export")).toBe(false);
    expect(allowed(system, "notification.process")).toBe(true);
    expect(allowed(system, "booth.settings.write")).toBe(false);
  });

  it("assertAuthorized는 코드가 있는 정책 오류를 던진다", () => {
    expect(() => assertAuthorized(account("staff"), "team.manage")).toThrowError(/권한/);
  });
});
