import "server-only";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { clientMeta } from "@/lib/auth";
import { verifyPassword } from "@/lib/auth/password";
import { decrypt } from "@/lib/crypto";
import { adminRecoveryCode, adminSession, auditLog, superAdmin } from "@/lib/db/schema";
import { requireAdmin } from "./auth";
import { adminSystem } from "./system";
import { hashAdminSecret, newRecoveryCodes, normalizeRecovery } from "./token";
import { matchingTotpStep } from "./totp";

export async function rotateRecoveryCodes(raw: unknown): Promise<string[] | null> {
  const input = z.object({ password: z.string().min(1).max(256), totp: z.string().regex(/^\d{6}$/) }).parse(raw);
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
    const step = passwordOk && admin.passwordHash === candidate.passwordHash ? matchingTotpStep(input.totp, decrypt(admin.totpSecretEnc), admin.lastTotpStep) : null;
    await tx.insert(auditLog).values({
      actorType: "system", action: step === null ? "admin.recovery_rotation_failed" : "admin.recovery_rotated",
      targetType: "superadmin", targetId: identity.id, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300),
    });
    if (step === null) return null;
    await tx.update(superAdmin).set({ lastTotpStep: step }).where(eq(superAdmin.id, identity.id));
    await tx.update(adminRecoveryCode).set({ usedAt: sql`now()` }).where(and(eq(adminRecoveryCode.adminId, identity.id), isNull(adminRecoveryCode.usedAt)));
    const codes = newRecoveryCodes();
    await tx.insert(adminRecoveryCode).values(codes.map((code) => ({ adminId: identity.id, codeHash: hashAdminSecret(normalizeRecovery(code), "recovery") })));
    return codes;
  });
}
