/** 로컬 일회용 DB에서만 실행한다. 외부 호출은 없다. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomInt, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { hasRealDatabase, loadEnvLocal } from "./helpers/env";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
loadEnvLocal();

const slug = `device-limit-${randomUUID()}`;
let boothId: string;
let otherBoothId: string;
let ownerId: string;
let firstOrderId: string;
let secondOrderId: string;
let displayId: string;

const session = () => ({
  sessionId: randomUUID(),
  boothId,
  accountId: ownerId,
  role: "owner" as const,
  emailVerified: true,
  boothStatus: "active" as const,
  entitlement: "active" as const,
});

const pairingCode = () => String(randomInt(100_000, 1_000_000));

describe.skipIf(!hasRealDatabase())("플랜 기기 한도 — 실 DB", { timeout: 30_000 }, () => {
  beforeAll(async () => {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      const [booth] = await tx.execute<{ id: string }>(sql`
        INSERT INTO booth(name,slug,status) VALUES ('기기 한도 검증',${slug},'active') RETURNING id
      `);
      boothId = booth!.id;
      const [other] = await tx.execute<{ id: string }>(sql`
        INSERT INTO booth(name,slug,status) VALUES ('다른 기기 한도',${`${slug}-other`},'active') RETURNING id
      `);
      otherBoothId = other!.id;
      const [owner] = await tx.execute<{ id: string }>(sql`
        INSERT INTO account(booth_id,email,password_hash,role,name,email_verified)
        VALUES (${boothId},${`${slug}@example.invalid`},'test','owner','검증',true) RETURNING id
      `);
      ownerId = owner!.id;
      await tx.execute(sql`
        INSERT INTO subscription(booth_id,plan,status,period_start,period_end,provider)
        VALUES (${boothId},'one-day','active',now()-interval '1 hour',now()+interval '1 day','manual')
      `);
      const rows = await tx.execute<{ id: string; name: string }>(sql`
        INSERT INTO kiosk(booth_id,name,mode,token_hash,paired_at) VALUES
          (${boothId},'주문 1','order',${`${slug}-order-1`},now()),
          (${boothId},'주문 2','order',${`${slug}-order-2`},now()),
          (${boothId},'현황판 1','display',${`${slug}-display-1`},now()),
          (${otherBoothId},'다른 부스 1','order',${`${slug}-other-1`},now()),
          (${otherBoothId},'다른 부스 2','order',${`${slug}-other-2`},now())
        RETURNING id,name
      `);
      firstOrderId = rows.find((row) => row.name === "주문 1")!.id;
      secondOrderId = rows.find((row) => row.name === "주문 2")!.id;
      displayId = rows.find((row) => row.name === "현황판 1")!.id;
    });
  });

  afterAll(async () => {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) => tx.execute(sql`DELETE FROM booth WHERE id IN (${boothId},${otherBoothId})`));
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("발급과 용도 변경 우회를 막고, 해제하면 자리가 즉시 돌아온다", async () => {
    const devices = await import("@/lib/domain/devices/service");
    await expect(devices.issuePairing(session(), { name: "초과 주문", mode: "order" })).rejects.toMatchObject({ code: "DEVICE_LIMIT" });
    await expect(devices.changeDeviceMode(session(), displayId, "order")).rejects.toMatchObject({ code: "DEVICE_LIMIT" });

    const { withSystem } = await import("@/lib/db/tx");
    const unchanged = await withSystem((tx) => tx.execute<{ mode: string }>(sql`SELECT mode::text FROM kiosk WHERE id=${displayId}`));
    expect(unchanged[0]?.mode).toBe("display");

    await devices.revokeDevice(session(), secondOrderId);
    await expect(devices.issuePairing(session(), { name: "빈 자리", mode: "order" })).resolves.toMatchObject({ code: expect.any(String) });
  });

  it("서로 다른 코드의 동시 연결은 마지막 한 자리만 쓰고, 거절된 코드는 유지한다", async () => {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) => tx.execute(sql`
      UPDATE kiosk SET revoked_at=now(),pairing_code=null,pairing_expires=null
      WHERE booth_id=${boothId} AND paired_at IS NULL AND revoked_at IS NULL
    `));
    const codes = [pairingCode(), pairingCode()];
    await withSystem((tx) => tx.execute(sql`
      INSERT INTO kiosk(booth_id,name,mode,pairing_code,pairing_expires) VALUES
        (${boothId},'경쟁 A','order',${codes[0]},now()+interval '5 minutes'),
        (${boothId},'경쟁 B','order',${codes[1]},now()+interval '5 minutes')
    `));

    const { pairKiosk } = await import("@/lib/kiosk/service");
    const results = await Promise.all(codes.map((code, index) => pairKiosk(code, { ip: `limit-test-${index}`, userAgent: "test" })));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const rejected = results.find((result) => !result.ok);
    expect(rejected).toMatchObject({ ok: false, error: expect.stringContaining("2대까지") });

    const rows = await withSystem((tx) => tx.execute<{ pairing_code: string | null; paired_at: Date | null }>(sql`
      SELECT pairing_code,paired_at FROM kiosk WHERE booth_id=${boothId} AND name IN ('경쟁 A','경쟁 B') ORDER BY name
    `));
    expect(rows.filter((row) => row.paired_at)).toHaveLength(1);
    expect(rows.filter((row) => row.pairing_code)).toHaveLength(1);
    // 감사 로그는 append-only이고 앱 역할에는 SELECT 정책이 없다. DIRECT_URL이 있는 CI/로컬에서만 원장을 직접 대조한다.
    if (process.env.DIRECT_URL) {
      const postgres = (await import("postgres")).default;
      const owner = postgres(process.env.DIRECT_URL, { max: 1, prepare: false });
      const audits = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE booth_id=${boothId} AND action='kiosk.pair_limit'`;
      expect(audits[0]?.n).toBe(1);
      await owner.end();
    }
  });

  it("다른 부스의 기기는 현재 부스 한도에 포함하지 않는다", async () => {
    const { withSystem } = await import("@/lib/db/tx");
    const rows = await withSystem((tx) => tx.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM kiosk WHERE booth_id=${otherBoothId} AND paired_at IS NOT NULL AND revoked_at IS NULL
    `));
    expect(rows[0]?.n).toBe(2);
    expect(firstOrderId).toMatch(/^[0-9a-f-]{36}$/);
  });
});
