import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allowDdl, hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { seedLiveAdmin, type LiveAdmin } from "./helpers/admin-session";
loadEnvLocal();

describe.skipIf(!hasOwnerDatabase())("운영 감사 — 실 DB", { timeout: 30000 }, () => {
  const boothId = randomUUID();
  const accountId = randomUUID();
  let owner: ReturnType<typeof postgres>;
  const session = { boothId, accountId, sessionId: randomUUID(), role: "owner", emailVerified: true, boothStatus: "active", entitlement: "pilot" } as const;
  const ctx = { type: "account", boothId, accountId, role: "owner" } as const;
  // 슈퍼어드민 읽기 정책은 살아 있는 관리자 세션을 확인한다 (W9-1) — 실제 관리자·세션 행을 만든다
  let admin: LiveAdmin["ctx"];
  let adminCleanup: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    const live = await seedLiveAdmin(owner, "격리 감사 테스트");
    admin = live.ctx;
    adminCleanup = live.cleanup;
    await owner`INSERT INTO booth (id,name,slug,status) VALUES (${boothId},'감사 검증',${boothId},'active')`;
    await owner`INSERT INTO account (id,booth_id,email,password_hash,role,name,email_verified) VALUES (${accountId},${boothId},${`${accountId}@example.invalid`},'test-hash','owner','검증',true)`;
  });
  afterAll(async () => {
    if (allowDdl()) await owner.unsafe('DROP TRIGGER IF EXISTS audit_test_failure ON audit_log; DROP FUNCTION IF EXISTS audit_test_failure()');
    await owner`DELETE FROM booth WHERE id=${boothId}`;
    await adminCleanup?.();
    await owner.end();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });
  it("수정 전후·정렬·동시 변경을 기록한다", async () => {
    const menu = await import("@/lib/domain/menu/service");
    const a = await menu.saveMenu(session, { name: "메뉴 A", price: 1000 });
    const b = await menu.saveMenu(session, { name: "메뉴 B", price: 2000 });
    await menu.saveMenu(session, { id: a.id, name: "메뉴 A", price: 1500 });
    const [updated] = await owner`SELECT before,after FROM audit_log WHERE target_id=${a.id} AND action='menu.updated'`;
    expect(updated?.before.price).toBe(1000);
    expect(updated?.after.price).toBe(1500);
    await menu.reorderMenu(session, [b.id, a.id]);
    const [sorted] = await owner`SELECT before,after FROM audit_log WHERE booth_id=${boothId} AND action='menu.reordered'`;
    expect(sorted?.before.orderedIds).toEqual([a.id, b.id]);
    expect(sorted?.after.orderedIds).toEqual([b.id, a.id]);
    await Promise.all([1600, 1700].map((price) => menu.saveMenu(session, { id: a.id, name: "메뉴 A", price })));
    const changes = await owner`SELECT before,after FROM audit_log WHERE target_id=${a.id} AND action='menu.updated' AND (after->>'price')::int IN (1600,1700)`;
    const first = changes.find((row) => row.before.price === 1500);
    expect(first).toBeDefined();
    expect(changes.some((row) => row.before.price === first?.after.price)).toBe(true);
  });
  // 트리거를 만드는 검증 — 일회용 DB 에서만 (TEST_ALLOW_DDL=true)
  it.skipIf(!allowDdl())("감사 기록이 실패하면 업무 변경까지 롤백한다", async () => {
    const menu = await import("@/lib/domain/menu/service");
    const a = await menu.saveMenu(session, { name: "롤백 메뉴", price: 1000 });
    const [previous] = await owner`SELECT price FROM menu_item WHERE id=${a.id}`;
    await owner.unsafe(`CREATE FUNCTION audit_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.booth_id = '${boothId}'::uuid AND NEW.action='menu.updated' THEN RAISE EXCEPTION 'forced audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER audit_test_failure BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_test_failure()`);
    await expect(menu.saveMenu(session, { id: a.id, name: "변경되면 안 됨", price: 9999 })).rejects.toThrow();
    const [unchanged] = await owner`SELECT name,price FROM menu_item WHERE id=${a.id}`;
    expect(unchanged?.price).toBe(previous?.price);
    expect(unchanged?.name).toBe("롤백 메뉴");
    await owner.unsafe('DROP TRIGGER audit_test_failure ON audit_log; DROP FUNCTION audit_test_failure()');
    const [count] = await owner`SELECT count(*)::int AS n FROM audit_log WHERE booth_id=${boothId}`;
    await expect(menu.saveMenu(session, { id: randomUUID(), name: "없음", price: 10 })).rejects.toThrow();
    const [after] = await owner`SELECT count(*)::int AS n FROM audit_log WHERE booth_id=${boothId}`;
    expect(after?.n).toBe(count?.n);
  });
  it("조회 필터·페이지는 새 이력이 추가되어도 기존 순서를 유지한다", async () => {
    const { withBooth, withSuperadmin } = await import("@/lib/db/tx");
    const { writeAudit } = await import("@/lib/audit/write");
    const { audit } = await import("@/lib/admin/data");
    await withBooth(ctx, async (tx) => {
      for (let i = 0; i < 55; i++) await writeAudit(tx, { actor: ctx, action: "menu.sold_out_changed", targetType: "menu_item", after: { index: i } });
    });
    // 기준 시각은 DB 시계로 — created_at 도 DB 가 쓴다. 로컬 시계가 몇 초 늦으면 방금 쓴 행이 걸러졌다 (2026-09-15)
    const [clock] = await owner`SELECT now() AS now`;
    const at = new Date(clock!.now).toISOString();
    const query = { boothId, action: "menu.sold_out_changed", at, page: 1 };
    const first = await withSuperadmin(admin, (tx) => audit(tx, query));
    expect(first.rows).toHaveLength(50);
    expect(first.hasNext).toBe(true);
    await withBooth(ctx, (tx) => writeAudit(tx, { actor: ctx, action: "menu.sold_out_changed", targetType: "menu_item" }));
    const second = await withSuperadmin(admin, (tx) => audit(tx, { ...query, page: 2 }));
    expect(second.rows).toHaveLength(5);
    expect(second.hasNext).toBe(false);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(55);
    expect((await withSuperadmin(admin, (tx) => audit(tx, { ...query, boothId: randomUUID() }))).rows).toHaveLength(0);
  });
  it("기기 교체·모드·폐기와 팀 역할·삭제의 이전 값을 기록한다", async () => {
    const devices = await import("@/lib/domain/devices/service");
    const team = await import("@/lib/domain/team/service");
    const first = await devices.issuePairing(session, {name:"첫 기기",mode:"order"});
    const second = await devices.issuePairing(session, {name:"새 기기",mode:"order"});
    await devices.changeDeviceMode(session,second.id,"display");
    await devices.revokeDevice(session,second.id);
    const [pairing] = await owner`SELECT before,after FROM audit_log WHERE target_id=${second.id} AND action='kiosk.pairing_issued'`;
    expect(pairing?.before.pendingDeviceIds).toEqual([first.id]);
    const [mode] = await owner`SELECT before,after FROM audit_log WHERE target_id=${second.id} AND action='kiosk.mode_changed'`;
    expect(mode).toMatchObject({before:{mode:"order"},after:{mode:"display"}});
    const [revoked] = await owner`SELECT before,after FROM audit_log WHERE target_id=${second.id} AND action='kiosk.revoked'`;
    expect(revoked).toMatchObject({before:{revoked:false},after:{revoked:true}});
    const member = randomUUID();
    await owner`INSERT INTO account(id,booth_id,email,password_hash,role,name,email_verified) VALUES(${member},${boothId},${`${member}@example.invalid`},'test','staff','팀원',true)`;
    await team.changeTeamRole(session,member,"owner");
    await team.removeTeamMember(session,member);
    const [role] = await owner`SELECT before,after FROM audit_log WHERE target_id=${member} AND action='team.role_changed'`;
    expect(role).toMatchObject({before:{role:"staff"},after:{role:"owner",sessionsRevoked:true}});
    const [removed] = await owner`SELECT before,after FROM audit_log WHERE target_id=${member} AND action='team.removed'`;
    expect(removed).toMatchObject({before:{removed:false,role:"owner"},after:{removed:true}});
  });

});
