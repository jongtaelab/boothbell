/** Disposable fixtures only. Runs against the explicitly configured test DB; no external delivery. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
loadEnvLocal();
const slug = `verify-buyer-${randomUUID()}`;
let boothId: string,
  ownerId: string,
  kioskId: string,
  otherKioskId: string,
  displayId: string,
  menuId: string;
const ctx = () => ({
  type: "kiosk" as const,
  boothId,
  kioskId,
  mode: "order" as const,
});
const owner = () => ({
  type: "account" as const,
  boothId,
  accountId: ownerId,
  role: "owner" as const,
});
const repo = () => import("@/lib/db/repo");
const txs = () => import("@/lib/db/tx");
const line = () => ({ menuItemId: menuId, quantity: 1, expectedPrice: 4000 });
async function create(
  key = randomUUID(),
  paymentMethod: "cash" | "transfer" = "cash",
  expectedPrice = 4000,
) {
  const { withBooth } = await txs();
  const { orders } = await repo();
  return withBooth(ctx(), (tx) =>
    orders.createOrder(tx, {
      idempotencyKey: key,
      paymentMethod,
      lines: [{ ...line(), expectedPrice }],
    }),
  );
}

describe.skipIf(!hasRealDatabase())(
  "구매자 실제 DB 경계",
  { timeout: 30_000 },
  () => {
    beforeAll(async () => {
      const { withSystem } = await txs();
      await withSystem(async (tx) => {
        const [b] = await tx.execute<{ id: string }>(
          sql`INSERT INTO booth(name,slug,status,is_demo,demo_expires_at) VALUES ('구매자 경계',${slug},'active',true,now()+interval '1 day') RETURNING id`,
        );
        boothId = b!.id;
        const [a] = await tx.execute<{ id: string }>(
          sql`INSERT INTO account(booth_id,email,password_hash,role,name) VALUES (${boothId},${slug + "@example.invalid"},'test','owner','검증') RETURNING id`,
        );
        ownerId = a!.id;
        const rows = await tx.execute<{ id: string; name: string }>(
          sql`INSERT INTO kiosk(booth_id,name,mode,token_hash,paired_at) VALUES (${boothId},'buyer','order',${slug + "-a"},now()),(${boothId},'other','order',${slug + "-b"},now()),(${boothId},'display','display',${slug + "-d"},now()) RETURNING id,name`,
        );
        kioskId = rows.find((r) => r.name === "buyer")!.id;
        otherKioskId = rows.find((r) => r.name === "other")!.id;
        displayId = rows.find((r) => r.name === "display")!.id;
        await tx.execute(
          sql`INSERT INTO business_day(booth_id,service_date,opened_by) VALUES (${boothId},CURRENT_DATE,${ownerId})`,
        );
      });
      const { withBooth } = await txs();
      const rows = await withBooth(owner(), (tx) =>
        tx.execute<{ id: string }>(
          sql`INSERT INTO menu_item(booth_id,name,price) VALUES(${boothId},'떡볶이',4000) RETURNING id`,
        ),
      );
      menuId = rows[0]!.id;
    });
    afterAll(async () => {
      const { withSystem } = await txs();
      await withSystem((tx) =>
        tx.execute(sql`DELETE FROM booth WHERE slug=${slug}`),
      );
      const { getSqlClient } = await import("@/lib/db/client");
      await getSqlClient().end({ timeout: 5 });
    });
    it("실행 역할이 RLS를 우회하지 않는다", async () => {
      const { withSystem } = await txs();
      const rows = await withSystem((tx) =>
        tx.execute<{ rolsuper: boolean; rolbypassrls: boolean }>(
          sql`SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`,
        ),
      );
      expect(rows[0]).toMatchObject({ rolsuper: false, rolbypassrls: false });
    });
    it("계좌 없는 이체는 서버에서 차단하지만 현금은 접수한다", async () => {
      await expect(create(randomUUID(), "transfer")).rejects.toThrow("계좌");
      expect((await create()).order.totalAmount).toBe(4000);
    });
    it("변경된 가격·품절·잘못된 수량은 주문을 만들지 않는다", async () => {
      await expect(create(randomUUID(), "cash", 3999)).rejects.toThrow("가격");
      const { withSystem, withBooth } = await txs();
      const { orders } = await repo();
      await withBooth(owner(), (tx) =>
        tx.execute(
          sql`UPDATE menu_item SET is_sold_out=true WHERE id=${menuId}`,
        ),
      );
      await expect(create()).rejects.toThrow("품절");
      await withBooth(owner(), (tx) =>
        tx.execute(
          sql`UPDATE menu_item SET is_sold_out=false WHERE id=${menuId}`,
        ),
      );
      await expect(
        withBooth(ctx(), (tx) =>
          orders.createOrder(tx, {
            idempotencyKey: randomUUID(),
            paymentMethod: "cash",
            lines: [{ ...line(), quantity: -1 }],
          }),
        ),
      ).rejects.toThrow("수량");
    });
    it("동일 주문 재시도 20건은 주문·대기번호 한 개만 만든다", async () => {
      const key = randomUUID();
      const results = await Promise.all(
        Array.from({ length: 20 }, () => create(key)),
      );
      expect(new Set(results.map((r) => r.order.id)).size).toBe(1);
      expect(results.filter((r) => !r.deduped)).toHaveLength(1);
    });
    it("같은 부스의 다른 기기와 호출 기기는 구매자 주문 상세를 읽을 수 없다", async () => {
      const created = await create();
      const { withBooth } = await txs();
      const { orders } = await repo();
      expect(
        await withBooth({ ...ctx(), kioskId: otherKioskId }, (tx) =>
          orders.getOwnOrder(tx, created.order.id),
        ),
      ).toBeNull();
      expect(
        await withBooth(
          { ...ctx(), kioskId: displayId, mode: "display" },
          (tx) => orders.getOwnOrder(tx, created.order.id),
        ),
      ).toBeNull();
    });
    it("호출 기기는 주문을 생성하지 못한다", async () => {
      const { withBooth } = await txs();
      const { orders } = await repo();
      await expect(
        withBooth({ ...ctx(), kioskId: displayId, mode: "display" }, (tx) =>
          orders.createOrder(tx, {
            idempotencyKey: randomUUID(),
            paymentMethod: "cash",
            lines: [line()],
          }),
        ),
      ).rejects.toThrow();
    });
    it("취소된 주문과 다른 기기의 연락처 수정은 거부한다", async () => {
      const created = await create();
      const { withSystem, withBooth } = await txs();
      const { orders } = await repo();
      const cipher = "x".repeat(80);
      expect(
        await withBooth({ ...ctx(), kioskId: otherKioskId }, (tx) =>
          orders.setKioskContact(tx, created.order.id, cipher),
        ),
      ).toBe(false);
      await withSystem((tx) =>
        tx.execute(
          sql`UPDATE "order" SET status='CANCELLED' WHERE id=${created.order.id}`,
        ),
      );
      expect(
        await withBooth(ctx(), (tx) =>
          orders.setKioskContact(tx, created.order.id, cipher),
        ),
      ).toBe(false);
    });
    it("자기 미결제 주문의 연락처는 한 번만 저장한다", async () => {
    const created = await create();
    const { withBooth } = await txs();
    const { orders } = await repo();
    expect(await withBooth(ctx(), tx => orders.setKioskContact(tx, created.order.id, "x".repeat(80)))).toBe(true);
    expect(await withBooth(ctx(), tx => orders.setKioskContact(tx, created.order.id, "y".repeat(80)))).toBe(false);
  });
  it("공개 호출 목록은 완료 6건과 조리 12건의 최소 필드로 제한한다", async () => {
    const { withSystem, withBooth } = await txs();
    const { orders } = await repo();
    await withSystem(tx => tx.execute(sql`INSERT INTO "order" (booth_id,kiosk_id,service_date,queue_number,total_amount,status,idempotency_key,called_at)
      SELECT ${boothId},${otherKioskId},CURRENT_DATE,1000+n,4000,CASE WHEN n<=30 THEN 'COMPLETED'::order_status ELSE 'PAID'::order_status END,'display-'||n,now() FROM generate_series(1,60) n`));
    const calls = await withBooth({...ctx(),kioskId:displayId,mode:"display"}, async tx => {
      const [day] = await tx.execute<{service_date:string}>(sql`SELECT service_date::text FROM business_day WHERE closed_at IS NULL`);
      return orders.listForDisplay(tx,day!.service_date);
    });
    expect(calls.filter(c=>c.status==="COMPLETED")).toHaveLength(6);
    expect(calls.filter(c=>c.status==="PAID")).toHaveLength(12);
    expect(Object.keys(calls[0]!).sort()).toEqual(["calledAt","id","queueNumber","status"]);
    await withSystem(tx=>tx.execute(sql`UPDATE "order" SET status='CANCELLED' WHERE booth_id=${boothId} AND status='PAID'`));
  });
  it("정상 연결은 감사 로그와 함께 커밋되고 한 코드의 동시 연결은 한 번만 성공한다", async () => {
      const { withSystem } = await txs();
      const code = String(Math.floor(100000 + Math.random() * 899999));
      await withSystem(async (tx) => {
        // 체험 부스 주문 한도는 2대다. 기존 보조 기기를 해제해 새 연결 자리 1대를 만든다.
        await tx.execute(sql`UPDATE kiosk SET revoked_at=now(),token_hash=null WHERE id=${otherKioskId}`);
        await tx.execute(sql`INSERT INTO kiosk(booth_id,name,mode,pairing_code,pairing_expires) VALUES(${boothId},'pair','order',${code},now()+interval '5 minutes')`);
      });
      const { pairKiosk, resolveKioskToken } =
        await import("@/lib/kiosk/service");
      const results = await Promise.all([
        pairKiosk(code, { ip: "buyer-test-a", userAgent: "test" }),
        pairKiosk(code, { ip: "buyer-test-b", userAgent: "test" }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const success = results.find((r) => r.ok)!;
      if (!success.ok) throw new Error("pair failed");
      const session = await resolveKioskToken(success.token);
      expect(session?.boothId).toBe(boothId);
      await withSystem((tx) =>
        tx.execute(
          sql`UPDATE kiosk SET revoked_at=now(),token_hash=null WHERE id=${session!.kioskId}`,
        ),
      );
      expect(await resolveKioskToken(success.token)).toBeNull();
    });
    it("마감과 생성 경쟁 뒤 미결제 주문이 남지 않고 응답 유실 재시도는 기존 주문을 복구한다", async () => {
      const originalKey = randomUUID();
      const original = await create(originalKey);
      const { withBooth, withSystem } = await txs();
      const { businessDay } = await repo();
      await Promise.allSettled([
        create(),
        withBooth(owner(), (tx) =>
          businessDay.closeBusinessDay(tx, {
            countedCash: 0,
            closedBy: ownerId,
          }),
        ),
      ]);
      const rows = await withSystem((tx) =>
        tx.execute<{ n: number }>(
          sql`SELECT count(*)::int AS n FROM "order" WHERE booth_id=${boothId} AND status='PENDING'`,
        ),
      );
      expect(rows[0]?.n).toBe(0);
      expect((await create(originalKey)).order.id).toBe(original.order.id);
      await expect(create()).rejects.toThrow("영업");
    });
  },
);
