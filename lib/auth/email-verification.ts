import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { account, auditLog, emailVerification } from "@/lib/db/schema";
import type { ClientMeta } from "./audit";
import { writeAuthAudit } from "./audit";
import type { ResolvedSession } from "./session";
import { authSystem } from "./system";
import { hashToken, isTokenShape, newToken } from "./token";

export const EMAIL_VERIFY_MINUTES = 30;
export const EMAIL_VERIFY_INVALID = "인증 링크가 만료되었거나 이미 사용되었습니다. 새 링크를 요청해 주세요.";
export type PendingVerificationMail = { to: string; token: string } | null;

/** 로그인한 자기 계정에만 새 링크를 만든다. 10분에 3회를 넘으면 조용히 제한한다. */
export async function requestEmailVerification(
  session: ResolvedSession,
  meta: ClientMeta,
): Promise<PendingVerificationMail> {
  if (session.emailVerified) return null;
  return authSystem("requestEmailVerification", async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('email-verify:' || ${session.accountId}, 0))`);
    const [rate] = await tx.select({ n: count() }).from(auditLog).where(and(
      eq(auditLog.action, "auth.email_verification_requested"),
      eq(auditLog.targetId, session.accountId),
      gt(auditLog.createdAt, sql`now() - interval '10 minutes'`),
    ));
    if (Number(rate?.n ?? 0) >= 3) return null;

    const [target] = await tx.select({ email: account.email, verified: account.emailVerified })
      .from(account).where(and(eq(account.id, session.accountId), eq(account.boothId, session.boothId), isNull(account.deletionRequestedAt))).limit(1);
    if (!target || target.verified) return null;

    await tx.update(emailVerification).set({ usedAt: sql`now()` })
      .where(and(eq(emailVerification.accountId, session.accountId), isNull(emailVerification.usedAt)));
    const token = newToken();
    await tx.insert(emailVerification).values({
      boothId: session.boothId,
      accountId: session.accountId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + EMAIL_VERIFY_MINUTES * 60 * 1000),
      requestedIp: meta.ip,
    });
    await writeAuthAudit(tx, {
      action: "auth.email_verification_requested", meta,
      boothId: session.boothId, accountId: session.accountId,
    });
    return { to: target.email, token };
  });
}

export async function verifyEmail(token: unknown, meta: ClientMeta): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isTokenShape(token)) return { ok: false, error: EMAIL_VERIFY_INVALID };
  const tokenHash = hashToken(token);
  return authSystem("verifyEmail", async (tx) => {
    // Share the per-account lock with resend to avoid invalidation/verification races.
    const [candidate] = await tx.select({ accountId: emailVerification.accountId }).from(emailVerification)
      .where(eq(emailVerification.tokenHash, tokenHash)).limit(1);
    if (!candidate) return { ok: false, error: EMAIL_VERIFY_INVALID } as const;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('email-verify:' || ${candidate.accountId}, 0))`);
    const [row] = await tx.select({
      id: emailVerification.id,
      boothId: emailVerification.boothId,
      accountId: emailVerification.accountId,
    }).from(emailVerification).where(and(
      eq(emailVerification.tokenHash, tokenHash),
      isNull(emailVerification.usedAt),
      gt(emailVerification.expiresAt, sql`clock_timestamp()`),
    )).for("update").limit(1);
    if (!row) return { ok: false, error: EMAIL_VERIFY_INVALID } as const;

    await tx.update(emailVerification).set({ usedAt: sql`now()` }).where(eq(emailVerification.id, row.id));
    const [verified] = await tx.update(account).set({ emailVerified: true }).where(and(eq(account.id, row.accountId), isNull(account.deletionRequestedAt))).returning({ id: account.id });
    if (!verified) return { ok: false, error: EMAIL_VERIFY_INVALID } as const;
    await writeAuthAudit(tx, {
      action: "auth.email_verified", meta, boothId: row.boothId, accountId: row.accountId,
    });
    return { ok: true } as const;
  });
}
