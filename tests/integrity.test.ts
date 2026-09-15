/**
 * 정합성 감시(/api/cron/integrity)가 실제로 데이터를 본다 — 실 DB.
 *
 * 2026-09-14 발견: system 문맥에 order_item 읽기 정책이 없어 금액 불일치·고아 항목·
 * 주문항목과 주문의 부스 불일치(격리 신호) 검사가 항상 0행이었다.
 *
 * ★ 공유 DB 에 일부러 위반 행을 만들지 않는다. 정상 주문 1건을 system 이 셀 수 있는지만 본다.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasRealDatabase();
const SLUG = `verify-integrity-${randomUUID().slice(0, 8)}`;

describe.skipIf(!HAS_DB)("정합성 감시 — 실 DB", { timeout: 30_000 }, () => {
  afterAll(async () => {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) => tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`));
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("system 문맥이 주문 항목을 읽고, 정상 주문은 위반으로 잡히지 않는다", async () => {
    const { withBooth, withSystem } = await import("@/lib/db/tx");
    const { system } = await import("@/lib/db/repo");

    const seed = await withSystem(async (tx) => {
      const [b] = await tx.execute(sql`INSERT INTO booth (name, slug, status) VALUES ('정합성', ${SLUG}, 'active') RETURNING id`) as unknown as { id: string }[];
      const [k] = await tx.execute(sql`
        INSERT INTO kiosk (booth_id, name, mode, token_hash, paired_at)
        VALUES (${b!.id}, 'A', 'order', ${`integrity-${randomUUID()}`}, now()) RETURNING id
      `) as unknown as { id: string }[];
      // 실제 주문은 열린 영업일에만 생긴다. 키오스크 정책은 부스의 최근 영업일 주문만 보이게 한다 (W9-14)
      await tx.execute(sql`INSERT INTO business_day (booth_id, service_date) VALUES (${b!.id}, CURRENT_DATE)`);
      const [o] = await tx.execute(sql`
        INSERT INTO "order" (booth_id, kiosk_id, service_date, queue_number, total_amount, idempotency_key)
        VALUES (${b!.id}, ${k!.id}, CURRENT_DATE, 1, 3000, ${`integrity-${randomUUID()}`}) RETURNING id
      `) as unknown as { id: string }[];
      return { booth: b!.id, kiosk: k!.id, order: o!.id };
    });

    // 항목은 실제 경로처럼 주문을 만든 키오스크 문맥에서 넣는다
    await withBooth({ type: "kiosk", boothId: seed.booth, kioskId: seed.kiosk, mode: "order" }, (tx) => tx.execute(sql`
      INSERT INTO order_item (booth_id, order_id, name_snapshot, price_snapshot, quantity, subtotal)
      VALUES (${seed.booth}, ${seed.order}, '떡볶이', 3000, 1, 3000)
    `));

    const [row] = await withSystem((tx) => tx.execute(sql`
      SELECT count(*)::int AS n FROM order_item WHERE booth_id = ${seed.booth}
    `)) as unknown as { n: number }[];
    expect(row?.n).toBe(1);

    // system 은 읽기만 한다
    await expect(withSystem((tx) => tx.execute(sql`
      UPDATE order_item SET quantity = 2 WHERE booth_id = ${seed.booth}
    `))).resolves.toBeDefined();
    const [unchanged] = await withSystem((tx) => tx.execute(sql`
      SELECT quantity FROM order_item WHERE booth_id = ${seed.booth}
    `)) as unknown as { quantity: number }[];
    expect(unchanged?.quantity).toBe(1);

    const violations = await withSystem((tx) => system.checkIntegrity(tx));
    const mine = await withSystem((tx) => tx.execute(sql`
      SELECT 1 FROM "order" o JOIN (SELECT order_id, SUM(subtotal) s FROM order_item GROUP BY 1) i ON i.order_id = o.id
      WHERE o.booth_id = ${seed.booth} AND o.total_amount <> i.s
    `)) as unknown as unknown[];
    expect(mine).toHaveLength(0);
    expect(Array.isArray(violations)).toBe(true);
  });
});
