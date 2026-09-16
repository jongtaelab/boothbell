/**
 * 메일 — lib/mail/*
 * ★ 실제로 보내지 않는다. fetch 를 가짜로 바꿔 요청 모양만 본다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appUrl, passwordResetMail, resetLink } from "@/lib/mail/password-reset";
import { emailVerificationMail, verificationLink } from "@/lib/mail/email-verification";
import { sendMail } from "@/lib/mail/send";

const saved = { ...process.env };
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.RESEND_API_KEY = "re_test_dummy_key_not_real";
  process.env.MAIL_FROM = "onboarding@resend.dev";
  process.env.NEXT_PUBLIC_APP_URL = "https://boothbell.example/";
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "mail_1" }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  process.env = { ...saved };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("메일", () => {
  it("Resend 에 한 번 요청하고, 키는 Authorization 헤더로만 간다", async () => {
    const r = await sendMail({ to: "a@b.co", subject: "s", text: "t", html: "<p>h</p>" });
    expect(r).toEqual({ ok: true, id: "mail_1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_dummy_key_not_real");
    expect(String(init.body)).not.toContain("re_test_dummy_key_not_real");
    expect(JSON.parse(String(init.body)).to).toEqual(["a@b.co"]);
  });

  it("키가 없으면 보내지 않고 에러", async () => {
    delete process.env.RESEND_API_KEY;
    await expect(sendMail({ to: "a@b.co", subject: "s", text: "t", html: "h" })).rejects.toThrow(/RESEND_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("거부당하면 실패를 돌려주고, 로그에 받는 사람 주소를 남기지 않는다", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ name: "validation_error" }), { status: 403 }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await sendMail({ to: "secret-person@b.co", subject: "s", text: "t", html: "h" });
    expect(r).toEqual({ ok: false, status: 403, reason: "validation_error" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-person");
  });

  it("재설정 링크의 토큰은 # 뒤에 — 서버 로그·Referer 에 남지 않게", () => {
    const link = resetLink("abcDEF_-123");
    expect(link).toBe("https://boothbell.example/reset#t=abcDEF_-123");
    expect(link).not.toContain("?");
  });

  it("재설정 메일에는 링크 하나뿐 — 이미지·외부 리소스 없음", () => {
    const m = passwordResetMail("a@b.co", resetLink("tok"));
    expect(m.html).not.toMatch(/<img|<script|src=/i);
    expect(m.html.match(/href=/g)).toHaveLength(1);
    expect(m.text).toContain("30분");
  });

  it("이메일 인증 토큰도 # 뒤에 두고 외부 리소스를 넣지 않는다", () => {
    const link = verificationLink("verify-token");
    const mail = emailVerificationMail("a@b.co", link);
    expect(link).toBe("https://boothbell.example/verify#t=verify-token");
    expect(link).not.toContain("?");
    expect(mail.html).not.toMatch(/<img|<script|src=/i);
    expect(mail.html.match(/href=/g)).toHaveLength(1);
  });

  it("링크 주소 — 명시값이 우선 · 없으면 Vercel 이 넣어주는 환경별 주소", () => {
    expect(appUrl({ NEXT_PUBLIC_APP_URL: "http://localhost:3000/" })).toBe("http://localhost:3000");
    expect(appUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "boothbell.vercel.app",
                    VERCEL_BRANCH_URL: "boothbell-git-develop.vercel.app" })).toBe("https://boothbell.vercel.app");
    expect(appUrl({ VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: "boothbell.vercel.app",
                    VERCEL_BRANCH_URL: "boothbell-git-develop.vercel.app" })).toBe("https://boothbell-git-develop.vercel.app");
  });

  it("링크 주소를 정할 수 없으면 만들지 않는다 — 엉뚱한 곳으로 토큰을 보내지 않게", () => {
    expect(() => appUrl({})).toThrow();
    expect(() => appUrl({ NEXT_PUBLIC_APP_URL: "boothbell.app" })).toThrow();          // 프로토콜 없음
    expect(() => appUrl({ NEXT_PUBLIC_APP_URL: "https://a.app/x?y=1" })).toThrow();   // 경로·쿼리 섞임
  });
});

describe("관리자 메일 (2026-09-16 · D-091)", () => {
  it("코드 메일에는 링크도 외부 리소스도 없다 — 눌러서 로그인되는 것이 없어야 한다", async () => {
    const { adminCodeMail } = await import("@/lib/mail/admin-code");
    const mail = adminCodeMail("admin@example.invalid", "123456", "login", "203.0.113.42");
    expect(mail.text).toContain("123456");
    expect(mail.html).toContain("123456");
    expect(mail.html).not.toContain("<a ");
    expect(mail.html).not.toContain("<img");
    expect(mail.html).not.toContain("http");
    // IP 는 대략만 — 마지막 자리를 그대로 적지 않는다
    expect(mail.text).toContain("203.0.113.*");
    expect(mail.text).not.toContain("203.0.113.42");
  });
  it("로그인·비밀번호 알림은 '내가 아니면' 을 알려 준다", async () => {
    const { adminLoginNoticeMail, adminPasswordChangedMail } = await import("@/lib/mail/admin-code");
    const notice = adminLoginNoticeMail("admin@example.invalid", new Date("2026-09-16T04:00:00Z"), null, true);
    expect(notice.text).toContain("복구 코드");
    expect(notice.text).toContain("본인이 아니라면");
    expect(notice.text).toContain("알 수 없는 곳");
    const changed = adminPasswordChangedMail("admin@example.invalid", new Date("2026-09-16T04:00:00Z"));
    expect(changed.text).toContain("본인이 아니라면");
    expect(changed.html).not.toContain("<a ");
  });
  it("발송 실패 로그에 받는 사람 주소도 코드도 남기지 않는다", async () => {
    const { sendMail } = await import("@/lib/mail/send");
    const { adminCodeMail } = await import("@/lib/mail/admin-code");
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { errors.push(args.join(" ")); });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429 })));
    const result = await sendMail(adminCodeMail("admin@example.invalid", "123456", "login", null));
    expect(result.ok).toBe(false);
    expect(errors.join(" ")).not.toContain("admin@example.invalid");
    expect(errors.join(" ")).not.toContain("123456");
  });
});

