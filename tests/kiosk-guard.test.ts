/** 기기 화면 관문 — 세션이 없으면 페어링으로 보내고, Server Action 용 관문은 null 을 돌려준다. DB 없이 돈다. */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
}));

describe("기기 관문", () => {
  it("기기 쿠키가 없으면 화면은 페어링으로 보낸다", async () => {
    const { requireKioskPage } = await import("@/lib/kiosk/service");
    await expect(requireKioskPage("order")).rejects.toThrow("REDIRECT:/k/pair");
    await expect(requireKioskPage("display")).rejects.toThrow("REDIRECT:/k/pair");
  });

  it("기기 쿠키가 없으면 Server Action 용 관문은 리다이렉트 없이 null 이다", async () => {
    const { requireKiosk } = await import("@/lib/kiosk/service");
    await expect(requireKiosk("order")).resolves.toBeNull();
  });
});
