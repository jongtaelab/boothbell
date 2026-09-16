/**
 * A2 로그인.
 *
 * ★ 예외 ③ — 이메일로 계정을 찾기 전에는 부스를 모른다.
 *
 * 순서가 중요하다
 *   [tx 1] 제한 확인 · 계정 조회      ← 짧게
 *          해시 검증 (수백 ms)         ← **트랜잭션 밖**. 커넥션을 쥐지 않는다
 *   [tx 2] 세션 발급 · 감사 기록       ← 짧게
 *
 * 실패 이유를 알려준다 (2026-09-16 · D-092) — 없는 이메일 · 틀린 비밀번호 · 인증 안 된 계정.
 *   가입 화면이 이미 "이미 가입된 이메일" 을 알려주므로 로그인에서만 숨기는 보안 이득이 없었고,
 *   사용자는 "계정이 없는 건지" 를 몰라 헤맸다. 대신 IP 기준 제한은 그대로다.
 *   재설정(A3)은 메일이 나가는 경로라 여전히 가입 여부를 숨긴다.
 * 계정이 없어도 더미 해시로 검증을 돌린다 — 한 요청의 비용을 같게 해 제한 우회 대입을 느리게.
 * 계정을 잠그지 않는다 (04 §7.2). IP 기준으로 기다리게만 한다.
 * 인증 안 된 계정(예전 가입 방식)은 비밀번호가 맞아도 세션을 만들지 않는다 — 다시 가입하면 정리된다 (sign-up.ts).
 */
import { eq, sql } from "drizzle-orm";
import { account, booth } from "@/lib/db/schema";
import { writeAuthAudit, type ClientMeta } from "./audit";
import { hashPassword, needsRehash, verifyDummy, verifyPassword } from "./password";
import { createSession } from "./session";
import { assumeAuthenticatedAccount, authSystem } from "./system";
import { loginRetryAfter } from "./throttle";
import { logInInput } from "./validate";

export const LOGIN_NO_ACCOUNT = "가입되지 않은 이메일입니다.";
export const LOGIN_WRONG_PASSWORD = "비밀번호가 올바르지 않습니다.";
export const LOGIN_UNVERIFIED_OWNER = "이메일 인증이 끝나지 않은 가입입니다. 같은 이메일로 다시 가입해 주세요.";
export const LOGIN_UNVERIFIED_STAFF = "이메일 인증이 끝나지 않은 계정입니다. 부스 대표에게 초대를 다시 요청해 주세요.";

export type LogInFailureReason = "no_account" | "wrong_password" | "unverified_owner" | "unverified_staff" | "suspended" | "throttled";

export type LogInResult =
  | { ok: true; token: string; expiresAt: Date }
  | { ok: false; error: string; reason: LogInFailureReason; field?: "email" | "password"; retryAfter?: number };

export async function logIn(raw: unknown, meta: ClientMeta): Promise<LogInResult> {
  const parsed = logInInput.safeParse(raw);
  const email = parsed.success ? parsed.data.email : "";
  const password = parsed.success ? parsed.data.password : "";

  // [tx 1]
  const found = await authSystem("logIn", async (tx) => {
    const retryAfter = await loginRetryAfter(tx, meta);
    if (retryAfter > 0) return { retryAfter } as const;
    if (!email) return { acc: null } as const;
    const [acc] = await tx
      .select({
        id: account.id,
        boothId: account.boothId,
        passwordHash: account.passwordHash,
        role: account.role,
        emailVerified: account.emailVerified,
        boothStatus: booth.status,
      })
      .from(account)
      .innerJoin(booth, eq(booth.id, account.boothId))
      .where(eq(account.email, email))
      .limit(1);
    return { acc: acc ?? null } as const;
  });

  if ("retryAfter" in found) {
    return {
      ok: false,
      reason: "throttled",
      error: `로그인 시도가 많습니다. ${found.retryAfter}초 후 다시 시도해 주세요.`,
      retryAfter: found.retryAfter,
    };
  }

  // 트랜잭션 밖
  const acc = found.acc;
  const passwordOk = acc ? await verifyPassword(password, acc.passwordHash) : await verifyDummy(password);
  // 04 §3 — 정지된 부스의 staff 는 들어오지 못한다. 비밀번호를 맞힌 사람에게만 이유를 알려준다.
  const suspendedStaff = passwordOk && acc?.boothStatus === "suspended" && acc.role !== "owner";
  const unverified = passwordOk && acc !== null && !acc.emailVerified;
  const rehash = passwordOk && acc && !unverified && needsRehash(acc.passwordHash) ? await hashPassword(password) : null;

  // [tx 2]
  return authSystem("logIn", async (tx) => {
    if (!acc || !passwordOk) {
      await writeAuthAudit(tx, {
        action: "auth.login_failed", meta, boothId: acc?.boothId ?? null, accountId: acc?.id ?? null,
      });
      if (!acc) {
        return email
          ? { ok: false, reason: "no_account", field: "email", error: LOGIN_NO_ACCOUNT } as const
          : { ok: false, reason: "no_account", field: "email", error: "이메일을 입력해 주세요." } as const;
      }
      return { ok: false, reason: "wrong_password", field: "password", error: LOGIN_WRONG_PASSWORD } as const;
    }
    if (unverified) {
      await writeAuthAudit(tx, { action: "auth.login_unverified", meta, boothId: acc.boothId, accountId: acc.id });
      return acc.role === "owner"
        ? { ok: false, reason: "unverified_owner", error: LOGIN_UNVERIFIED_OWNER } as const
        : { ok: false, reason: "unverified_staff", error: LOGIN_UNVERIFIED_STAFF } as const;
    }
    if (suspendedStaff) {
      await writeAuthAudit(tx, { action: "auth.login_failed", meta, boothId: acc.boothId, accountId: acc.id });
      return { ok: false, reason: "suspended", error: "이 부스는 이용이 정지되었습니다. 부스 대표에게 문의해 주세요." } as const;
    }
    await tx.update(account)
      .set({ lastLoginAt: sql`now()`, ...(rehash ? { passwordHash: rehash } : {}) })
      .where(eq(account.id, acc.id));
    const s = await createSession(tx, { boothId: acc.boothId, accountId: acc.id, meta });
    await assumeAuthenticatedAccount(tx, { boothId: acc.boothId, accountId: acc.id });
    await writeAuthAudit(tx, { action: "auth.login", meta, boothId: acc.boothId, accountId: acc.id, byAccount: true });
    return { ok: true, ...s } as const;
  });
}
