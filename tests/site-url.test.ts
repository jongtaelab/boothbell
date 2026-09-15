import { describe, expect, it } from "vitest";
import { siteUrl } from "@/lib/site-url";
import { appUrl } from "@/lib/mail/password-reset";

describe("메타데이터 기준 주소", () => {
  it("비밀번호 재설정 링크와 같은 우선순위를 쓴다", () => {
    const cases = [
      { NEXT_PUBLIC_APP_URL: "https://boothbell.kr/", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "boothbell.vercel.app" },
      { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "boothbell.vercel.app", VERCEL_BRANCH_URL: "boothbell-git-develop.vercel.app" },
      { VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: "boothbell.vercel.app", VERCEL_BRANCH_URL: "boothbell-git-develop.vercel.app" },
    ];
    for (const env of cases) expect(siteUrl(env)).toBe(appUrl(env));
    expect(siteUrl(cases[1])).toBe("https://boothbell.vercel.app");
  });

  it("주소를 정할 수 없어도 throw 하지 않고 로컬 주소를 쓴다", () => {
    expect(() => appUrl({})).toThrow();
    expect(siteUrl({})).toBe("http://localhost:3000");
    expect(siteUrl({ NEXT_PUBLIC_APP_URL: "boothbell.kr/path" })).toBe("http://localhost:3000");
  });
});
