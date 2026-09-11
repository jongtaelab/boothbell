/**
 * 세션·재설정 토큰 — lib/auth/token.ts
 */
import { afterEach, describe, expect, it } from "vitest";
import { hashToken, isTokenShape, newToken } from "@/lib/auth/token";

const ORIGINAL = process.env.SESSION_SECRET;
afterEach(() => { process.env.SESSION_SECRET = ORIGINAL; });

describe("토큰", () => {
  it("32바이트 base64url (43자) · 매번 다르다", () => {
    const a = newToken(), b = newToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(isTokenShape(a)).toBe(true);
  });

  it("토큰 모양이 아니면 DB 를 보기 전에 거른다", () => {
    for (const bad of [undefined, null, 1, "", "short", "a".repeat(44), "a".repeat(42) + "=", "a".repeat(42) + "/"]) {
      expect(isTokenShape(bad)).toBe(false);
    }
  });

  it("같은 토큰은 같은 해시, 시크릿이 바뀌면 다른 해시 — SESSION_SECRET 교체가 비상 스위치다", () => {
    process.env.SESSION_SECRET = "x".repeat(32);
    const t = newToken();
    const h1 = hashToken(t);
    expect(hashToken(t)).toBe(h1);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    process.env.SESSION_SECRET = "y".repeat(32);
    expect(hashToken(t)).not.toBe(h1);
  });

  it("시크릿이 없거나 32자 미만이면 해시하지 않는다", () => {
    delete process.env.SESSION_SECRET;
    expect(() => hashToken(newToken())).toThrow(/SESSION_SECRET/);
    process.env.SESSION_SECRET = "short";
    expect(() => hashToken(newToken())).toThrow(/SESSION_SECRET/);
  });
});
