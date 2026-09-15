/**
 * RLS 경화 (W9) — 2026-09-15 · drizzle/0011~0013 · 0001_rls.sql
 *
 * 각 항목은 "막혀야 할 것이 막힌다" 와 "실제 앱 경로는 그대로 된다" 를 함께 본다.
 * 소유자 연결(DIRECT_URL)로 준비하고, 앱 역할(boothbell_app)의 행위자 문맥으로 시도한다.
 * → claude/done/2026-09/2026-W38_(09.14-09.20)/2026-09-16_운영_검증_관리자_보존_복구!/07_구조_개선_통합.md §4 S2-2
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";
import { seedLiveAdmin, type LiveAdmin } from "./helpers/admin-session";

loadEnvLocal();

describe.skipIf(!hasOwnerDatabase())("RLS 경화 (W9) — 실 DB", { timeout: 60_000 }, () => {
  const run = randomUUID().slice(0, 8);
  const boothA = randomUUID();
  const boothB = randomUUID();
  const ownerA = randomUUID();
  const staffA = randomUUID();
  const kioskA = randomUUID();
  let owner: postgres.Sql;
  let tx: typeof import("@/lib/db/tx");
  let admin: LiveAdmin;

  const ownerCtx = { type: "account", boothId: boothA, accountId: ownerA, role: "owner" } as const;
  const staffCtx = { type: "account", boothId: boothA, accountId: staffA, role: "staff" } as const;
  const kioskCtx = { type: "kiosk", boothId: boothA, kioskId: kioskA, mode: "order" } as const;

  beforeAll(async () => {
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    tx = await import("@/lib/db/tx");
    await owner`INSERT INTO booth (id, name, slug, status) VALUES
      (${boothA}, '경화 A', ${`harden-a-${run}`}, 'setup'), (${boothB}, '경화 B', ${`harden-b-${run}`}, 'active')`;
    await owner`INSERT INTO account (id, booth_id, email, password_hash, role, name, email_verified) VALUES
      (${ownerA}, ${boothA}, ${`harden-owner-${run}@example.invalid`}, 'test-hash', 'owner', '주인', true),
      (${staffA}, ${boothA}, ${`harden-staff-${run}@example.invalid`}, 'test-hash', 'staff', '팀원', true)`;
    await owner`INSERT INTO kiosk (id, booth_id, name, mode, token_hash, paired_at)
      VALUES (${kioskA}, ${boothA}, '주문기', 'order', ${`harden-kiosk-${run}`}, now())`;
    admin = await seedLiveAdmin(owner, "RLS 경화 검증");
  });

  afterAll(async () => {
    if (!owner) return;
    await owner`DELETE FROM booth WHERE id IN (${boothA}, ${boothB})`;
    await admin?.cleanup();
    await owner.end({ timeout: 5 });
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  const count = (rows: unknown) => (rows as unknown[]).length;
  /** drizzle 은 "Failed query" 로 감싸고 실제 Postgres 메시지를 cause 에 둔다 */
  const rejectsWith = async (promise: Promise<unknown>, pattern: RegExp) => {
    const error = await promise.then(() => null, (e: unknown) => e as { message?: string; cause?: { message?: string } });
    expect(error, "거부되어야 합니다").not.toBeNull();
    expect(`${error?.cause?.message ?? ""} ${error?.message ?? ""}`).toMatch(pattern);
  };

  describe("W9-1 슈퍼어드민 정책은 살아 있는 관리자 세션을 확인한다", () => {
    const peek = (ctx: LiveAdmin["ctx"]) => tx.withSuperadmin(ctx, (t) => t.execute(sql`SELECT id FROM booth WHERE id = ${boothB}`));

    it("살아 있는 세션 해시가 있으면 보이고, 설정만 흉내 내면 0행이다", async () => {
      expect(count(await peek(admin.ctx))).toBe(1);
      expect(count(await peek({ ...admin.ctx, sessionTokenHash: "a".repeat(64) }))).toBe(0);
      expect(count(await peek({ ...admin.ctx, superadminId: randomUUID() }))).toBe(0);
      // 감사 원장·주문·계정도 같다
      const fake = { ...admin.ctx, sessionTokenHash: "b".repeat(64) };
      const hidden = await tx.withSuperadmin(fake, (t) => t.execute(sql`SELECT
        (SELECT count(*) FROM audit_log)::int AS audits, (SELECT count(*) FROM account)::int AS accounts,
        (SELECT count(*) FROM "order")::int AS orders, (SELECT count(*) FROM admin_session)::int AS sessions`));
      expect((hidden as unknown as Record<string, number>[])[0]).toEqual({ audits: 0, accounts: 0, orders: 0, sessions: 0 });
    });

    it("세션 해시 형식이 아니면 트랜잭션을 열지 않는다", async () => {
      await expect(tx.withSuperadmin({ ...admin.ctx, sessionTokenHash: "" }, async () => 1)).rejects.toMatchObject({ code: "ADMIN_SESSION_REQUIRED" });
    });

    it("가짜 세션으로는 슈퍼어드민 감사 행도 쓰지 못한다", async () => {
      const fake = { ...admin.ctx, sessionTokenHash: "c".repeat(64) };
      await expect(tx.withSuperadmin(fake, (t) => t.execute(sql`
        INSERT INTO audit_log (actor_type, actor_id, action, target_type, reason)
        VALUES ('superadmin', ${admin.ctx.superadminId}, 'superadmin.read', 'admin_page', '위조')`))).rejects.toThrow();
      await tx.withSuperadmin(admin.ctx, (t) => t.execute(sql`
        INSERT INTO audit_log (actor_type, actor_id, action, target_type, reason)
        VALUES ('superadmin', ${admin.ctx.superadminId}, 'superadmin.read', 'admin_page', '정상 조회')`));
    });

    it("W9-3 슈퍼어드민은 영업일을 읽기만 한다", async () => {
      await expect(tx.withSuperadmin(admin.ctx, (t) => t.execute(sql`
        INSERT INTO business_day (booth_id, service_date) VALUES (${boothB}, '2020-01-01')`))).rejects.toThrow();
      await owner`INSERT INTO business_day (booth_id, service_date) VALUES (${boothB}, '2020-01-02')`;
      const updated = await tx.withSuperadmin(admin.ctx, (t) => t.execute(sql`
        UPDATE business_day SET opening_cash = 999 WHERE booth_id = ${boothB} RETURNING id`));
      expect(count(updated)).toBe(0);
      expect(count(await tx.withSuperadmin(admin.ctx, (t) => t.execute(sql`SELECT id FROM business_day WHERE booth_id = ${boothB}`)))).toBe(1);
    });

    it("폐기·만료된 세션으로 바뀌면 곧바로 0행이 된다", async () => {
      const other = await seedLiveAdmin(owner, "폐기 검증");
      try {
        expect(count(await peek(other.ctx))).toBe(1);
        await owner`UPDATE admin_session SET expires_at = now() - interval '1 second' WHERE id = ${other.sessionId}`;
        expect(count(await peek(other.ctx))).toBe(0);
        await owner`UPDATE admin_session SET expires_at = now() + interval '1 hour', revoked_at = now() WHERE id = ${other.sessionId}`;
        expect(count(await peek(other.ctx))).toBe(0);
      } finally {
        await other.cleanup();
      }
    });
  });

  describe("W9-5 부스 상태·데모·결제 연결은 운영자가 바꾸지 못한다", () => {
    const asOwner = (q: ReturnType<typeof sql>) => tx.withBooth(ownerCtx, (t) => t.execute(q));
    const asStaff = (q: ReturnType<typeof sql>) => tx.withBooth(staffCtx, (t) => t.execute(q));

    it("데모·결제 연결·식별 필드 변경은 거부, 일반 설정 변경은 된다", async () => {
      await rejectsWith(asOwner(sql`UPDATE booth SET is_demo = true WHERE id = ${boothA}`), /protected fields/);
      await rejectsWith(asOwner(sql`UPDATE booth SET demo_expires_at = now() + interval '1 year' WHERE id = ${boothA}`), /protected fields/);
      await rejectsWith(asOwner(sql`UPDATE booth SET seller_reference = 'stolen' WHERE id = ${boothA}`), /protected fields/);
      await rejectsWith(asOwner(sql`UPDATE booth SET slug = 'renamed' WHERE id = ${boothA}`), /protected fields/);
      expect(count(await asOwner(sql`UPDATE booth SET name = '경화 A 수정' WHERE id = ${boothA} RETURNING id`))).toBe(1);
    });

    it("상태는 owner 의 setup→active 만 되고, 정지 해제·임의 전이는 막힌다", async () => {
      await rejectsWith(asStaff(sql`UPDATE booth SET status = 'active' WHERE id = ${boothA}`), /not allowed/);
      expect(count(await asOwner(sql`UPDATE booth SET status = 'active' WHERE id = ${boothA} RETURNING id`))).toBe(1);
      await rejectsWith(asOwner(sql`UPDATE booth SET status = 'closed' WHERE id = ${boothA}`), /not allowed/);
      await rejectsWith(asOwner(sql`UPDATE booth SET status = 'setup' WHERE id = ${boothA}`), /not allowed/);
      await owner`UPDATE booth SET status = 'suspended' WHERE id = ${boothA}`;
      await rejectsWith(asOwner(sql`UPDATE booth SET status = 'active' WHERE id = ${boothA}`), /not allowed/);
      await owner`UPDATE booth SET status = 'setup' WHERE id = ${boothA}`;
    });

    it("deleting 은 같은 owner 의 진행 중 부스 탈퇴 요청이 있을 때만", async () => {
      await rejectsWith(asOwner(sql`UPDATE booth SET status = 'deleting' WHERE id = ${boothA}`), /not allowed/);
      const request = randomUUID();
      await owner`INSERT INTO withdrawal_request (id, scope, mode, status, account_id, booth_id, previous_booth_status, purge_at, idempotency_key)
        VALUES (${request}, 'booth', 'grace', 'pending', ${ownerA}, ${boothA}, 'setup', now() + interval '7 days', ${request})`;
      try {
        expect(count(await asOwner(sql`UPDATE booth SET status = 'deleting' WHERE id = ${boothA} RETURNING id`))).toBe(1);
      } finally {
        await owner`DELETE FROM withdrawal_request WHERE id = ${request}`;
        await owner`UPDATE booth SET status = 'setup' WHERE id = ${boothA}`;
      }
    });

    it("owner 도 부스 행을 직접 지우지 못한다 (삭제 정책 없음)", async () => {
      expect(count(await asOwner(sql`DELETE FROM booth WHERE id = ${boothA} RETURNING id`))).toBe(0);
      const [still] = await owner`SELECT id FROM booth WHERE id = ${boothA}`;
      expect(still).toBeDefined();
    });
  });

  describe("W9-4 탈퇴 요청 INSERT 는 서비스가 만드는 모양만 들어간다", () => {
    const insert = (ctx: typeof ownerCtx | typeof staffCtx, v: { scope?: string; mode?: string; status?: string; purge?: string; token?: string | null; previous?: string }) => {
      const id = randomUUID();
      return tx.withBooth(ctx, (t) => t.execute(sql`
        INSERT INTO withdrawal_request (id, scope, mode, status, account_id, booth_id, previous_booth_status, purge_at, recovery_token_hash, idempotency_key)
        VALUES (${id}, ${v.scope ?? "account"}::withdrawal_scope, ${v.mode ?? "grace"}::withdrawal_mode, ${v.status ?? "pending"}::withdrawal_status,
          ${ctx.accountId}, ${boothA}, ${v.previous ?? "setup"}, now() + ${v.purge ?? "7 days"}::interval,
          ${v.token === undefined ? `token-${id}` : v.token}, ${id}) RETURNING id`));
    };
    const cleanup = () => owner`DELETE FROM withdrawal_request WHERE booth_id = ${boothA}`;

    it("정상 유예 요청은 들어간다", async () => {
      try {
        expect(count(await insert(ownerCtx, {}))).toBe(1);
      } finally {
        await cleanup();
      }
    });

    it("처리 상태·먼 purge_at·staff 의 부스 탈퇴·즉시 탈퇴의 복구 토큰·이전 상태 위조는 거부", async () => {
      try {
        await expect(insert(ownerCtx, { status: "processing" })).rejects.toThrow();
        await expect(insert(ownerCtx, { purge: "30 days" })).rejects.toThrow();
        await expect(insert(ownerCtx, { purge: "0 days" })).rejects.toThrow();
        await expect(insert(staffCtx, { scope: "booth" })).rejects.toThrow();
        await expect(insert(ownerCtx, { mode: "immediate", purge: "0 days" })).rejects.toThrow();
        await expect(insert(ownerCtx, { previous: "active" })).rejects.toThrow();
        expect(count(await insert(ownerCtx, { mode: "immediate", purge: "0 days", token: null }))).toBe(1);
      } finally {
        await cleanup();
      }
    });
  });

  describe("W9-6 · W9-7 · W9-12 함수·세션 경화", () => {
    it("public 의 모든 SECURITY DEFINER 함수는 search_path 에 pg_temp 를 고정한다", async () => {
      const rows = await owner<{ name: string; config: string[] | null }[]>`
        SELECT p.proname AS name, p.proconfig AS config FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prosecdef`;
      expect(rows.length).toBeGreaterThanOrEqual(7);
      const unsafe = rows.filter((r) => !(r.config ?? []).some((c) => /^search_path=.*pg_temp/.test(c))).map((r) => r.name);
      expect(unsafe).toEqual([]);
    });

    it("폐기한 로그인 세션은 system 문맥으로도 되살리지 못한다", async () => {
      const id = randomUUID();
      await owner`INSERT INTO session (id, booth_id, account_id, token_hash, expires_at, revoked_at)
        VALUES (${id}, ${boothA}, ${staffA}, ${`harden-session-${run}`}, now() + interval '1 day', now())`;
      await rejectsWith(tx.withSystem((t) => t.execute(sql`UPDATE session SET revoked_at = NULL WHERE id = ${id}`)), /cannot be restored/);
      await expect(owner`UPDATE session SET revoked_at = now() + interval '1 day' WHERE id = ${id}`).rejects.toThrow(/cannot be restored/);
      // 아직 폐기 전인 세션을 폐기하는 것은 된다
      const live = randomUUID();
      await owner`INSERT INTO session (id, booth_id, account_id, token_hash, expires_at)
        VALUES (${live}, ${boothA}, ${staffA}, ${`harden-session-live-${run}`}, now() + interval '1 day')`;
      expect(count(await tx.withBooth(staffCtx, (t) => t.execute(sql`UPDATE session SET revoked_at = now() WHERE id = ${live} RETURNING id`)))).toBe(1);
    });

    it("키오스크 연락처 함수는 문맥 없음·NULL 암호문을 거부한다", async () => {
      await rejectsWith(tx.withSystem((t) => t.execute(sql`SELECT set_kiosk_order_contact(${randomUUID()}::uuid, ${"x".repeat(60)})`)), /kiosk order context/);
      await rejectsWith(tx.withBooth(kioskCtx, (t) => t.execute(sql`SELECT set_kiosk_order_contact(${randomUUID()}::uuid, NULL)`)), /invalid encrypted contact/);
    });
  });

  describe("W9-14 키오스크 주문 읽기·항목 추가 범위", () => {
    it("최근 영업일의 자기 주문만 보이고, 결제된 주문에는 항목을 붙이지 못한다", async () => {
      await owner`INSERT INTO business_day (booth_id, service_date, closed_at) VALUES (${boothA}, '2026-01-01', now())`;
      await owner`INSERT INTO business_day (booth_id, service_date) VALUES (${boothA}, '2026-01-02')`;
      const oldOrder = randomUUID(), newOrder = randomUUID(), paidOrder = randomUUID();
      await owner`INSERT INTO "order" (id, booth_id, kiosk_id, service_date, queue_number, total_amount, idempotency_key) VALUES
        (${oldOrder}, ${boothA}, ${kioskA}, '2026-01-01', 1, 1000, ${oldOrder}),
        (${newOrder}, ${boothA}, ${kioskA}, '2026-01-02', 1, 1000, ${newOrder})`;
      await owner`INSERT INTO "order" (id, booth_id, kiosk_id, service_date, queue_number, total_amount, idempotency_key, status, paid_at)
        VALUES (${paidOrder}, ${boothA}, ${kioskA}, '2026-01-02', 2, 1000, ${paidOrder}, 'PAID', now())`;
      const visible = await tx.withBooth(kioskCtx, (t) => t.execute(sql`SELECT id FROM "order" WHERE booth_id = ${boothA}`));
      expect((visible as unknown as { id: string }[]).map((r) => r.id).sort()).toEqual([newOrder, paidOrder].sort());
      const displayCtx = { ...kioskCtx, mode: "display" } as const;
      const called = await tx.withBooth(displayCtx, (t) => t.execute(sql`SELECT id FROM "order" WHERE booth_id = ${boothA}`));
      expect((called as unknown as { id: string }[]).map((r) => r.id)).toEqual([paidOrder]);
      // 키오스크에는 order_item SELECT 정책이 없으므로 RETURNING 없이 넣고 소유자 연결로 센다
      const item = (orderId: string) => tx.withBooth(kioskCtx, (t) => t.execute(sql`
        INSERT INTO order_item (booth_id, order_id, name_snapshot, price_snapshot, quantity, subtotal)
        VALUES (${boothA}, ${orderId}, '어묵', 1000, 1, 1000)`));
      await item(newOrder);
      await rejectsWith(item(paidOrder), /row-level security/);
      await rejectsWith(item(oldOrder), /row-level security/);
      const [items] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM order_item WHERE booth_id = ${boothA}`;
      expect(items?.n).toBe(1);
    });
  });

  describe("W9-4 탈퇴 처리기의 마지막 owner 재확인", () => {
    it("두 owner 가 모두 계정 탈퇴하면 한 명만 지워지고, 실패한 요청이 같은 실행의 다른 요청을 막지 않는다", async () => {
      const booth = randomUUID(), x = randomUUID(), y = randomUUID(), z = randomUUID(), zBooth = randomUUID();
      await owner`INSERT INTO booth (id, name, slug, status) VALUES
        (${booth}, '두 owner', ${`harden-owners-${run}`}, 'active'), (${zBooth}, '다른 부스', ${`harden-z-${run}`}, 'active')`;
      await owner`INSERT INTO account (id, booth_id, email, password_hash, role, name) VALUES
        (${x}, ${booth}, ${`harden-x-${run}@example.invalid`}, 'h', 'owner', 'X'),
        (${y}, ${booth}, ${`harden-y-${run}@example.invalid`}, 'h', 'owner', 'Y'),
        (${z}, ${zBooth}, ${`harden-z-${run}@example.invalid`}, 'h', 'staff', 'Z')`;
      const [rx, ry, rz] = [randomUUID(), randomUUID(), randomUUID()];
      await owner`INSERT INTO withdrawal_request (id, scope, mode, status, account_id, booth_id, previous_booth_status, purge_at, idempotency_key) VALUES
        (${rx}, 'account', 'immediate', 'pending', ${x}, ${booth}, 'active', now() - interval '10 days', ${rx}),
        (${ry}, 'account', 'immediate', 'pending', ${y}, ${booth}, 'active', now() - interval '10 days' + interval '1 second', ${ry}),
        (${rz}, 'account', 'immediate', 'pending', ${z}, ${zBooth}, 'active', now() - interval '10 days' + interval '2 seconds', ${rz})`;
      try {
        const { processDueWithdrawals } = await import("@/lib/withdrawal/service");
        // 한도 3: 예전 코드는 X 완료 → Y 실패 → Y 재시도(실패) 로 끝나 Z 가 처리되지 않았다
        await processDueWithdrawals(3);
        const states = await owner<{ id: string; status: string; last_error_code: string | null }[]>`
          SELECT id, status, last_error_code FROM withdrawal_request WHERE id IN (${rx}, ${ry}, ${rz})`;
        const byId = Object.fromEntries(states.map((s) => [s.id, s]));
        expect(byId[rx]?.status).toBe("completed");
        expect(byId[ry]).toMatchObject({ status: "failed", last_error_code: "LAST_OWNER" });
        expect(byId[rz]?.status).toBe("completed");
        const [owners] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM account WHERE booth_id = ${booth} AND role = 'owner'`;
        expect(owners?.n).toBe(1);
      } finally {
        await owner`DELETE FROM withdrawal_request WHERE id IN (${rx}, ${ry}, ${rz})`;
        await owner`DELETE FROM booth WHERE id IN (${booth}, ${zBooth})`;
      }
    });
  });
});
