/**
 * A3 비밀번호 재설정.
 *
 * 04 §6.5 — 슈퍼어드민도 남의 비밀번호를 바꿀 수 없다. **이게 유일한 복구 경로다.**
 *
 * ★ 예외 ④ requestPasswordReset — 이메일만 가지고 온다. 부스를 모른다.
 * ★ 예외 ⑤ resetPassword        — 링크의 토큰만 가지고 온다. 부스를 모른다.
 *
 * 규칙 (02 §12.4)
 *  - 토큰은 DB 에 HMAC 해시만 · 1회용 · 30분
 *  - 성공하면 그 계정의 세션을 **전부** 끊는다 (04 §5.1 — 탈취된 세션을 끊는 유일한 수단)
 *  - 없는 이메일에도 **같은 응답** — 가입자 명단이 새지 않게
 *  - 메일은 **커밋 후 · 응답 뒤**에 보낸다. 이 파일은 보내지 않는다 —
 *    보낼 내용(pending)만 돌려주고 Server Action 이 after() 로 보낸다
 */
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { account, passwordReset } from "@/lib/db/schema";
import { writeAuthAudit, type ClientMeta } from "./audit";
import { hashPassword } from "./password";
import { revokeAllForAccount } from "./session";
import { authSystem } from "./system";
import { resetBlockedByIp, resetBlockedForAccount } from "./throttle";
import { hashToken, isTokenShape, newToken } from "./token";
import { firstError, resetInput, resetRequestInput } from "./validate";

export const RESET_MINUTES = 30;
export const RESET_REQUESTED =
  "가입된 이메일이라면 비밀번호 재설정 링크를 보냈습니다. 메일함(스팸함 포함)을 확인해 주세요. 링크는 30분 동안 유효합니다.";
export const RESET_LINK_INVALID = "링크가 만료되었거나 이미 사용되었습니다. 재설정을 다시 요청해 주세요.";

/** 보낼 메일. 계정이 없거나 제한에 걸리면 null — 호출한 쪽은 **어느 경우든 같은 문구**를 보여준다 */
export type PendingResetMail = { to: string; token: string } | null;

export async function requestPasswordReset(raw: unknown, meta: ClientMeta): Promise<PendingResetMail> {
  const parsed = resetRequestInput.safeParse(raw);
  const email = parsed.success ? parsed.data.email : "";

  return authSystem("requestPasswordReset", async (tx) => {
    if (await resetBlockedByIp(tx, meta)) return null;

    const [acc] = email
      ? await tx.select({ id: account.id, boothId: account.boothId, email: account.email })
          .from(account).where(eq(account.email, email)).limit(1)
      : [];

    // 없는 이메일도 기록한다 — IP 기준 제한이 이 기록을 센다
    if (!acc) {
      await writeAuthAudit(tx, { action: "auth.reset_requested", meta });
      return null;
    }
    if (await resetBlockedForAccount(tx, acc.id)) return null;

    // 새 링크를 만들면 이전 링크는 죽인다 — 살아 있는 링크는 늘 하나
    await tx.update(passwordReset).set({ usedAt: sql`now()` })
      .where(and(eq(passwordReset.accountId, acc.id), isNull(passwordReset.usedAt)));

    const token = newToken();
    await tx.insert(passwordReset).values({
      boothId: acc.boothId,
      accountId: acc.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
      requestedIp: meta.ip,
    });
    await writeAuthAudit(tx, { action: "auth.reset_requested", meta, boothId: acc.boothId, accountId: acc.id });
    return { to: acc.email, token };
  });
}

export type ResetResult = { ok: true } | { ok: false; error: string; field?: "password" };

export async function resetPassword(raw: unknown, meta: ClientMeta): Promise<ResetResult> {
  const parsed = resetInput.safeParse(raw);
  if (!parsed.success) {
    const isPassword = parsed.error.issues[0]?.path[0] === "password";
    return isPassword
      ? { ok: false, error: firstError(parsed.error), field: "password" }
      : { ok: false, error: RESET_LINK_INVALID };
  }
  const { token, password } = parsed.data;
  if (!isTokenShape(token)) return { ok: false, error: RESET_LINK_INVALID };

  // 해시는 트랜잭션 밖에서
  const passwordHash = await hashPassword(password);
  const tokenHash = hashToken(token);

  return authSystem("resetPassword", async (tx) => {
    // FOR UPDATE — 같은 링크를 두 번 동시에 눌러도 한 번만 성공한다
    const [row] = await tx
      .select({ id: passwordReset.id, accountId: passwordReset.accountId, boothId: passwordReset.boothId })
      .from(passwordReset)
      .where(and(
        eq(passwordReset.tokenHash, tokenHash),
        isNull(passwordReset.usedAt),
        gt(passwordReset.expiresAt, sql`now()`),
      ))
      .for("update")
      .limit(1);
    if (!row) return { ok: false, error: RESET_LINK_INVALID } as const;

    await tx.update(passwordReset).set({ usedAt: sql`now()` }).where(eq(passwordReset.id, row.id));
    await tx.update(account).set({ passwordHash }).where(eq(account.id, row.accountId));
    await revokeAllForAccount(tx, row.accountId);
    await writeAuthAudit(tx, { action: "auth.password_reset", meta, boothId: row.boothId, accountId: row.accountId });
    return { ok: true } as const;
  });
}
