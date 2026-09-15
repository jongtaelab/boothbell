/**
 * 경로가 지정된 쿠키는 같은 경로로 지워야 브라우저에서 사라진다.
 * Next 의 cookies().delete(name) 은 path 를 "/" 로 채운다
 * (node_modules/next/dist/compiled/@edge-runtime/cookies — normalizeCookie).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    delete: (...args: unknown[]) => { jar.calls.push(args); },
    set: (...args: unknown[]) => { jar.calls.push(args); },
    get: () => undefined,
  }),
}));

describe("경로 쿠키 삭제", () => {
  beforeEach(() => { jar.calls = []; });

  it("기기 쿠키는 /k 경로로 지운다", async () => {
    const { clearKioskCookie } = await import("@/lib/kiosk/cookie");
    await clearKioskCookie();
    expect(jar.calls).toEqual([[{ name: "bb_kiosk", path: "/k" }]]);
  });

  it("운영의 세션 쿠키(__Host-)는 Secure 를 붙여 / 경로로 지운다 — 빠지면 브라우저가 삭제를 거부한다", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    try {
      const { clearSessionCookie } = await import("@/lib/auth/cookie");
      await clearSessionCookie();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
    expect(jar.calls).toEqual([[{ name: "__Host-bb_session", httpOnly: true, secure: true, sameSite: "lax", path: "/" }]]);
  });

  it("탈퇴 복구 쿠키는 /account/restore 경로로 지운다", async () => {
    const { clearRecoveryCookie } = await import("@/lib/withdrawal/cookie");
    await clearRecoveryCookie();
    expect(jar.calls).toEqual([[{ name: "boothbell_withdrawal_recovery", path: "/account/restore" }]]);
  });
});
