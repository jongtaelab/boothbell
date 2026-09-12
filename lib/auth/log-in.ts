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
 * 실패 문구는 하나다 — 이메일이 없는지 비밀번호가 틀렸는지 알려주지 않는다.
 * 계정이 없어도 더미 해시로 검증을 돌린다 — 응답 시간으로도 알 수 없게.
 * 계정을 잠그지 않는다 (04 §7.2). IP 기준으로 기다리게만 한다.
 */
import { eq, sql } from "drizzle-orm";
import { account, booth } from "@/lib/db/schema";
import { writeAuthAudit, type ClientMeta } from "./audit";
import { hashPassword, needsRehash, verifyDummy, verifyPassword } from "./password";
import { createSession } from "./session";
import type { AuthResult } from "./sign-up";
import { assumeAuthenticatedAccount, authSystem } from "./system";
import { loginRetryAfter } from "./throttle";
import { logInInput } from "./validate";

export const LOGIN_FAILED = "이메일 또는 비밀번호가 올바르지 않습니다.";

export async function logIn(raw: unknown, meta: ClientMeta): Promise<AuthResult> {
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
      error: `로그인 시도가 많습니다. ${found.retryAfter}초 후 다시 시도해 주세요.`,
      retryAfter: found.retryAfter,
    };
  }

  // 트랜잭션 밖
  const acc = found.acc;
  const passwordOk = acc ? await verifyPassword(password, acc.passwordHash) : await verifyDummy(password);
  // 04 §3 — 정지된 부스의 staff 는 들어오지 못한다. 비밀번호를 맞힌 사람에게만 이유를 알려준다.
  const suspendedStaff = passwordOk && acc?.boothStatus === "suspended" && acc.role !== "owner";
  const rehash = passwordOk && acc && needsRehash(acc.passwordHash) ? await hashPassword(password) : null;

  // [tx 2]
  return authSystem("logIn", async (tx) => {
    if (!passwordOk || !acc || suspendedStaff) {
      await writeAuthAudit(tx, {
        action: "auth.login_failed", meta, boothId: acc?.boothId ?? null, accountId: acc?.id ?? null,
      });
      return {
        ok: false,
        error: suspendedStaff ? "이 부스는 이용이 정지되었습니다. 부스 대표에게 문의해 주세요." : LOGIN_FAILED,
      } as const;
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
