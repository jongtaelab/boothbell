import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { requestWithdrawal, restoreWithdrawal } from "@/lib/withdrawal";
import { hasOwnerDatabase, hasRealDatabase, loadEnvLocal } from "./helpers/env";
import { asLiveAdmin } from "./helpers/admin-session";

loadEnvLocal();
const HAS_DB = hasRealDatabase();

const fakeSession = { sessionId: "s", boothId: "00000000-0000-0000-0000-000000000001", accountId: "00000000-0000-0000-0000-000000000002", role: "staff", emailVerified: true, boothStatus: "active", entitlement: "active" } as const;

describe("회원 탈퇴 입력 경계", () => {
  it("정확한 확인 문구가 아니면 DB에 접근하기 전에 거부한다", async () => {
    const result = await requestWithdrawal(fakeSession, { password: "secret", scope: "account", mode: "grace", confirmation: "삭제" });
    expect(result).toEqual({ ok: false, code: "INVALID_CONFIRMATION", error: "확인 문구가 올바르지 않습니다." });
  });

  it("서버 정책이 허용하지 않으면 DB에 접근하기 전에 거부한다", async () => {
    const input = { password: "secret", scope: "account", mode: "grace", confirmation: "탈퇴" } as const;
    expect(await requestWithdrawal({ ...fakeSession, emailVerified: false }, input)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await requestWithdrawal({ ...fakeSession, boothStatus: "deleting" }, input)).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe.skipIf(!HAS_DB)("회원 탈퇴 — 실 DB", () => {
  const slug = "verify-withdrawal";
  const emailA = "verify-withdrawal-a@example.invalid";
  const emailB = "verify-withdrawal-b@example.invalid";

  async function cleanup() {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem(async (tx) => {
      await tx.execute(sql`DELETE FROM withdrawal_request WHERE booth_id IN (SELECT id FROM booth WHERE slug=${slug}) OR account_id IN (SELECT id FROM account WHERE email IN (${emailA}, ${emailB}))`);
      await tx.execute(sql`DELETE FROM booth WHERE slug=${slug}`);
    });
  }

  async function seed() {
    await cleanup();
    const { withSystem } = await import("@/lib/db/tx");
    const { hashPassword } = await import("@/lib/auth/password");
    const passwordHash = await hashPassword("withdrawal-pass-123!");
    return withSystem(async (tx) => {
      const booths = await tx.execute(sql`INSERT INTO booth(name, slug) VALUES ('탈퇴검증부스', ${slug}) RETURNING id`);
      const boothId = (booths as unknown as { id: string }[])[0]!.id;
      const accounts = await tx.execute(sql`INSERT INTO account(booth_id,email,password_hash,role,name) VALUES
        (${boothId},${emailA},${passwordHash},'owner','A'), (${boothId},${emailB},${passwordHash},'owner','B') RETURNING id,email`);
      const list = accounts as unknown as { id: string; email: string }[];
      return { boothId, accountA: list.find((a) => a.email === emailA)!.id, accountB: list.find((a) => a.email === emailB)!.id };
    });
  }

  afterAll(async () => {
    await cleanup();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("7일 유예 요청은 세션을 끊고 복구하면 계정 표시를 되돌린다", async () => {
    const ids = await seed();
    const s = { sessionId: "unused", boothId: ids.boothId, accountId: ids.accountA, role: "owner", emailVerified: true, boothStatus: "setup", entitlement: "none" } as const;
    const requested = await requestWithdrawal(s, { password: "withdrawal-pass-123!", scope: "account", mode: "grace", confirmation: "탈퇴" });
    expect(requested.ok).toBe(true);
    if (!requested.ok || !requested.recoveryToken) throw new Error("복구 토큰 없음");
    const { withSuperadmin } = await import("@/lib/db/tx");
    // 감사 원장은 살아 있는 관리자 세션으로만 읽힌다 (W9-1)
    if (hasOwnerDatabase()) {
      const audits = await asLiveAdmin("탈퇴 감사 검증", (admin) => withSuperadmin(admin, (tx) => tx.execute(sql`
        SELECT actor_type, actor_id FROM audit_log WHERE action = 'withdrawal.requested' AND target_id = ${ids.accountA}
      `))) as unknown as { actor_type: string; actor_id: string }[];
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({ actor_type: "account", actor_id: ids.accountA });
    }
    const restored = await restoreWithdrawal(requested.recoveryToken, "withdrawal-pass-123!");
    expect(restored.ok).toBe(true);
    const { withSystem } = await import("@/lib/db/tx");
    const [row] = await withSystem((tx) => tx.execute(sql`SELECT deletion_requested_at FROM account WHERE id=${ids.accountA}`)) as unknown as { deletion_requested_at: Date | null }[];
    expect(row?.deletion_requested_at).toBeNull();
  });

  it("즉시 계정 탈퇴는 다른 owner를 남기고 요청 계정만 영구 삭제한다", async () => {
    const ids = await seed();
    const s = { sessionId: "unused", boothId: ids.boothId, accountId: ids.accountA, role: "owner", emailVerified: true, boothStatus: "setup", entitlement: "none" } as const;
    const result = await requestWithdrawal(s, { password: "withdrawal-pass-123!", scope: "account", mode: "immediate", confirmation: "탈퇴" });
    expect(result.ok).toBe(true);
    const { withSystem } = await import("@/lib/db/tx");
    const [row] = await withSystem((tx) => tx.execute(sql`SELECT count(*)::int AS accounts FROM account WHERE booth_id=${ids.boothId}`)) as unknown as { accounts: number }[];
    expect(row?.accounts).toBe(1);
  });

  it("연결된 활성 구독은 부스 전체 탈퇴를 상태 변경 없이 차단한다", async () => {
    const ids = await seed();
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) => tx.execute(sql`INSERT INTO subscription(booth_id,plan,status,period_start,period_end,provider_ref) VALUES
      (${ids.boothId},'day','active',now(),now()+interval '1 day','linked-test')`));
    const s = { sessionId: "unused", boothId: ids.boothId, accountId: ids.accountA, role: "owner", emailVerified: true, boothStatus: "setup", entitlement: "none" } as const;
    const result = await requestWithdrawal(s, { password: "withdrawal-pass-123!", scope: "booth", mode: "grace", confirmation: "탈퇴", boothName: "탈퇴검증부스" });
    expect(result).toMatchObject({ ok: false, code: "LINKED_SUBSCRIPTION" });
  });

  it("account 컨텍스트는 감사 비식별화 함수를 직접 호출할 수 없다", async () => {
    const ids = await seed();
    const { withBooth } = await import("@/lib/db/tx");
    await expect(withBooth({ type: "account", boothId: ids.boothId, accountId: ids.accountA, role: "owner" }, (tx) =>
      tx.execute(sql`SELECT redact_withdrawal_audit(${ids.accountA}, ${ids.boothId}, false)`),
    )).rejects.toThrow();
  });
});
