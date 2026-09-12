/** 같은 부스 내부 역할·기기 최소권한. 개발 DB에서 0007+최종 RLS 적용 뒤 실행한다. */
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

loadEnvLocal();
const HAS_DB = hasRealDatabase();
const SLUG = "verify-least-privilege";

type Seed = {
  booth: string;
  owner: string;
  staff: string;
  ownerSession: string;
  staffSession: string;
  kioskA: string;
  kioskB: string;
  menu: string;
  orderB: string;
};

async function system<T>(fn: (tx: import("@/lib/db/tx").Tx) => Promise<T>): Promise<T> {
  const { withSystem } = await import("@/lib/db/tx");
  return withSystem(fn);
}

async function cleanup(): Promise<void> {
  await system(async (tx) => {
    await tx.execute(sql`DELETE FROM booth WHERE slug = ${SLUG}`);
  });
}

async function seed(): Promise<Seed> {
  await cleanup();
  const base = await system(async (tx) => {
    const [b] = await tx.execute(sql`INSERT INTO booth (name, slug, status) VALUES ('최소권한', ${SLUG}, 'active') RETURNING id`) as unknown as { id: string }[];
    if (!b) throw new Error("seed booth failed");
    const accounts = await tx.execute(sql`
      INSERT INTO account (booth_id, email, password_hash, role, name) VALUES
        (${b.id}, 'least-owner@example.invalid', 'owner-hash', 'owner', '주인'),
        (${b.id}, 'least-staff@example.invalid', 'staff-hash', 'staff', '운영')
      RETURNING id, role
    `) as unknown as { id: string; role: "owner" | "staff" }[];
    const owner = accounts.find((a) => a.role === "owner")!.id;
    const staff = accounts.find((a) => a.role === "staff")!.id;
    const sessions = await tx.execute(sql`
      INSERT INTO session (booth_id, account_id, token_hash, expires_at) VALUES
        (${b.id}, ${owner}, 'least-owner-session', now() + interval '1 day'),
        (${b.id}, ${staff}, 'least-staff-session', now() + interval '1 day')
      RETURNING id, account_id
    `) as unknown as { id: string; account_id: string }[];
    const kiosks = await tx.execute(sql`
      INSERT INTO kiosk (booth_id, name, mode, token_hash, paired_at) VALUES
        (${b.id}, 'A', 'order', 'least-kiosk-a', now()),
        (${b.id}, 'B', 'order', 'least-kiosk-b', now())
      RETURNING id, name
    `) as unknown as { id: string; name: string }[];
    const kioskB = kiosks.find((k) => k.name === "B")!.id;
    const [orderB] = await tx.execute(sql`
      INSERT INTO "order" (booth_id, kiosk_id, service_date, queue_number, total_amount, idempotency_key)
      VALUES (${b.id}, ${kioskB}, CURRENT_DATE, 1, 1000, 'least-order-b') RETURNING id
    `) as unknown as { id: string }[];
    return {
      booth: b.id,
      owner,
      staff,
      ownerSession: sessions.find((s) => s.account_id === owner)!.id,
      staffSession: sessions.find((s) => s.account_id === staff)!.id,
      kioskA: kiosks.find((k) => k.name === "A")!.id,
      kioskB,
      orderB: orderB!.id,
    };
  });
  const { withBooth } = await import("@/lib/db/tx");
  const [menu] = await withBooth(
    { type: "account", boothId: base.booth, accountId: base.owner, role: "owner" },
    (tx) => tx.execute(sql`
      INSERT INTO menu_item (booth_id, name, price)
      VALUES (${base.booth}, '메뉴', 1000)
      RETURNING id
    `),
  ) as unknown as { id: string }[];
  if (!menu) throw new Error("seed menu failed");
  return { ...base, menu: menu.id };
}

const accountCtx = (s: Seed, role: "owner" | "staff") => ({
  type: "account" as const,
  boothId: s.booth,
  accountId: role === "owner" ? s.owner : s.staff,
  role,
});

describe.skipIf(!HAS_DB)("RLS — 같은 부스 최소권한", () => {
  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("staff는 자기 역할과 인증 protected field를 바꾸지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(withBooth(accountCtx(s, "staff"), (tx) =>
      tx.execute(sql`UPDATE account SET role='owner' WHERE id=${s.staff}`))).rejects.toThrow();
    await expect(withBooth(accountCtx(s, "staff"), (tx) =>
      tx.execute(sql`UPDATE account SET password_hash='stolen' WHERE id=${s.staff}`))).rejects.toThrow();
  });

  it("owner도 자기 역할·자기 삭제·다른 팀원의 프로필을 우회 변경하지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(withBooth(accountCtx(s, "owner"), (tx) =>
      tx.execute(sql`UPDATE account SET role='staff' WHERE id=${s.owner}`))).rejects.toThrow();
    await expect(withBooth(accountCtx(s, "owner"), (tx) =>
      tx.execute(sql`UPDATE account SET email='hijacked@example.invalid' WHERE id=${s.staff}`))).rejects.toThrow();
    await expect(withBooth(accountCtx(s, "owner"), (tx) =>
      tx.execute(sql`DELETE FROM account WHERE id=${s.owner}`))).rejects.toThrow();
  });

  it("staff는 자기 세션만 보고 owner 세션을 끊지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const [count] = await withBooth(accountCtx(s, "staff"), (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM session`)) as unknown as { c: number }[];
    expect(count?.c).toBe(1);
    await withBooth(accountCtx(s, "staff"), (tx) =>
      tx.execute(sql`UPDATE session SET revoked_at=now() WHERE id=${s.ownerSession}`));
    const [ownerSession] = await system((tx) =>
      tx.execute(sql`SELECT revoked_at FROM session WHERE id=${s.ownerSession}`)) as unknown as { revoked_at: Date | null }[];
    expect(ownerSession?.revoked_at).toBeNull();
  });

  it("staff는 기기를 관리하거나 메뉴를 archive하지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const kioskRows = await withBooth(accountCtx(s, "staff"), (tx) =>
      tx.execute(sql`UPDATE kiosk SET revoked_at=now() WHERE id=${s.kioskA} RETURNING id`)) as unknown as unknown[];
    expect(kioskRows).toHaveLength(0);
    await expect(withBooth(accountCtx(s, "staff"), (tx) =>
      tx.execute(sql`UPDATE menu_item SET is_active=false WHERE id=${s.menu} RETURNING id`))).rejects.toThrow();
    const [menu] = await withBooth(accountCtx(s, "owner"), (tx) =>
      tx.execute(sql`SELECT is_active FROM menu_item WHERE id=${s.menu}`)) as unknown as { is_active: boolean }[];
    expect(menu?.is_active).toBe(true);
  });

  it("kiosk는 자기 기기 행만 보고 다른 kiosk 주문에 항목을 붙이지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const kioskCtx = { type: "kiosk" as const, boothId: s.booth, kioskId: s.kioskA, mode: "order" as const };
    const rows = await withBooth(kioskCtx, (tx) => tx.execute(sql`SELECT id FROM kiosk`)) as unknown as { id: string }[];
    expect(rows.map((r) => r.id)).toEqual([s.kioskA]);
    await expect(withBooth(kioskCtx, (tx) => tx.execute(sql`
      INSERT INTO order_item (booth_id, order_id, menu_item_id, name_snapshot, price_snapshot, quantity, subtotal)
      VALUES (${s.booth}, ${s.orderB}, ${s.menu}, '메뉴', 1000, 1, 1000)
    `))).rejects.toThrow();
  });

  it("account는 감사 identity를 위조하거나 감사 원장을 읽지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(withBooth(accountCtx(s, "staff"), (tx) => tx.execute(sql`
      INSERT INTO audit_log (booth_id, actor_type, actor_id, action)
      VALUES (${s.booth}, 'account', ${s.owner}, 'test.spoof')
    `))).rejects.toThrow();
    await withBooth(accountCtx(s, "staff"), (tx) => tx.execute(sql`
      INSERT INTO audit_log (booth_id, actor_type, actor_id, action)
      VALUES (${s.booth}, 'account', ${s.staff}, 'test.valid')
    `));
    const [row] = await withBooth(accountCtx(s, "owner"), (tx) =>
      tx.execute(sql`SELECT count(*)::int AS c FROM audit_log WHERE booth_id=${s.booth}`)) as unknown as { c: number }[];
    expect(row?.c).toBe(0);
  });

  it("알림 quota는 system만 변경하고 account·kiosk는 건드리지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    const insert = sql`INSERT INTO notify_counter (booth_id, service_date, sent_count) VALUES (${s.booth}, CURRENT_DATE, 1)`;
    await expect(withBooth(accountCtx(s, "owner"), (tx) => tx.execute(insert))).rejects.toThrow();
    await expect(withBooth({ type: "kiosk", boothId: s.booth, kioskId: s.kioskA, mode: "order" }, (tx) =>
      tx.execute(insert))).rejects.toThrow();
    await system((tx) => tx.execute(insert));
    const [row] = await system((tx) => tx.execute(sql`
      SELECT sent_count FROM notify_counter WHERE booth_id=${s.booth} AND service_date=CURRENT_DATE
    `)) as unknown as { sent_count: number }[];
    expect(row?.sent_count).toBe(1);
  });

  it("account는 미완료 주문에 가짜 알림 outbox를 선점하지 못한다", async () => {
    const s = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(withBooth(accountCtx(s, "owner"), (tx) => tx.execute(sql`
      INSERT INTO notification_outbox (booth_id, order_id) VALUES (${s.booth}, ${s.orderB})
    `))).rejects.toThrow();
  });
});
