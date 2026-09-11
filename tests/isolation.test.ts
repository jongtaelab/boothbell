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

  /* ── 인증 테이블 (2026.09.10) ────────────────────────────────────────── */

  type Ids = { a: string; b: string; accA: string; accB: string; sesA: string; sesB: string };

  /** 부스 A·B 에 계정·세션·재설정 링크를 하나씩. 부스를 지우면 전부 따라 지워진다 (CASCADE). */
  async function seedAuth(): Promise<Ids> {
    const { a, b } = await seed();
    const { withSystem } = await import("@/lib/db/tx");
    return withSystem(async (tx) => {
      const acc = (await tx.execute(sql`
        INSERT INTO account (booth_id, email, password_hash, role, name) VALUES
          (${a}, 'verify-isolation-a@example.invalid', 'x', 'owner', 'A'),
          (${b}, 'verify-isolation-b@example.invalid', 'x', 'owner', 'B')
        RETURNING id, booth_id
      `)) as unknown as { id: string; booth_id: string }[];
      const accA = acc.find((r) => r.booth_id === a)!.id;
      const accB = acc.find((r) => r.booth_id === b)!.id;
      const ses = (await tx.execute(sql`
        INSERT INTO session (booth_id, account_id, token_hash, expires_at) VALUES
          (${a}, ${accA}, ${"iso-a-" + a}, now() + interval '1 day'),
          (${b}, ${accB}, ${"iso-b-" + b}, now() + interval '1 day')
        RETURNING id, booth_id
      `)) as unknown as { id: string; booth_id: string }[];
      await tx.execute(sql`
        INSERT INTO password_reset (booth_id, account_id, token_hash, expires_at)
        VALUES (${a}, ${accA}, ${"iso-reset-" + a}, now() + interval '30 minutes')
      `);
      return {
        a, b, accA, accB,
        sesA: ses.find((r) => r.booth_id === a)!.id,
        sesB: ses.find((r) => r.booth_id === b)!.id,
      };
    });
  }

  /** drizzle 0.45 는 DB 에러를 "Failed query" 로 감싼다. 진짜 이유는 cause 에 있다. */
  async function rejectionReason(p: Promise<unknown>): Promise<string> {
    try { await p; return "(거부되지 않음)"; } catch (e) {
      const err = e as { message?: string; cause?: { message?: string } };
      return `${err.message ?? ""} | ${err.cause?.message ?? ""}`;
    }
  }

  const ownerOf = (boothId: string, accountId: string) =>
    ({ type: "account", boothId, accountId, role: "owner" }) as const;

  async function countAs(ctx: Parameters<typeof import("@/lib/db/tx").withBooth>[0], q: SQL): Promise<number> {
    const { withBooth } = await import("@/lib/db/tx");
    const [row] = (await withBooth(ctx, (tx) => tx.execute(q))) as unknown as { c: number }[];
    return row?.c ?? -1;
  }

  it("세션 — 내 부스 것만 보이고 남의 부스 것은 0행", async () => {
    const ids = await seedAuth();
    // 양성 대조: 내 세션은 보인다
    expect(await countAs(ownerOf(ids.a, ids.accA), sql`SELECT count(*)::int AS c FROM session`)).toBe(1);
    expect(
      await countAs(ownerOf(ids.a, ids.accA), sql`SELECT count(*)::int AS c FROM session WHERE booth_id = ${ids.b}`),
      "남의 부스 세션이 보입니다",
    ).toBe(0);
  });

  it("세션 — 키오스크는 볼 수 없다", async () => {
    const ids = await seedAuth();
    expect(await countAs({ type: "kiosk", boothId: ids.a, kioskId: ids.a, mode: "order" },
      sql`SELECT count(*)::int AS c FROM session`)).toBe(0);
  });

  it("세션 — 계정은 세션을 만들 수 없다 (위조 방지)", async () => {
    // 만들 수 있으면 staff 가 토큰을 스스로 정해 owner 세션을 심는다
    const ids = await seedAuth();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(
      withBooth(ownerOf(ids.a, ids.accA), (tx) => tx.execute(sql`
        INSERT INTO session (booth_id, account_id, token_hash, expires_at)
        VALUES (${ids.a}, ${ids.accA}, 'forged', now() + interval '1 day')
      `)),
      "계정이 세션을 직접 만들 수 있습니다",
    ).rejects.toThrow();
  });

  it("세션 — 누구의 세션인지(account_id)는 바꿀 수 없다 (컬럼 권한)", async () => {
    const ids = await seedAuth();
    const { withBooth, withSystem } = await import("@/lib/db/tx");
    expect(
      await rejectionReason(withBooth(ownerOf(ids.a, ids.accA), (tx) =>
        tx.execute(sql`UPDATE session SET account_id = ${ids.accA} WHERE id = ${ids.sesA}`))),
      "account 가 session.account_id 를 바꿀 수 있습니다",
    ).toMatch(/permission denied for table session/);
    // system 도 못 바꾼다 — 로그인 경로에서 실수해도 남의 세션을 뺏지 못하게
    expect(
      await rejectionReason(withSystem((tx) =>
        tx.execute(sql`UPDATE session SET token_hash = 'x' WHERE id = ${ids.sesA}`))),
      "system 이 session.token_hash 를 바꿀 수 있습니다",
    ).toMatch(/permission denied for table session/);
    // 양성 대조: 끊기(revoked_at)는 된다
    await withBooth(ownerOf(ids.a, ids.accA), (tx) =>
      tx.execute(sql`UPDATE session SET revoked_at = now() WHERE id = ${ids.sesA}`));
  });

  it("세션 — 남의 부스 세션은 끊을 수 없다", async () => {
    const ids = await seedAuth();
    const { withBooth, withSystem } = await import("@/lib/db/tx");
    await withBooth(ownerOf(ids.a, ids.accA), (tx) =>
      tx.execute(sql`UPDATE session SET revoked_at = now() WHERE id = ${ids.sesB}`));
    const [row] = (await withSystem((tx) =>
      tx.execute(sql`SELECT revoked_at FROM session WHERE id = ${ids.sesB}`),
    )) as unknown as { revoked_at: Date | null }[];
    expect(row?.revoked_at, "남의 부스 세션이 끊겼습니다").toBeNull();
  });

  it("재설정 링크 — 계정·키오스크 모두 0행 (system 만)", async () => {
    const ids = await seedAuth();
    expect(await countAs(ownerOf(ids.a, ids.accA), sql`SELECT count(*)::int AS c FROM password_reset`)).toBe(0);
    expect(await countAs({ type: "kiosk", boothId: ids.a, kioskId: ids.a, mode: "order" },
      sql`SELECT count(*)::int AS c FROM password_reset`)).toBe(0);
    // 양성 대조: system 은 본다
    const { withSystem } = await import("@/lib/db/tx");
    const [row] = (await withSystem((tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM password_reset WHERE booth_id = ${ids.a}`),
    )) as unknown as { c: number }[];
    expect(row?.c).toBe(1);
  });

  it("감사 로그 — system 은 인증 기록(auth.*)만 읽는다", async () => {
    const { a } = await seed();
    const { withSystem } = await import("@/lib/db/tx");
    // 인증이 아닌 기록 하나 · 인증 기록 하나. 감사 로그는 지울 수 없어 테스트마다 두 줄씩 남는다.
    await withSystem((tx) => tx.execute(sql`
      INSERT INTO audit_log (booth_id, actor_type, action, ip)
      VALUES (${a}, 'system', 'test.isolation', 'isolation-probe'),
             (${a}, 'system', 'auth.isolation_probe', 'isolation-probe')
    `));
    const rows = (await withSystem((tx) => tx.execute(sql`
      SELECT action FROM audit_log WHERE booth_id = ${a}
    `))) as unknown as { action: string }[];
    expect(rows.some((r) => r.action === "auth.isolation_probe"), "양성 대조 — 인증 기록이 안 보입니다").toBe(true);
    expect(rows.some((r) => !r.action.startsWith("auth.")), "system 이 인증 외 감사 기록을 봅니다").toBe(false);
  });
});
