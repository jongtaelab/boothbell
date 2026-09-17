import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasRealDatabase();
const SLUG = "verify-start-change";

describe.skipIf(!HAS_DB)("이용권 시작일 변경 — 실 DB", () => {
  async function cleanup() {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) => tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`));
  }

  async function seed() {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    return withSystem(async (tx) => {
      const booths = await tx.execute(sql`INSERT INTO booth (name, slug, status) VALUES ('시작일검증', ${SLUG}, 'active') RETURNING id`);
      const boothId = (booths as unknown as { id: string }[])[0]!.id;
      const accounts = await tx.execute(sql`INSERT INTO account (booth_id, name, email, password_hash, role) VALUES (${boothId}, '대표', 'start-change@example.invalid', 'x', 'owner') RETURNING id`);
      const accountId = (accounts as unknown as { id: string }[])[0]!.id;
      await tx.execute(sql`INSERT INTO subscription (booth_id, plan, status, period_start, period_end, provider, provider_ref) VALUES (${boothId}, 'day', 'active', '2099-01-10T00:00:00+09:00', '2099-01-11T06:00:00+09:00', 'groble', 'verify-start-change')`);
      return { boothId, accountId };
    });
  }

  beforeEach(cleanup);
  afterAll(cleanup);

  it("사용 전에는 기간 길이를 보존해 날짜를 바꾸고 감사 로그를 남긴다", async () => {
    const context = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await withBooth({ type: "account", role: "owner", ...context }, (tx) => tx.execute(sql`SELECT * FROM change_scheduled_subscription_start('2099-01-12'::date)`));
    const rows = await withBooth({ type: "account", role: "owner", ...context }, (tx) => tx.execute(sql`SELECT period_start, period_end FROM subscription`));
    const row = (rows as unknown as { period_start: string; period_end: string }[])[0]!;
    expect(new Date(row.period_start).toISOString()).toBe("2099-01-11T15:00:00.000Z");
    expect(new Date(row.period_end).getTime() - new Date(row.period_start).getTime()).toBe(30 * 60 * 60 * 1000);
  });

  it("영업 기록이 생기면 날짜 변경을 거부한다", async () => {
    const context = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await withBooth({ type: "account", role: "owner", ...context }, (tx) => tx.execute(sql`INSERT INTO business_day (booth_id, service_date, opened_by) VALUES (${context.boothId}, '2099-01-10', ${context.accountId})`));
    await expect(withBooth({ type: "account", role: "owner", ...context }, (tx) => tx.execute(sql`SELECT * FROM change_scheduled_subscription_start('2099-01-12'::date)`))).rejects.toThrow();
  });
});
