/**
 * 거래성 메일 — 6단계 (2026-09-16).
 *
 * ★ 실제 발송은 하지 않는다. `fetch` 를 가짜로 바꿔 **호출 인자만** 본다.
 *   메일 실패가 결제를 되돌리지 않는지, 같은 사건에 두 번 보내지 않는지가 요점이다.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";
import { refundCompletedMail, subscriptionActivatedMail } from "@/lib/mail/billing";

loadEnvLocal();
const HAS_DB = hasRealDatabase();

// 메일 링크는 앱 주소가 있어야 만들어진다 (tests/mail.test.ts 와 같은 방식).
// CI 에는 NEXT_PUBLIC_APP_URL 이 없어서 넣어 주지 않으면 전부 실패한다.
process.env.NEXT_PUBLIC_APP_URL = "https://boothbell.example";

const SLUG = "verify-billing-mail";
const EMAIL = "verify-billing-mail@example.invalid";

describe("메일 문구", () => {
  const base = {
    to: EMAIL,
    planName: "축제권",
    amount: 19900,
    periodStart: "2026-09-20T00:00:00+09:00",
    periodEnd: "2026-09-23T06:00:00+09:00",
  };

  it("활성화 메일에는 플랜·금액·기간과 우리 도메인 링크만 담는다", () => {
    const mail = subscriptionActivatedMail(base);
    expect(mail.subject).toContain("축제권");
    expect(mail.text).toContain("19,900원");
    expect(mail.text).toContain("9월 20일");
    expect(mail.text).toContain("/app/account/billing");
    // 그로블 주소를 메일에 넣지 않는다 — 피싱과 구분이 안 된다
    expect(mail.html).not.toContain("groble.im");
    expect(mail.html).not.toContain("<script");
  });

  it("환불 메일은 금액과 종료 사실만 알린다", () => {
    const mail = refundCompletedMail({ to: EMAIL, planName: "축제권", amount: 19900 });
    expect(mail.subject).toContain("환불");
    expect(mail.text).toContain("19,900원");
    expect(mail.text).toContain("이용권이 종료");
  });

  it("플랜명에 태그가 들어와도 HTML 로 해석되지 않는다", () => {
    const mail = subscriptionActivatedMail({ ...base, planName: '<img src=x onerror="alert(1)">' });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img");
  });
});

describe.skipIf(!HAS_DB)("메일 대기열 — 실 DB", () => {
  const fetchMock = vi.fn();

  async function cleanup(): Promise<void> {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`);
    });
  }

  async function seed(template = "subscription-activated"): Promise<string> {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    return withSystem(async (tx) => {
      const booths = (await tx.execute(
        sql`INSERT INTO booth (name, slug) VALUES ('메일검증부스', ${SLUG}) RETURNING id`,
      )) as unknown as { id: string }[];
      const boothId = booths[0]!.id;
      const accounts = (await tx.execute(sql`
        INSERT INTO account (booth_id, name, email, password_hash, role)
        VALUES (${boothId}, '메일검증', ${EMAIL}, 'x', 'owner') RETURNING id
      `)) as unknown as { id: string }[];
      await tx.execute(sql`
        INSERT INTO email_outbox (booth_id, account_id, template, dedupe_key, payload)
        VALUES (${boothId}, ${accounts[0]!.id}, ${template}, ${`mail-${template}-1`},
                ${JSON.stringify({ plan: "festival", amount: 19900, periodStart: "2026-09-20T00:00:00+09:00", periodEnd: "2026-09-23T06:00:00+09:00" })}::jsonb)
      `);
      return boothId;
    });
  }

  /** 가짜 fetch 로 나간 메일들 */
  function sentMails(): { to: string[]; subject: string }[] {
    return fetchMock.mock.calls.map(([, init]) =>
      JSON.parse((init as { body: string }).body) as { to: string[]; subject: string },
    );
  }

  async function outboxRow() {
    const { withSystem } = await import("@/lib/db/tx");
    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT status, attempts, last_error_code, provider_message_id, next_attempt_at
        FROM email_outbox WHERE dedupe_key LIKE 'mail-%' ORDER BY created_at DESC LIMIT 1
      `),
    )) as unknown as {
      status: string; attempts: number; last_error_code: string | null;
      provider_message_id: string | null; next_attempt_at: string;
    }[];
    return rows[0];
  }

  beforeEach(() => {
    process.env.RESEND_API_KEY = "re_test_key_not_real";
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.RESEND_API_KEY;
  });

  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("예약된 메일을 한 번 보내고 발송 완료로 표시한다", async () => {
    await seed();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "resend-1" }), { status: 200 }));
    const { processEmailOutbox } = await import("@/lib/mail/outbox");
    const summary = await processEmailOutbox(5);
    expect(summary.sent).toBeGreaterThanOrEqual(1);

    const ours = sentMails().filter((mail) => mail.to.includes(EMAIL));
    expect(ours, "우리 메일이 나가지 않았습니다").toHaveLength(1);
    expect(ours[0]!.subject).toContain("축제권");
    expect(fetchMock.mock.calls.every(([url]) => String(url) === "https://api.resend.com/emails")).toBe(true);

    const row = await outboxRow();
    expect(row?.status).toBe("sent");
    expect(row?.provider_message_id).toBe("resend-1");
  });

  it("보낸 메일은 다시 보내지 않는다", async () => {
    await seed();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "resend-2" }), { status: 200 }));
    const { processEmailOutbox } = await import("@/lib/mail/outbox");
    await processEmailOutbox(5);
    await processEmailOutbox(5);
    // 우리 메일은 딱 한 번만 나간다 (다른 파일이 넣어 둔 메일은 셈에서 뺀다)
    expect(sentMails().filter((mail) => mail.to.includes(EMAIL))).toHaveLength(1);
    expect((await outboxRow())?.attempts).toBe(1);
  });

  it("발송이 실패하면 다음 시도 시각을 잡고 대기열에 남긴다 — 결제는 건드리지 않는다", async () => {
    await seed();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429 }));
    const { processEmailOutbox } = await import("@/lib/mail/outbox");
    const summary = await processEmailOutbox(5);
    expect(summary.failed).toBeGreaterThanOrEqual(1);
    const row = await outboxRow();
    expect(row?.status).toBe("pending");
    expect(row?.attempts).toBe(1);
    expect(row?.last_error_code).toBe("RATE_LIMIT_EXCEEDED");
    expect(Date.parse(row!.next_attempt_at)).toBeGreaterThan(Date.now());
  });

  it("발송 키가 없으면 한 건도 보내지 않고 그대로 둔다", async () => {
    await seed();
    delete process.env.RESEND_API_KEY;
    const { processEmailOutbox } = await import("@/lib/mail/outbox");
    const summary = await processEmailOutbox(5);
    expect(summary).toEqual({ claimed: 0, sent: 0, failed: 0, skipped: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await outboxRow())?.status).toBe("pending");
  });

  it("모르는 템플릿은 건너뛰고 발송하지 않는다", async () => {
    await seed("unknown-template");
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "resend-3" }), { status: 200 }));
    const { processEmailOutbox } = await import("@/lib/mail/outbox");
    const summary = await processEmailOutbox(5);
    expect(summary.skipped).toBeGreaterThanOrEqual(1);
    expect(sentMails().filter((mail) => mail.to.includes(EMAIL))).toHaveLength(0);
    expect((await outboxRow())?.status).toBe("skipped");
  });
});
