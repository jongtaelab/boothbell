import { afterEach, describe, expect, it, vi } from "vitest";
import { hashAdminSecret, newAdminToken, newRecoveryCodes, normalizeRecovery, validAdminToken } from "@/lib/admin/token";
import { matchingTotpStep } from "@/lib/admin/totp";

afterEach(() => vi.unstubAllEnvs());

describe("관리자 인증 비밀값", () => {
  it("세션 토큰 형식만 허용하고 이전 서명 쿠키를 거부한다", () => {
    const token = newAdminToken();
    expect(validAdminToken(token)).toBe(true);
    expect(validAdminToken(`${token}.signature`)).toBe(false);
    expect(validAdminToken(null)).toBe(false);
  });
  it("복구 코드는 10개이며 표시 구분자를 제거해 같은 해시로 검증한다", () => {
    vi.stubEnv("ADMIN_SESSION_SECRET", "test-key-".repeat(8));
    const codes = newRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(code).toMatch(/^[A-F0-9]{4}(?:-[A-F0-9]{4}){4}$/);
      expect(normalizeRecovery(code.toLowerCase())).toMatch(/^[A-F0-9]{20}$/);
    }
    const value = normalizeRecovery(codes[0]!);
    expect(hashAdminSecret(value, "recovery")).not.toBe(hashAdminSecret(value, "session"));
    expect(hashAdminSecret(value, "recovery")).not.toContain(value);
  });
  it("키가 설정되지 않으면 비밀값 해시 생성을 거부한다", () => {
    vi.stubEnv("ADMIN_SESSION_SECRET", "");
    expect(() => hashAdminSecret("token", "session")).toThrow();
  });
});

describe("TOTP 재사용 방지", () => {
  // RFC 6238 SHA-1 vector at 59 seconds, truncated to six digits.
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  it("유효한 시간 구간의 코드를 한 번만 승인한다", () => {
    expect(matchingTotpStep("287082", secret, -1, 59_000)).toBe(1);
    expect(matchingTotpStep("287082", secret, 1, 59_000)).toBeNull();
  });
  it("허용한 시계 오차를 벗어난 코드와 잘못된 입력을 거부한다", () => {
    expect(matchingTotpStep("287082", secret, -1, 120_000)).toBeNull();
    expect(matchingTotpStep("28708x", secret, -1, 59_000)).toBeNull();
    expect(matchingTotpStep("287082", "invalid!", -1, 59_000)).toBeNull();
  });
});
