import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ session: null as Record<string, unknown> | null }));
vi.mock("@/lib/auth/session", () => ({ resolveSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/auth/cookie", () => ({ readSessionToken: vi.fn(async () => "test-session") }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));
import { requireAccount, requireOwner, accountAccess } from "@/lib/auth/current";
import { authorize } from "@/lib/policy";

describe("이메일 인증 서버 입구", () => {
  beforeEach(() => { state.session = null; });
  it("비로그인은 로그인으로 보낸다", async () => {
    await expect(requireAccount()).rejects.toThrow("redirect:/login");
  });
  it.each(["owner", "staff"])("미인증 %s는 직접 서버 진입을 막는다", async (role) => {
    state.session = { role, emailVerified: false };
    // 가입이 이메일 코드로 바뀌어(D-092) /verify 화면이 없다. 예전 방식 계정은 로그인으로 — 로그인 화면이 "다시 가입" 을 안내한다
    await expect(requireAccount()).rejects.toThrow("redirect:/login");
    await expect(requireOwner()).rejects.toThrow("redirect:/login");
  });
  it("인증된 계정만 허용하고 역할과 도메인 정책도 유지한다", async () => {
    state.session = { role: "owner", emailVerified: true, boothStatus: "active", entitlement: "active", boothId: "b", accountId: "a" };
    const owner = await requireOwner();
    expect(authorize(accountAccess(owner), "booth.settings.write").allowed).toBe(true);
    state.session = { ...state.session, role: "staff" };
    await expect(requireOwner()).rejects.toThrow("redirect:/app");
    expect(authorize(accountAccess(await requireAccount()), "booth.settings.write").allowed).toBe(false);
  });
});
