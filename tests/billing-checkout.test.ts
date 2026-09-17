/**
 * 결제 시작 — 3단계 (2026-09-16).
 *
 * 브라우저가 보낸 값으로 금액이나 부스를 바꿀 수 없어야 한다.
 *   서버 매핑이 없으면 결제 자체를 열지 않는다
 *   URL 은 허용된 그로블 주소에만, 참조값은 난수 · DB 에는 해시만
 *   이용권이 있거나 확인 중인 결제가 있으면 새 결제를 막는다
 *
 * ⚠️ 실 DB 부분은 DATABASE_URL 이 없으면 건너뛴다.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";
import { createReference, hashReference, isValidReference } from "@/lib/billing/reference";

loadEnvLocal();
const HAS_DB = hasRealDatabase();

const SLUG = "verify-billing-checkout";
const EMAIL = "verify-billing-checkout@example.invalid";
const URL_FESTIVAL = "https://groble.im/payment/boothbell-festival";

function setCatalogEnv(): void {
  process.env.GROBLE_CHECKOUT_FESTIVAL_URL = URL_FESTIVAL;
  process.env.GROBLE_CHECKOUT_FESTIVAL_CONTENT_ID = "content_festival_0001";
  process.env.GROBLE_CHECKOUT_FESTIVAL_OPTION_ID = "option_festival_0001";
  process.env.GROBLE_CHECKOUT_FESTIVAL_MAX_COUPON_DISCOUNT = "5970";
  delete process.env.GROBLE_CHECKOUT_ONE_DAY_URL;
  delete process.env.GROBLE_CHECKOUT_ONE_DAY_CONTENT_ID;
  delete process.env.GROBLE_CHECKOUT_ONE_DAY_MAX_COUPON_DISCOUNT;
  delete process.env.GROBLE_CHECKOUT_FESTIVAL_LARGE_URL;
  delete process.env.GROBLE_CHECKOUT_FESTIVAL_LARGE_CONTENT_ID;
  delete process.env.GROBLE_CHECKOUT_FESTIVAL_LARGE_MAX_COUPON_DISCOUNT;
}

describe("참조값", () => {
  it("난수이고 base64url 형식이며 해시는 원문을 드러내지 않는다", () => {
    const a = createReference();
    const b = createReference();
    expect(a).not.toBe(b);
    expect(isValidReference(a)).toBe(true);
    expect(a.length).toBeLessThanOrEqual(128);
    const hash = hashReference(a);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(a.slice(3));
    expect(hashReference(a)).toBe(hash);
  });

  it("공백·슬래시·플러스가 들어간 값은 참조값이 아니다", () => {
    expect(isValidReference("has space")).toBe(false);
    expect(isValidReference("plus+slash/")).toBe(false);
    expect(isValidReference("a".repeat(129))).toBe(false);
  });
});

describe("서버 전용 상품 매핑", () => {
  beforeEach(setCatalogEnv);

  it("매핑이 갖춰진 플랜만 결제를 연다", async () => {
    const { payablePlanKeys, planCatalogEntry } = await import("@/lib/billing/catalog.server");
    expect(payablePlanKeys()).toEqual(["festival"]);
    expect(planCatalogEntry("one-day")).toBeNull();
    expect(planCatalogEntry("festival-large")).toBeNull();
    expect(planCatalogEntry("unknown-plan")).toBeNull();
  });

  it("금액의 정본은 plans.ts 다 — 환경변수로 금액을 바꿀 수 없다", async () => {
    const { planCatalogEntry } = await import("@/lib/billing/catalog.server");
    expect(planCatalogEntry("festival")).toMatchObject({
      expectedAmount: 19900,
      maxCouponDiscount: 5970,
      currency: "KRW",
    });
  });

  it("최대 쿠폰 할인액은 미설정이면 0이고 정가 초과·형식 오류는 결제를 닫는다", async () => {
    const { planCatalogEntry } = await import("@/lib/billing/catalog.server");
    delete process.env.GROBLE_CHECKOUT_FESTIVAL_MAX_COUPON_DISCOUNT;
    expect(planCatalogEntry("festival")?.maxCouponDiscount).toBe(0);
    process.env.GROBLE_CHECKOUT_FESTIVAL_MAX_COUPON_DISCOUNT = "19901";
    expect(planCatalogEntry("festival")).toBeNull();
    process.env.GROBLE_CHECKOUT_FESTIVAL_MAX_COUPON_DISCOUNT = "30%";
    expect(planCatalogEntry("festival")).toBeNull();
  });

  it("그로블이 아닌 주소·http 는 거부한다", async () => {
    const { isAllowedCheckoutUrl, planCatalogEntry } = await import("@/lib/billing/catalog.server");
    expect(isAllowedCheckoutUrl("https://groble.im/payment/x")).toBe(true);
    expect(isAllowedCheckoutUrl("http://groble.im/payment/x")).toBe(false);
    expect(isAllowedCheckoutUrl("https://groble.im.evil.example/x")).toBe(false);
    expect(isAllowedCheckoutUrl("javascript:alert(1)")).toBe(false);
    process.env.GROBLE_CHECKOUT_FESTIVAL_URL = "https://evil.example/pay";
    expect(planCatalogEntry("festival"), "허용하지 않은 주소로 결제를 열었습니다").toBeNull();
  });

  it("참조값은 ref 파라미터로만 붙고 기존 주소는 그대로다", async () => {
    const { planCatalogEntry, checkoutUrlWithReference } = await import("@/lib/billing/catalog.server");
    process.env.GROBLE_CHECKOUT_FESTIVAL_URL = `${URL_FESTIVAL}?utm_source=boothbell`;
    const entry = planCatalogEntry("festival")!;
    const url = new URL(checkoutUrlWithReference(entry, "bb_abc-123"));
    expect(url.origin + url.pathname).toBe(URL_FESTIVAL);
    expect(url.searchParams.get("ref")).toBe("bb_abc-123");
    expect(url.searchParams.get("utm_source")).toBe("boothbell");
  });
});

describe.skipIf(!HAS_DB)("결제 시작 — 실 DB", () => {
  async function cleanup(): Promise<void> {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`);
    });
  }

  async function seed(): Promise<{ boothId: string; accountId: string }> {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    return withSystem(async (tx) => {
      const booths = (await tx.execute(
        sql`INSERT INTO booth (name, slug, status) VALUES ('결제시작검증', ${SLUG}, 'setup') RETURNING id`,
      )) as unknown as { id: string }[];
      const boothId = booths[0]!.id;
      const accounts = (await tx.execute(sql`
        INSERT INTO account (booth_id, name, email, password_hash, role, email_verified)
        VALUES (${boothId}, '결제시작', ${EMAIL}, 'x', 'owner', true) RETURNING id
      `)) as unknown as { id: string }[];
      return { boothId, accountId: accounts[0]!.id };
    });
  }

  function session(ids: { boothId: string; accountId: string }, over: Partial<{ role: "owner" | "staff"; emailVerified: boolean }> = {}) {
    return {
      accountId: ids.accountId,
      boothId: ids.boothId,
      role: "owner" as const,
      emailVerified: true,
      boothStatus: "setup" as const,
      entitlement: "none" as const,
      ...over,
    };
  }

  const start = async (ids: { boothId: string; accountId: string }, input: { planKey: string; startDate: string }, over = {}) => {
    const { startCheckout } = await import("@/lib/domain/billing");
    // 세션 모양만 맞추면 된다 — 도메인은 세션에서 부스·계정·역할만 읽는다.
    return startCheckout(session(ids, over) as never, input);
  };

  const tomorrow = () => {
    const now = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
  };

  beforeEach(setCatalogEnv);

  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("결제 의도를 만들고 참조값이 붙은 그로블 주소를 돌려준다 — DB 에는 해시만 남는다", async () => {
    const ids = await seed();
    const result = await start(ids, { planKey: "festival", startDate: tomorrow() });

    const url = new URL(result.url);
    expect(url.hostname).toBe("groble.im");
    const reference = url.searchParams.get("ref")!;
    expect(isValidReference(reference)).toBe(true);

    const { withSystem } = await import("@/lib/db/tx");
    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT booth_id, account_id, plan_key, expected_amount, expected_content_id, expected_option_id,
               max_coupon_discount, currency, status, reference_hash,
               period_end > period_start AS period_ok
        FROM billing_checkout WHERE id = ${result.checkoutId}
      `),
    )) as unknown as {
      booth_id: string; account_id: string; plan_key: string; expected_amount: number;
      expected_content_id: string; expected_option_id: string; max_coupon_discount: number;
      currency: string; status: string; reference_hash: string; period_ok: boolean;
    }[];
    const row = rows[0]!;
    expect(row.booth_id).toBe(ids.boothId);
    expect(row.account_id).toBe(ids.accountId);
    expect(row.plan_key).toBe("festival");
    expect(row.expected_amount).toBe(19900);
    expect(row.expected_content_id).toBe("content_festival_0001");
    expect(row.expected_option_id).toBe("option_festival_0001");
    expect(row.max_coupon_discount).toBe(5970);
    expect(row.currency).toBe("KRW");
    expect(row.status).toBe("created");
    expect(row.period_ok).toBe(true);
    expect(row.reference_hash).toBe(hashReference(reference));
    expect(row.reference_hash, "참조값 원문이 저장됐습니다").not.toContain(reference);
  });

  it("매핑이 없는 플랜은 결제를 열지 않는다", async () => {
    const ids = await seed();
    await expect(start(ids, { planKey: "one-day", startDate: tomorrow() })).rejects.toThrow(/결제를 열지 않은/);
  });

  it("없는 플랜·지난 날짜·잘못된 날짜는 거부한다", async () => {
    const ids = await seed();
    await expect(start(ids, { planKey: "festival-2-day", startDate: tomorrow() })).rejects.toThrow(/다시 선택/);
    await expect(start(ids, { planKey: "festival", startDate: "2020-01-01" })).rejects.toThrow(/지난 날짜/);
    await expect(start(ids, { planKey: "festival", startDate: "2026-02-30" })).rejects.toThrow(/시작일/);
  });

  it("이메일 인증 전에는 결제를 시작할 수 없다", async () => {
    const ids = await seed();
    await expect(start(ids, { planKey: "festival", startDate: tomorrow() }, { emailVerified: false }))
      .rejects.toThrow(/이메일 인증/);
  });

  it("staff 는 결제를 시작할 수 없다", async () => {
    const ids = await seed();
    await expect(start(ids, { planKey: "festival", startDate: tomorrow() }, { role: "staff" }))
      .rejects.toThrow();
  });

  it("확인 중인 결제가 있으면 새 결제를 막는다 (이중 결제 차단)", async () => {
    const ids = await seed();
    await start(ids, { planKey: "festival", startDate: tomorrow() });
    await expect(start(ids, { planKey: "festival", startDate: tomorrow() })).rejects.toThrow(/확인 중인 결제/);
  });

  it("이미 이용권이 있으면 새 결제를 막는다", async () => {
    const ids = await seed();
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) =>
      tx.execute(sql`
        INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider, provider_ref)
        VALUES (${ids.boothId}, 'festival', 'active', now() - interval '1 day', now() + interval '3 days',
                'groble', 'mu_checkout_existing')
      `),
    );
    await expect(start(ids, { planKey: "festival", startDate: tomorrow() })).rejects.toThrow(/이미 사용할 수 있는/);
  });

  it("두 부스가 같은 참조값을 가질 수 없다 (해시 유니크)", async () => {
    const ids = await seed();
    const first = await start(ids, { planKey: "festival", startDate: tomorrow() });
    const { withSystem } = await import("@/lib/db/tx");
    const hash = (
      (await withSystem((tx) =>
        tx.execute(sql`SELECT reference_hash FROM billing_checkout WHERE id = ${first.checkoutId}`),
      )) as unknown as { reference_hash: string }[]
    )[0]!.reference_hash;
    await expect(
      withSystem((tx) =>
        tx.execute(sql`
          INSERT INTO billing_checkout
            (booth_id, account_id, plan_key, expected_amount, festival_start, period_start, period_end,
             reference_hash, expires_at)
          VALUES (${ids.boothId}, ${ids.accountId}, 'festival', 19900, CURRENT_DATE,
                  now(), now() + interval '3 days', ${hash}, now() + interval '1 hour')
        `),
      ),
    ).rejects.toThrow();
  });
});
