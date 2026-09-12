/** 실제 DB에서 주문·상태·마감·문자 quota의 경쟁 조건을 검증한다. 외부 발송은 하지 않는다. */
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasRealDatabase();
const SLUG = "verify-backend-concurrency";
const SERVICE_DATE = "2026-09-12";

async function system<T>(fn: (tx: import("@/lib/db/tx").Tx) => Promise<T>): Promise<T> {
  const { withSystem } = await import("@/lib/db/tx");
  return withSystem(fn);
}

async function cleanup(): Promise<void> {
  await system((tx) => tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`).then(() => undefined));
}

describe.skipIf(!HAS_DB)("백엔드 동시성 — 실 DB", { timeout: 120_000 }, () => {
  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("멱등 20건·주문 100건·상태 2건·마감 2건·문자 quota 100건 경쟁을 직렬화한다", async () => {
    await cleanup();
    const base = await system(async (tx) => {
      const [booth] = await tx.execute(sql`
        INSERT INTO booth (name, slug, status, notify_enabled, notify_daily_limit, account_holder, bank_name, account_number_enc)
        VALUES ('동시성 검증', ${SLUG}, 'active', true, 50, '검증', '테스트 은행', 'test-ciphertext') RETURNING id
      `) as unknown as { id: string }[];
      if (!booth) throw new Error("seed booth failed");
      const [owner] = await tx.execute(sql`
        INSERT INTO account (booth_id, email, password_hash, role, name, email_verified)
        VALUES (${booth.id}, 'concurrency@example.invalid', 'test-hash', 'owner', '검증', true)
        RETURNING id
      `) as unknown as { id: string }[];
      if (!owner) throw new Error("seed owner failed");
      const kiosks = await tx.execute(sql`
        INSERT INTO kiosk (booth_id, name, mode, token_hash, paired_at) VALUES
          (${booth.id}, 'K1', 'order', 'concurrency-k1', now()),
          (${booth.id}, 'K2', 'order', 'concurrency-k2', now()),
          (${booth.id}, 'K3', 'order', 'concurrency-k3', now()),
          (${booth.id}, 'K4', 'order', 'concurrency-k4', now())
        RETURNING id
      `) as unknown as { id: string }[];
      await tx.execute(sql`
        INSERT INTO business_day (booth_id, service_date, opened_by, opening_cash)
        VALUES (${booth.id}, ${SERVICE_DATE}, ${owner.id}, 0)
      `);
      return { boothId: booth.id, ownerId: owner.id, kioskIds: kiosks.map((k) => k.id) };
    });

    const { withBooth } = await import("@/lib/db/tx");
    const ownerCtx = { type: "account" as const, boothId: base.boothId, accountId: base.ownerId, role: "owner" as const };
    const [menu] = await withBooth(ownerCtx, (tx) => tx.execute(sql`
      INSERT INTO menu_item (booth_id, name, price) VALUES (${base.boothId}, '동시성 메뉴', 1000) RETURNING id
    `)) as unknown as { id: string }[];
    if (!menu) throw new Error("seed menu failed");

    const { businessDay, orders, notifications } = await import("@/lib/db/repo");
    const kioskCtx = (index: number) => ({
      type: "kiosk" as const, boothId: base.boothId,
      kioskId: base.kioskIds[index % base.kioskIds.length]!, mode: "order" as const,
    });
    const create = (index: number, key: string) => withBooth(kioskCtx(index), (tx) => orders.createOrder(tx, {
      serviceDate: SERVICE_DATE,
      lines: [{ menuItemId: menu.id, quantity: 1 }],
      idempotencyKey: key,
      paymentMethod: "transfer",
    }));

    const same = await Promise.all(Array.from({ length: 20 }, () => create(0, "same-key")));
    expect(new Set(same.map((r) => r.order.id)).size).toBe(1);
    expect(same.filter((r) => !r.deduped)).toHaveLength(1);

    const bulk = await Promise.all(Array.from({ length: 100 }, (_, i) => create(i, `bulk-${i}`)));
    expect(new Set(bulk.map((r) => r.order.id)).size).toBe(100);
    expect(new Set([...same, ...bulk].map((r) => r.order.queueNumber)).size).toBe(101);

    const target = bulk[0]!.order.id;
    const transition = (from: "PENDING" | "PAID", to: "PAID" | "CANCELLED", reason?: string) =>
      withBooth(ownerCtx, async (tx) => {
        const current = await orders.getForUpdate(tx, target);
        if (!current || current.status !== from) throw new Error("concurrent transition lost");
        return orders.changeStatus(tx, { orderId: target, from, to, orderSteps: 3, reason });
      });
    const statusRace = await Promise.allSettled([
      transition("PENDING", "PAID"),
      transition("PENDING", "PAID"),
    ]);
    expect(statusRace.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(statusRace.filter((r) => r.status === "rejected")).toHaveLength(1);
    await transition("PAID", "CANCELLED", "동시성 테스트");

    await system(async (tx) => {
      await tx.execute(sql`
        INSERT INTO "order" (booth_id, kiosk_id, service_date, queue_number, total_amount, status,
          idempotency_key, phone_enc, notify_consent, notify_status)
        SELECT ${base.boothId}, ${base.kioskIds[0]}, ${SERVICE_DATE}, 1000 + n, 1000, 'COMPLETED',
          'notify-' || n, 'test-ciphertext', true, 'pending'
        FROM generate_series(1, 100) AS n
      `);
      await tx.execute(sql`
        INSERT INTO notification_outbox (booth_id, order_id)
        SELECT booth_id, id FROM "order" WHERE booth_id=${base.boothId} AND idempotency_key LIKE 'notify-%'
      `);
    });
    const { notificationSystem } = await import("@/lib/notify/system");
    const claims = await Promise.all(Array.from({ length: 100 }, () =>
      notificationSystem("claim", (tx) => notifications.claimNext(tx, 1_000_000))));
    expect(claims.filter((r) => r && !("skipped" in r))).toHaveLength(50);
    expect(claims.filter((r) => r && "skipped" in r)).toHaveLength(50);
    const [counter] = await system((tx) => tx.execute(sql`
      SELECT sent_count FROM notify_counter
      WHERE booth_id=${base.boothId} AND service_date=(now() at time zone 'Asia/Seoul')::date
    `)) as unknown as { sent_count: number }[];
    expect(counter?.sent_count).toBe(50);

    const close = () => withBooth(ownerCtx, (tx) => businessDay.closeBusinessDay(tx, {
      countedCash: 0, closedBy: base.ownerId,
    }));
    const closeRace = await Promise.allSettled([
      close(),
      close(),
    ]);
    expect(closeRace.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(closeRace.filter((r) => r.status === "rejected")).toHaveLength(1);
  });
});
