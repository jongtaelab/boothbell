/**
 * 테스트용 "살아 있는 관리자 세션".
 *
 * 2026-09-15 (W9-1) 부터 슈퍼어드민 RLS 정책은 app_superadmin_live() 로 실제 세션 토큰 해시를 확인한다.
 * 임의의 superadminId 만 넣은 컨텍스트는 0행을 본다. 감사 로그 등을 슈퍼어드민으로 읽는 테스트는
 * 이 헬퍼로 관리자·세션 행을 소유자 연결로 만든 뒤 그 컨텍스트를 쓴다.
 */
import { randomUUID } from "node:crypto";
import type postgres from "postgres";

export type LiveAdmin = {
  ctx: { type: "superadmin"; superadminId: string; sessionTokenHash: string; reason: string };
  sessionId: string;
  token: string;
  cleanup: () => Promise<void>;
};

/** 소유자 연결(DIRECT_URL)로 관리자 1명과 1시간짜리 세션을 만든다. 정리하면 관리자·세션이 함께 지워진다. */
export async function seedLiveAdmin(owner: postgres.Sql, reason: string): Promise<LiveAdmin> {
  process.env.ADMIN_SESSION_SECRET ??= "isolated-admin-test-key-".repeat(3);
  const { hashAdminSecret, newAdminToken } = await import("@/lib/admin/token");
  const id = randomUUID();
  const token = newAdminToken();
  const tokenHash = hashAdminSecret(token, "session");
  await owner`INSERT INTO super_admin (id, email, password_hash, totp_secret_enc)
    VALUES (${id}, ${`live-admin-${id}@example.invalid`}, 'test-hash', 'test-secret')`;
  const [session] = await owner<{ id: string }[]>`INSERT INTO admin_session (admin_id, token_hash, expires_at)
    VALUES (${id}, ${tokenHash}, now() + interval '1 hour') RETURNING id`;
  return {
    ctx: { type: "superadmin", superadminId: id, sessionTokenHash: tokenHash, reason },
    sessionId: session!.id,
    token,
    cleanup: async () => {
      await owner`DELETE FROM super_admin WHERE id = ${id}`;
    },
  };
}

/** 소유자 연결을 잠깐 열어 살아 있는 관리자 컨텍스트로 fn 을 실행하고 정리한다. */
export async function asLiveAdmin<T>(reason: string, fn: (ctx: LiveAdmin["ctx"]) => Promise<T>): Promise<T> {
  const pg = (await import("postgres")).default;
  const owner = pg(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
  const admin = await seedLiveAdmin(owner, reason);
  try {
    return await fn(admin.ctx);
  } finally {
    await admin.cleanup();
    await owner.end({ timeout: 5 });
  }
}
