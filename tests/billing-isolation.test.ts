/**
 * 결제 원장 격리 — 실 DB (0016 · 2026-09-16).
 *
 * 결제는 **돈과 접근권**을 함께 바꾼다. 남의 부스 결제가 보이거나, owner 가 자기 결제를
 * "완료" 로 고칠 수 있으면 돈을 내지 않고 이용권을 켤 수 있다. 그래서 정책을 실제로 뚫어 본다.
 *
 * ⚠️ DATABASE_URL 이 없으면 건너뛴다. 건너뛴 것은 통과가 아니다. → isolation.test.ts 머리말
 */
import { afterAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasRealDatabase();

const A = "verify-billing-a";
const B = "verify-billing-b";
const referenceHash = () => randomBytes(32).toString("hex");
const HASH_A = referenceHash();
const HASH_B = referenceHash();

async function cleanup(): Promise<void> {
  const { withSystem } = await import("@/lib/db/tx");
  await withSystem(async (tx) => {
    await tx.execute(sql`DELETE FROM booth WHERE slug IN (${A}, ${B})`);
  });
}

describe.skipIf(!HAS_DB)("결제 원장 격리 — 실 DB", () => {
  afterAll(cleanup);

  /** 부스 2개 + owner 2명 + 각 부스의 checkout 1건 */
  async function seed(): Promise<{ a: string; b: string; ownerA: string; ownerB: string }> {
    const { withSystem } = await import("@/lib/db/tx");
    await cleanup();
    return withSystem(async (tx) => {
      const booths = (await tx.execute(sql`
        INSERT INTO booth (name, slug) VALUES ('결제검증A', ${A}), ('결제검증B', ${B})
        RETURNING id, slug
      `)) as unknown as { id: string; slug: string }[];
      const a = booths.find((row) => row.slug === A)?.id;
      const b = booths.find((row) => row.slug === B)?.id;
      if (!a || !b) throw new Error("검증용 부스를 만들지 못했습니다.");

      const accounts = (await tx.execute(sql`
        INSERT INTO account (booth_id, name, email, password_hash, role)
        VALUES (${a}, '결제검증A', ${`${A}@example.test`}, 'x', 'owner'),
               (${b}, '결제검증B', ${`${B}@example.test`}, 'x', 'owner')
        RETURNING id, booth_id
      `)) as unknown as { id: string; booth_id: string }[];
      const ownerA = accounts.find((row) => row.booth_id === a)?.id;
      const ownerB = accounts.find((row) => row.booth_id === b)?.id;
      if (!ownerA || !ownerB) throw new Error("검증용 계정을 만들지 못했습니다.");

      for (const [boothId, accountId, hash] of [[a, ownerA, HASH_A], [b, ownerB, HASH_B]] as const) {
        await tx.execute(sql`
          INSERT INTO billing_checkout
            (booth_id, account_id, plan_key, expected_amount, festival_start, period_start, period_end,
             reference_hash, expires_at)
          VALUES (${boothId}, ${accountId}, 'festival', 19900, CURRENT_DATE,
                  now(), now() + interval '3 days', ${hash}, now() + interval '1 hour')
        `);
      }
      return { a, b, ownerA, ownerB };
    });
  }

  const owner = (boothId: string, accountId: string) =>
    ({ type: "account", boothId, accountId, role: "owner" }) as const;
  const staff = (boothId: string, accountId: string) =>
    ({ type: "account", boothId, accountId, role: "staff" }) as const;

  it("owner 는 자기 부스 결제만 본다 — 남의 부스 결제는 0건", async () => {
    const { a, b, ownerA } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const rows = (await withBooth(owner(a, ownerA), (tx) =>
      tx.execute(sql`SELECT booth_id, reference_hash FROM billing_checkout`),
    )) as unknown as { booth_id: string; reference_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.booth_id).toBe(a);
    expect(rows.some((row) => row.booth_id === b), "남의 부스 결제가 보입니다").toBe(false);
  });

  it("staff 는 결제를 아예 보지 못한다 (금액·환불은 owner 의 정보다)", async () => {
    const { a, ownerA } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const rows = (await withBooth(staff(a, ownerA), (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM billing_checkout`),
    )) as unknown as { c: number }[];
    expect(rows[0]?.c, "staff 에게 결제가 보입니다").toBe(0);
  });

  it("owner 는 결제 상태를 스스로 완료로 바꿀 수 없다 — 돈 없이 이용권을 켜지 못한다", async () => {
    const { a, ownerA } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const rows = (await withBooth(owner(a, ownerA), (tx) =>
      tx.execute(sql`UPDATE billing_checkout SET status = 'completed' RETURNING id`),
    )) as unknown as { id: string }[];
    // UPDATE 정책이 없으므로 대상 행이 0건이다 (에러가 아니라 "아무것도 안 바뀜")
    expect(rows, "owner 가 결제 상태를 고칠 수 있습니다").toHaveLength(0);
  });

  it("owner 는 남의 부스 이름으로 결제를 만들 수 없다", async () => {
    const { a, b, ownerA } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(
      withBooth(owner(a, ownerA), (tx) =>
        tx.execute(sql`
          INSERT INTO billing_checkout
            (booth_id, account_id, plan_key, expected_amount, festival_start, period_start, period_end,
             reference_hash, expires_at)
          VALUES (${b}, ${ownerA}, 'festival', 19900, CURRENT_DATE,
                  now(), now() + interval '3 days', ${referenceHash()}, now() + interval '1 hour')
        `),
      ),
      "남의 부스 결제를 만들 수 있습니다 — WITH CHECK 가 없습니다",
    ).rejects.toThrow();
  });

  it("한 부스에 열린 결제는 하나뿐이다 — 이중 결제를 DB 가 막는다", async () => {
    const { a, ownerA } = await seed();
    const { withSystem } = await import("@/lib/db/tx");
    await expect(
      withSystem((tx) =>
        tx.execute(sql`
          INSERT INTO billing_checkout
            (booth_id, account_id, plan_key, expected_amount, festival_start, period_start, period_end,
             reference_hash, expires_at)
          VALUES (${a}, ${ownerA}, 'one-day', 9900, CURRENT_DATE,
                  now(), now() + interval '1 day', ${referenceHash()}, now() + interval '1 hour')
        `),
      ),
      "같은 부스에 열린 결제가 둘 생깁니다",
    ).rejects.toThrow();
  });

  it("거래 원장은 owner 도 system 도 고치거나 지우지 못한다 (덧붙이기만)", async () => {
    const { a, ownerA } = await seed();
    const { withSystem, withBooth } = await import("@/lib/db/tx");
    await withSystem((tx) =>
      tx.execute(sql`
        INSERT INTO billing_transaction
          (booth_id, provider_event_id, merchant_uid, kind, amount, occurred_at)
        VALUES (${a}, 'evt_isolation_1', 'mu_isolation_1', 'payment', 19900, now())
      `),
    );
    // 앱 역할에 UPDATE·DELETE 권한 자체가 없다 → 에러로 막힌다
    await expect(
      withSystem((tx) => tx.execute(sql`UPDATE billing_transaction SET amount = 1 WHERE booth_id = ${a}`)),
      "거래 원장을 고칠 수 있습니다",
    ).rejects.toThrow();
    await expect(
      withSystem((tx) => tx.execute(sql`DELETE FROM billing_transaction WHERE booth_id = ${a}`)),
      "거래 원장을 지울 수 있습니다",
    ).rejects.toThrow();
    const rows = (await withBooth(owner(a, ownerA), (tx) =>
      tx.execute(sql`SELECT amount FROM billing_transaction`),
    )) as unknown as { amount: number }[];
    expect(rows[0]?.amount).toBe(19900);
  });

  it("같은 공급자 이벤트는 원장에 한 줄만 남는다", async () => {
    const { a } = await seed();
    const { withSystem } = await import("@/lib/db/tx");
    const insert = () =>
      withSystem((tx) =>
        tx.execute(sql`
          INSERT INTO billing_transaction
            (booth_id, provider_event_id, merchant_uid, kind, amount, occurred_at)
          VALUES (${a}, 'evt_isolation_dup', 'mu_isolation_dup', 'payment', 19900, now())
        `),
      );
    await insert();
    await expect(insert(), "같은 이벤트가 두 번 기록됩니다").rejects.toThrow();
  });

  it("메일 대기열은 부스 화면에 보이지 않는다 (system 전용)", async () => {
    const { a, ownerA } = await seed();
    const { withSystem, withBooth } = await import("@/lib/db/tx");
    await withSystem((tx) =>
      tx.execute(sql`
        INSERT INTO email_outbox (booth_id, account_id, template, dedupe_key)
        VALUES (${a}, ${ownerA}, 'subscription-activated', 'dedupe-isolation-1')
      `),
    );
    const rows = (await withBooth(owner(a, ownerA), (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM email_outbox`),
    )) as unknown as { c: number }[];
    expect(rows[0]?.c, "owner 에게 메일 대기열이 보입니다").toBe(0);
  });

  it("컨텍스트가 없으면 결제가 하나도 보이지 않는다", async () => {
    await seed();
    const { getDb } = await import("@/lib/db/client");
    const rows = (await getDb().transaction((tx: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM billing_checkout`),
    )) as unknown as { c: number }[];
    expect(rows[0]?.c, "컨텍스트 없이 결제가 보입니다").toBe(0);
  });
});

describe.skipIf(!HAS_DB)("탈퇴해도 결제 기록은 5년 남는다 (결정 #9 A안)", () => {
  const SLUG = "verify-billing-purge";
  const EMAIL = "verify-billing-purge@example.invalid";

  async function cleanup(): Promise<void> {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM legal_billing_record WHERE provider_ref LIKE 'evt_purge_%'`);
      await tx.execute(sql`DELETE FROM withdrawal_request WHERE booth_id IN (SELECT id FROM booth WHERE slug = ${SLUG})`);
      await tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`);
    });
  }

  afterAll(cleanup);

  it("부스를 지우기 전에 거래 단위(금액·환불·merchantUid)를 옮긴다", async () => {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    const { processDueWithdrawals } = await import("@/lib/withdrawal/service");

    const seeded = await withSystem(async (tx) => {
      const booths = (await tx.execute(
        sql`INSERT INTO booth (name, slug) VALUES ('결제보존검증', ${SLUG}) RETURNING id`,
      )) as unknown as { id: string }[];
      const boothId = booths[0]!.id;
      const accounts = (await tx.execute(sql`
        INSERT INTO account (booth_id, name, email, password_hash, role)
        VALUES (${boothId}, '보존검증', ${EMAIL}, 'x', 'owner') RETURNING id
      `)) as unknown as { id: string }[];
      const accountId = accounts[0]!.id;
      const checkouts = (await tx.execute(sql`
        INSERT INTO billing_checkout
          (booth_id, account_id, plan_key, expected_amount, festival_start, period_start, period_end,
           reference_hash, status, merchant_uid, expires_at)
        VALUES (${boothId}, ${accountId}, 'festival', 19900, CURRENT_DATE,
                now(), now() + interval '3 days', ${referenceHash()}, 'completed', 'mu_purge_1',
                now() + interval '1 hour')
        RETURNING id
      `)) as unknown as { id: string }[];
      const checkoutId = checkouts[0]!.id;
      await tx.execute(sql`
        INSERT INTO billing_transaction
          (booth_id, checkout_id, provider_event_id, merchant_uid, kind, amount, occurred_at)
        VALUES (${boothId}, ${checkoutId}, 'evt_purge_pay', 'mu_purge_1', 'payment', 19900, now()),
               (${boothId}, ${checkoutId}, 'evt_purge_refund', 'mu_purge_1', 'refund', 19900, now())
      `);
      // 파기 기한이 이미 지난 부스 탈퇴 요청 — 다음 처리에서 바로 지워진다
      await tx.execute(sql`
        INSERT INTO withdrawal_request (scope, mode, status, account_id, booth_id, purge_at, idempotency_key)
        VALUES ('booth', 'immediate', 'pending', ${accountId}, ${boothId}, now() - interval '1 minute',
                ${`purge-billing-${Date.now()}`})
      `);
      return { boothId };
    });

    // 다른 테스트 파일도 같은 큐를 돌린다. 우리 요청이 처리될 때까지 몇 번 더 돌린다.
    for (let i = 0; i < 5; i += 1) {
      await processDueWithdrawals(20);
      const [left] = (await withSystem((tx) =>
        tx.execute(sql`SELECT count(*)::int AS c FROM booth WHERE slug = ${SLUG}`),
      )) as unknown as { c: number }[];
      if (left?.c === 0) break;
    }

    const rows = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT provider_ref, kind, amount, currency, merchant_uid,
               retention_until > now() + interval '4 years' AS keeps_five_years
        FROM legal_billing_record WHERE provider_ref LIKE 'evt_purge_%' ORDER BY provider_ref
      `),
    )) as unknown as {
      provider_ref: string; kind: string; amount: number; currency: string;
      merchant_uid: string; keeps_five_years: boolean;
    }[];
    expect(rows.map((row) => [row.provider_ref, row.kind, row.amount])).toEqual([
      ["evt_purge_pay", "payment", 19900],
      ["evt_purge_refund", "refund", 19900],
    ]);
    expect(rows.every((row) => row.merchant_uid === "mu_purge_1")).toBe(true);
    expect(rows.every((row) => row.currency === "KRW")).toBe(true);
    expect(rows.every((row) => row.keeps_five_years), "보존 기한이 5년이 아닙니다").toBe(true);

    // 부스와 결제 원장은 사라졌지만 법정 기록은 남는다
    const left = (await withSystem((tx) =>
      tx.execute(sql`
        SELECT (SELECT count(*)::int FROM booth WHERE slug = ${SLUG}) AS booths,
               (SELECT count(*)::int FROM billing_transaction WHERE booth_id = ${seeded.boothId}) AS txns
      `),
    )) as unknown as { booths: number; txns: number }[];
    expect(left[0]?.booths, "부스가 남아 있습니다").toBe(0);
    expect(left[0]?.txns, "결제 원장이 남아 있습니다").toBe(0);
  });
});

// 커넥션은 파일의 모든 describe 가 끝난 뒤 한 번만 닫는다.
afterAll(async () => {
  if (!HAS_DB) return;
  const { getSqlClient } = await import("@/lib/db/client");
  await getSqlClient().end({ timeout: 5 });
});
