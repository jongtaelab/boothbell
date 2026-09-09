/**
 * ★ 부스 격리 — 실 DB 로 실제로 뚫어 본다.
 *
 * `no-raw-db.test.ts` 는 소스 규칙만 본다. RLS 는 DB 안에서만 동작하므로
 * **정적 검사로는 절대 잡을 수 없다.** 그래서 이 파일이 따로 있다.
 *
 * 왜 필요한가 —
 * 2026.09.09 첫 적용에서 정책 37개를 다 넣고도 격리가 0이었다.
 * 원인은 정책이 아니라 **접속 역할**이었다 (Supabase 의 postgres 는 BYPASSRLS).
 * 사람이 한 번 확인하고 끝내면 **다음에 깨져도 아무도 모른다.**
 *   → docs/08-architecture.md §13.1.1 · §13.4
 *
 * ⚠️ DATABASE_URL 이 없으면 **건너뛴다.** CI 에는 실 DB 가 없다.
 *    건너뛴 것은 통과가 아니다. ci.yml 첫머리에도 적어뒀다.
 *
 * 앱이 실제로 쓰는 경로(withBooth · withSystem)를 그대로 지난다.
 * SQL 을 직접 치면 "SQL 은 되는데 앱 코드는 안 되는" 경우를 놓친다.
 */
import { afterAll, describe, expect, it } from "vitest";
import { sql, type SQL } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();

const HAS_DB = hasRealDatabase();
if (!HAS_DB) {
  console.warn(
    "\n⚠️  부스 격리 테스트를 건너뜁니다 — DATABASE_URL 에 실 DB 가 없습니다.\n" +
    "   건너뛴 것은 통과가 아닙니다. 격리는 DB 안에서만 검증할 수 있습니다.\n" +
    "   로컬에서 .env.local 을 채우고 다시 실행하세요.\n",
  );
}

const A = "verify-isolation-a";
const B = "verify-isolation-b";

/** 테스트가 만든 부스만 지운다. 다른 데이터는 건드리지 않는다. */
async function cleanup(): Promise<void> {
  const { withSystem } = await import("@/lib/db/tx");
  await withSystem(async (tx) => {
    await tx.execute(sql`DELETE FROM booth WHERE slug IN (${A}, ${B})`);
  });
}

describe.skipIf(!HAS_DB)("부스 격리 — 실 DB", () => {
  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  /** 부스 2개를 만들고 id 를 돌려준다. */
  async function seed(): Promise<{ a: string; b: string }> {
    const { withSystem } = await import("@/lib/db/tx");
    await cleanup();
    return withSystem(async (tx) => {
      const rows = await tx.execute(sql`
        INSERT INTO booth (name, slug) VALUES ('격리검증A', ${A}), ('격리검증B', ${B})
        RETURNING id, slug
      `);
      const list = rows as unknown as { id: string; slug: string }[];
      const a = list.find((r) => r.slug === A)?.id;
      const b = list.find((r) => r.slug === B)?.id;
      if (!a || !b) throw new Error("검증용 부스를 만들지 못했습니다.");
      return { a, b };
    });
  }

  it("접속 역할에 BYPASSRLS 가 없다", async () => {
    // 이게 켜져 있으면 아래 검사가 전부 무의미하다. 원인을 직접 감시한다.
    const { withSystem } = await import("@/lib/db/tx");
    const [row] = (await withSystem((tx) =>
      tx.execute(sql`SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user`),
    )) as unknown as { rolbypassrls: boolean; rolsuper: boolean }[];
    expect(row?.rolbypassrls, "DATABASE_URL 이 BYPASSRLS 역할입니다 — RLS 가 전부 무시됩니다").toBe(false);
    expect(row?.rolsuper, "DATABASE_URL 이 superuser 입니다").toBe(false);
  });

  it("내 부스는 보인다 (양성 대조)", async () => {
    // ★ 이 검사가 없으면 아래 "0" 이 격리 때문인지 컨텍스트가 없어서인지 구분할 수 없다.
    const { a } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const [row] = (await withBooth({ type: "account", boothId: a, accountId: a, role: "owner" }, (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM booth`),
    )) as unknown as { c: number }[];
    expect(row?.c).toBe(1);
  });

  it("남의 부스는 보이지 않는다", async () => {
    const { a } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const [row] = (await withBooth({ type: "account", boothId: a, accountId: a, role: "owner" }, (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM booth WHERE slug = ${B}`),
    )) as unknown as { c: number }[];
    expect(row?.c, "남의 부스가 보입니다 — 격리가 깨졌습니다").toBe(0);
  });

  it("남의 부스에는 쓸 수 없다", async () => {
    const { a, b } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(
      withBooth({ type: "account", boothId: a, accountId: a, role: "owner" }, (tx) =>
        tx.execute(sql`
          INSERT INTO "order" (booth_id, service_date, queue_number, total_amount, idempotency_key)
          VALUES (${b}, CURRENT_DATE, 9999, 1000, 'isolation-probe')
        `),
      ),
      "남의 부스에 주문을 넣을 수 있습니다 — WITH CHECK 가 없습니다",
    ).rejects.toThrow();
  });

  it("컨텍스트가 없으면 아무것도 보이지 않는다", async () => {
    await seed();
    const { getDb } = await import("@/lib/db/client");
    // 일부러 withBooth 를 쓰지 않는다 — 컨텍스트 없는 접근을 재현한다.
    const [row] = (await getDb().transaction((tx: { execute: (q: SQL) => Promise<unknown> }) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM booth`),
    )) as unknown as { c: number }[];
    expect(row?.c, "컨텍스트 없이 부스가 보입니다 — 기본이 차단이 아닙니다").toBe(0);
  });

  it("키오스크는 감사 로그를 볼 수 없다", async () => {
    const { a } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const [row] = (await withBooth({ type: "kiosk", boothId: a, kioskId: a, mode: "order" }, (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM audit_log`),
    )) as unknown as { c: number }[];
    expect(row?.c, "키오스크가 감사 로그를 봅니다").toBe(0);
  });

  it("감사 로그는 지울 수 없다", async () => {
    // 책임 추적이 목적이라 사후 조작 경로를 만들지 않는다. (04 §5)
    const { a } = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(
      withBooth({ type: "account", boothId: a, accountId: a, role: "owner" }, (tx) =>
        tx.execute(sql`DELETE FROM audit_log`),
      ),
      "감사 로그를 지울 수 있습니다",
    ).rejects.toThrow();
  });
});
