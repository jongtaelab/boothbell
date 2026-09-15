/**
 * 팀원 초대 수락 — 실 DB.
 *
 * 2026-09-14 발견: acceptInvite 가 system 문맥에서 actor=account 감사 행을 넣어
 * audit_insert 정책에 거부되고 트랜잭션 전체가 롤백됐다. catch 가 모든 오류를 삼켜
 * 사용자는 "이미 가입된 이메일" 로만 봤다. 이 경로를 실행하는 테스트가 없었다.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { hasOwnerDatabase, hasRealDatabase, loadEnvLocal } from "./helpers/env";
import { asLiveAdmin } from "./helpers/admin-session";

loadEnvLocal();
const HAS_DB = hasRealDatabase() && !!process.env.SESSION_SECRET;
const RUN = randomUUID().slice(0, 8);
const SLUG_A = `verify-invite-a-${RUN}`;
const SLUG_B = `verify-invite-b-${RUN}`;
const PW = "correct-horse-battery-1";
const meta = { ip: `test-invite-${RUN}`, userAgent: "vitest" };

type Owner = { boothId: string; accountId: string };

async function seedOwner(slug: string, email: string): Promise<Owner> {
  const { withSystem } = await import("@/lib/db/tx");
  return withSystem(async (tx) => {
    const [b] = await tx.execute(sql`INSERT INTO booth (name, slug, status) VALUES ('초대 검증', ${slug}, 'active') RETURNING id`) as unknown as { id: string }[];
    const [a] = await tx.execute(sql`
      INSERT INTO account (booth_id, email, password_hash, role, name, email_verified)
      VALUES (${b!.id}, ${email}, 'test-hash', 'owner', '대표', true) RETURNING id
    `) as unknown as { id: string }[];
    return { boothId: b!.id, accountId: a!.id };
  });
}

function ownerSession(o: Owner) {
  return {
    boothId: o.boothId, accountId: o.accountId, sessionId: randomUUID(), role: "owner",
    emailVerified: true, boothStatus: "active", entitlement: "pilot",
  } as const;
}

describe.skipIf(!HAS_DB)("팀원 초대 수락 — 실 DB", { timeout: 30_000 }, () => {
  let boothA: Owner;
  let boothB: Owner;

  beforeAll(async () => {
    boothA = await seedOwner(SLUG_A, `invite-owner-a-${RUN}@example.invalid`);
    boothB = await seedOwner(SLUG_B, `invite-owner-b-${RUN}@example.invalid`);
  });

  afterAll(async () => {
    const { withSystem } = await import("@/lib/db/tx");
    await withSystem((tx) => tx.execute(sql`DELETE FROM booth WHERE slug IN (${SLUG_A}, ${SLUG_B})`));
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  it("초대를 수락하면 staff 계정과 세션이 생기고 account 감사 기록이 남는다", async () => {
    const { inviteTeamMember } = await import("@/lib/domain/team/service");
    const { acceptInvite } = await import("@/lib/team");
    const { resolveSession } = await import("@/lib/auth/session");
    const { withSuperadmin } = await import("@/lib/db/tx");

    const email = `invite-staff-${RUN}@example.invalid`;
    const invite = await inviteTeamMember(ownerSession(boothA) as never, email);
    const result = await acceptInvite({ token: invite.token, name: "새 팀원", password: PW }, meta);
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;

    const session = await resolveSession(result.token);
    expect(session).toMatchObject({ boothId: boothA.boothId, role: "staff" });
    // 초대 메일 링크로 수락했으므로 이메일 인증 완료 — /app 진입 시 /verify 로 가지 않는다 (R-8 · 결정 S4)
    expect(session!.emailVerified).toBe(true);

    // 감사 원장은 슈퍼어드민만 읽는다. 정책이 살아 있는 관리자 세션을 확인하므로(W9-1) 소유자 연결로 세션을 만든다
    if (hasOwnerDatabase()) {
      const rows = await asLiveAdmin("초대 수락 감사 검증", (admin) => withSuperadmin(admin, (tx) => tx.execute(sql`
        SELECT actor_type, actor_id, target_id FROM audit_log
        WHERE booth_id = ${boothA.boothId} AND action = 'team.invite_accepted'
      `))) as unknown as { actor_type: string; actor_id: string; target_id: string }[];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actor_type: "account", actor_id: session!.accountId, target_id: session!.accountId });
    }

    // 같은 링크는 다시 쓸 수 없다
    const again = await acceptInvite({ token: invite.token, name: "두 번째", password: PW }, meta);
    expect(again).toEqual({ ok: false, error: "초대 링크가 만료됐거나 이미 사용됐습니다" });
  });

  it("다른 부스에 이미 가입된 이메일이면 로그인 안내를 돌려준다", async () => {
    const { inviteTeamMember } = await import("@/lib/domain/team/service");
    const { acceptInvite } = await import("@/lib/team");
    const taken = `invite-owner-b-${RUN}@example.invalid`;
    const invite = await inviteTeamMember(ownerSession(boothA) as never, taken);
    const result = await acceptInvite({ token: invite.token, name: "중복", password: PW }, meta);
    expect(result).toEqual({ ok: false, error: "이미 가입된 이메일입니다. 로그인해 주세요." });
    void boothB;
  });

  it("입력이 틀리면 DB 에 닿기 전에 거절한다", async () => {
    const { acceptInvite } = await import("@/lib/team");
    expect(await acceptInvite({ token: "short", name: "이름", password: PW }, meta)).toMatchObject({ ok: false });
    expect(await acceptInvite({ token: "x".repeat(43), name: "", password: PW }, meta)).toMatchObject({ ok: false });
  });
});
