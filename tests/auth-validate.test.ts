/**
 * 인증 입력 검증 — lib/auth/validate.ts
 */
import { describe, expect, it } from "vitest";
import { logInInput, resetRequestInput, safeNextPath, signUpInput } from "@/lib/auth/validate";

/** 소속은 가입 필수 입력이다 (D-093). 여기서는 계정 입력만 보므로 "그 밖의 행사" 로 채운다 */
const OTHER = { eventKind: "other" } as const;

describe("입력 검증", () => {
  it("이메일은 공백을 떼고 소문자로 — 대소문자로 계정이 둘 생기지 않게", () => {
    const r = signUpInput.parse({ ...OTHER, email: "  Owner@Example.COM ", password: "0123456789", boothName: " 컴공 떡볶이 " });
    expect(r.email).toBe("owner@example.com");
    expect(r.boothName).toBe("컴공 떡볶이");
    expect(logInInput.parse({ email: "Owner@Example.COM", password: "x" }).email).toBe("owner@example.com");
  });

  it("비밀번호 10자 미만 · 128자 초과는 가입 거부", () => {
    expect(signUpInput.safeParse({ ...OTHER, email: "a@b.co", password: "123456789", boothName: "x" }).success).toBe(false);
    expect(signUpInput.safeParse({ ...OTHER, email: "a@b.co", password: "a".repeat(129), boothName: "x" }).success).toBe(false);
    expect(signUpInput.safeParse({ ...OTHER, email: "a@b.co", password: "a".repeat(10), boothName: "x" }).success).toBe(true);
  });

  it("로그인은 길이 하한이 없다 — 짧아서 틀린 것과 달라서 틀린 것을 구분해 알려주지 않는다", () => {
    expect(logInInput.safeParse({ email: "a@b.co", password: "1" }).success).toBe(true);
    expect(logInInput.safeParse({ email: "a@b.co", password: "a".repeat(129) }).success).toBe(false);
  });

  it("재설정 이메일은 오타를 고칠 수 있게 공백·대소문자를 정리하고 형식을 검사한다", () => {
    expect(resetRequestInput.parse({ email: "  Owner@Example.COM " }).email).toBe("owner@example.com");
    expect(resetRequestInput.safeParse({ email: "" }).success).toBe(false);
    expect(resetRequestInput.safeParse({ email: "owner.example.com" }).success).toBe(false);
  });

  it("부스 이름 비어 있음 · 40자 초과 거부", () => {
    expect(signUpInput.safeParse({ ...OTHER, email: "a@b.co", password: "0123456789", boothName: "   " }).success).toBe(false);
    expect(signUpInput.safeParse({ ...OTHER, email: "a@b.co", password: "0123456789", boothName: "가".repeat(41) }).success).toBe(false);
  });

  it("로그인 후 이동은 같은 사이트의 계정 화면만 — open redirect 방지", () => {
    for (const ok of ["/app", "/app/settings", "/app/menu/new", "/plans", "/billing/return"]) expect(safeNextPath(ok)).toBe(ok);
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "/app/../admin",
                       "/app?x=1", "/login", "", undefined, "/app//evil.example", "javascript:alert(1)"]) {
      expect(safeNextPath(bad), String(bad)).toBe("/app");
    }
  });
});
