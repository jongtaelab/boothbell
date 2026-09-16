/**
 * 이메일 코드 전환에서 새로 생긴 규칙 (2026-09-16 · D-091).
 *
 * 여기서 확인하는 것
 *   · 관리자 계정 단위 잠금 — 여러 IP 로 흩어서 한 계정을 두드려도 막힌다 (10 §10.7 빈틈)
 *   · 비밀번호 변경 — 현재 비밀번호 + 메일 코드 · 다른 세션 전부 폐기 · 알림
 *   · 비밀번호를 바꾼 직후 24시간은 복구 코드를 재발급하지 않는다
 *
 * ★ 메일은 한 통도 보내지 않는다. 보낼 내용은 반환값으로 오고, 발송은 Server Action 이 한다.
 */
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hasOwnerDatabase, loadEnvLocal } from "./helpers/env";

const browser = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (browser.token ? { value: browser.token } : undefined) }),
  headers: async () => ({ get: () => null }),
}));
loadEnvLocal();

describe.skipIf(!hasOwnerDatabase())("관리자 이메일 코드 — 잠금·비밀번호 변경", { timeout: 30000 }, () => {
  const adminId = randomUUID();
  const email = `${adminId}@example.invalid`;
  const password = "local-admin-code-test-password";
  let owner: ReturnType<typeof postgres>;
  let auth: typeof import("@/lib/admin/auth");
  let reauth: typeof import("@/lib/admin/reauth");
  let recovery: typeof import("@/lib/admin/recovery");
  let token: typeof import("@/lib/admin/token");
  let passwordHash: string;

  beforeAll(async () => {
    process.env.ADMIN_SESSION_SECRET ??= "isolated-admin-test-key-".repeat(3);
    owner = postgres(process.env.DIRECT_URL!, { max: 1, prepare: false, onnotice: () => {} });
    auth = await import("@/lib/admin/auth");
    reauth = await import("@/lib/admin/reauth");
    recovery = await import("@/lib/admin/recovery");
    token = await import("@/lib/admin/token");
    const { hashPassword } = await import("@/lib/auth/password");
    passwordHash = await hashPassword(password);
    await owner`INSERT INTO super_admin(id,email,password_hash) VALUES(${adminId},${email},${passwordHash})`;
  });
  afterAll(async () => {
    if (!owner) return;
    await owner`DELETE FROM super_admin WHERE id=${adminId}`;
    await owner.end();
    const { getSqlClient } = await import("@/lib/db/client");
    await getSqlClient().end({ timeout: 5 });
  });

  /** 로그인해서 그 세션 쿠키를 브라우저에 꽂는다. */
  async function signIn() {
    const started = await auth.startAdminLogin({ email, password }, { ip: `code-${randomUUID()}`, userAgent: "test" });
    if (started === false || started.kind !== "challenge") throw new Error("challenge expected");
    const done = await auth.finishAdminLogin(
      { challengeToken: started.token, code: started.mail.code },
      { ip: `code-${randomUUID()}`, userAgent: "test" },
    );
    if (done === false) throw new Error("login failed");
    browser.token = done.token;
    return done;
  }

  // 잠금 테스트는 **자기 관리자**를 따로 만든다 — 감사 로그는 지울 수 없어서(불변 원장)
  // 같은 계정을 쓰면 뒤 테스트가 잠긴 채로 시작한다.
  it("한 계정을 여러 IP 로 두드려도 15분 10회에서 막힌다", async () => {
    const lockId = randomUUID();
    const lockEmail = `${lockId}@example.invalid`;
    await owner`INSERT INTO super_admin(id,email,password_hash) VALUES(${lockId},${lockEmail},${passwordHash})`;
    try {
      const wrong = (ip: string) => auth.startAdminLogin({ email: lockEmail, password: "wrong" }, { ip, userAgent: "test" });
      // IP 는 매번 바꾼다 — IP 잠금(5회)이 아니라 계정 잠금(10회)이 걸리는지 본다
      for (let i = 0; i < 10; i++) expect(await wrong(`spread-${randomUUID()}`)).toBe(false);
      // 열 번째 뒤에는 맞는 비밀번호도, 새 IP 에서도 거부된다
      expect(await auth.startAdminLogin({ email: lockEmail, password }, { ip: `spread-${randomUUID()}`, userAgent: "test" })).toBe(false);
      const [pending] = await owner`SELECT count(*)::int AS n FROM admin_email_challenge WHERE admin_id=${lockId}`;
      expect(pending?.n).toBe(0); // 잠긴 동안에는 코드 메일도 나가지 않는다
    } finally {
      await owner`DELETE FROM super_admin WHERE id=${lockId}`;
    }
  });

  it("비밀번호 변경은 현재 비밀번호와 메일 코드를 모두 요구하고, 다른 세션을 끊는다", async () => {
    const current = await signIn();
    const other = await auth.startAdminLogin({ email, password }, { ip: `other-${randomUUID()}`, userAgent: "test" });
    if (other === false || other.kind !== "challenge") throw new Error("challenge expected");
    const otherSession = await auth.finishAdminLogin(
      { challengeToken: other.token, code: other.mail.code },
      { ip: `other-${randomUUID()}`, userAgent: "test" },
    );
    if (otherSession === false) throw new Error("login failed");

    const next = "changed-admin-password-2026";
    const pending = await reauth.requestAdminCode("change_password");
    expect(pending?.code).toMatch(/^\d{6}$/);
    const code = pending!.code;

    // 코드가 없거나 현재 비밀번호가 틀리면 바뀌지 않는다
    expect((await reauth.changeAdminPassword({ current: "wrong", next, code })).ok).toBe(false);
    expect((await reauth.changeAdminPassword({ current: password, next, code: "000000" })).ok).toBe(false);
    // 짧은 새 비밀번호도 거부한다 (12자 이상)
    expect((await reauth.changeAdminPassword({ current: password, next: "short", code })).ok).toBe(false);

    const changed = await reauth.changeAdminPassword({ current: password, next, code });
    expect(changed.ok).toBe(true);
    if (!changed.ok) throw new Error("unreachable");
    expect(changed.notice.to).toBe(email);

    // 다른 기기 세션은 끊기고, 지금 쓰는 세션만 남는다
    const session = await import("@/lib/admin/session");
    expect(await session.resolveAdminSession(otherSession.token)).toBeNull();
    expect(await session.resolveAdminSession(current.token)).not.toBeNull();
    // 옛 비밀번호로는 더 이상 1단계를 통과하지 못한다
    expect(await auth.startAdminLogin({ email, password }, { ip: `old-${randomUUID()}`, userAgent: "test" })).toBe(false);
    const [row] = await owner`SELECT password_changed_at,password_hash FROM super_admin WHERE id=${adminId}`;
    expect(row?.password_changed_at).not.toBeNull();
    expect(row?.password_hash).not.toBe(passwordHash);
    // 감사에는 비밀번호도 코드도 남지 않는다
    const logs = await owner`SELECT * FROM audit_log WHERE target_id=${adminId}`;
    expect(JSON.stringify(logs)).not.toContain(next);
    expect(JSON.stringify(logs)).not.toContain(code);
  });

  it("비밀번호를 막 바꿨으면 24시간 동안 복구 코드를 재발급하지 않는다", async () => {
    // 앞 테스트가 password_changed_at 을 방금으로 만들어 두었다
    const pending = await reauth.requestAdminCode("rotate_recovery");
    expect(pending).not.toBeNull();
    expect(await recovery.rotateRecoveryCodes({ password: "changed-admin-password-2026", code: pending!.code })).toBeNull();

    // 24시간이 지나면 다시 된다. 거절된 시도는 코드를 쓰지 않았으므로 같은 코드가 아직 살아 있다.
    await owner`UPDATE super_admin SET password_changed_at=now()-interval '25 hours' WHERE id=${adminId}`;
    const codes = await recovery.rotateRecoveryCodes({ password: "changed-admin-password-2026", code: pending!.code });
    expect(codes).toHaveLength(10);
    const [count] = await owner`SELECT count(*)::int AS n FROM admin_recovery_code WHERE admin_id=${adminId} AND used_at IS NULL`;
    expect(count?.n).toBe(10);
    expect(token.normalizeRecovery(codes![0]!)).toMatch(/^[A-F0-9]{20}$/);
  });
});
