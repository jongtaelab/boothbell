import "server-only";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { clientMeta } from "@/lib/auth";
import { verifyPassword } from "@/lib/auth/password";
import { adminRecoveryCode, adminSession, auditLog, superAdmin } from "@/lib/db/schema";
import { requireAdmin } from "./auth";
import { adminSystem } from "./system";
import { hashAdminSecret, newRecoveryCodes, normalizeRecovery } from "./token";
import { consumeChallengeForAdmin } from "./challenge";

/**
 * 복구 코드 재발급 — 비밀번호 + **메일로 받은 6자리 코드** (2026-09-16 · D-091. 전에는 인증 앱 코드).
 *
 * ★ 비밀번호를 바꾼 직후 24시간은 재발급을 막는다.
 *   메일 계정을 손에 넣은 사람이 비밀번호를 바꾸고 곧바로 복구 코드까지 자기 것으로 돌리는 것을
 *   늦추고, 그 사이 알림 메일로 진짜 주인이 알아채게 한다.
 */
export const ROTATE_LOCK_HOURS = 24;

export async function rotateRecoveryCodes(raw: unknown): Promise<string[] | null> {
  const input = z.object({ password: z.string().min(1).max(256), code: z.string().regex(/^\d{6}$/) }).parse(raw);
  const identity = await requireAdmin();
  if (!identity) return null;
  const meta = await clientMeta();
  const candidate = await adminSystem("rotateRecovery", async (tx) => {
    const [row] = await tx.select({ passwordHash: superAdmin.passwordHash }).from(superAdmin).where(and(eq(superAdmin.id, identity.id), isNull(superAdmin.disabledAt)));
    const [rate] = await tx.select({ n: count() }).from(auditLog).where(and(eq(auditLog.action, "admin.recovery_rotation_failed"), eq(auditLog.targetId, identity.id), gt(auditLog.createdAt, sql`now()-interval '15 minutes'`)));
    return Number(rate?.n ?? 0) >= 5 ? undefined : row;
  });
  if (!candidate) return null;
  const passwordOk = await verifyPassword(input.password, candidate.passwordHash);
  return adminSystem("rotateRecovery", async (tx) => {
    // Serialize with login and other rotations before consuming any credential.
    const [admin] = await tx.select().from(superAdmin).where(eq(superAdmin.id, identity.id)).for("update");
    if (!admin || admin.disabledAt) return null;
    const [session] = await tx.select({ id: adminSession.id }).from(adminSession).where(and(
      eq(adminSession.id, identity.sessionId), eq(adminSession.adminId, identity.id),
      isNull(adminSession.revokedAt), gt(adminSession.expiresAt, sql`clock_timestamp()`),
    )).for("share");
    if (!session) return null;
    const [rate] = await tx.select({ n: count() }).from(auditLog).where(and(
      eq(auditLog.action, "admin.recovery_rotation_failed"), eq(auditLog.targetId, identity.id),
      gt(auditLog.createdAt, sql`now()-interval '15 minutes'`),
    ));
    if (Number(rate?.n ?? 0) >= 5) return null;
    // 비밀번호를 막 바꿨다면 아직 재발급하지 않는다 (ROTATE_LOCK_HOURS).
    const justChanged =
      admin.passwordChangedAt !== null &&
      admin.passwordChangedAt.getTime() > Date.now() - ROTATE_LOCK_HOURS * 60 * 60 * 1000;
    const verified =
      !justChanged && passwordOk && admin.passwordHash === candidate.passwordHash
        ? await consumeChallengeForAdmin(tx, { adminId: identity.id, code: input.code, purpose: "rotate_recovery" })
        : null;
    await tx.insert(auditLog).values({
      actorType: "system", action: verified === null ? "admin.recovery_rotation_failed" : "admin.recovery_rotated",
      targetType: "superadmin", targetId: identity.id, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300),
    });
    if (verified === null) return null;
    await tx.update(adminRecoveryCode).set({ usedAt: sql`now()` }).where(and(eq(adminRecoveryCode.adminId, identity.id), isNull(adminRecoveryCode.usedAt)));
    const codes = newRecoveryCodes();
    await tx.insert(adminRecoveryCode).values(codes.map((code) => ({ adminId: identity.id, codeHash: hashAdminSecret(normalizeRecovery(code), "recovery") })));
    return codes;
  });
}
