import { verifyDummy, verifyPassword } from "@/lib/auth/password";
import { matchingTotpStep } from "./totp";
import { adminConfigured, hashAdminSecret, newAdminToken, normalizeRecovery } from "./token";
import { getAdminSession } from "./session";
import type { ClientMeta } from "@/lib/auth";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { adminRecoveryCode, adminSession, auditLog, superAdmin } from "@/lib/db/schema";
import { decrypt } from "@/lib/crypto";
import { adminSystem } from "./system";

export async function authenticateAdmin(input: { email: string; password: string; totp: string; recoveryCode?: string }, meta: ClientMeta) {
  if (!adminConfigured() || input.email.length > 254 || input.password.length > 256 || input.totp.length > 6 || (input.recoveryCode?.length ?? 0) > 40) return false as const;
  const email = input.email.trim().toLowerCase();
  const ip = meta.ip ?? "unknown";
  const candidate = await adminSystem("loginCandidate", async (tx) => {
    const [rate] = await tx.select({ n: count() }).from(auditLog).where(and(eq(auditLog.action, "admin.login_failed"), eq(auditLog.ip, ip), gt(auditLog.createdAt, sql`now()-interval '15 minutes'`)));
    if (Number(rate?.n ?? 0) >= 5) return { blocked: true as const };
    const [row] = await tx.select({ id: superAdmin.id, passwordHash: superAdmin.passwordHash }).from(superAdmin).where(eq(superAdmin.email, email)).limit(1);
    return row;
  });
  if (candidate && "blocked" in candidate) return false as const;
  // Expensive password work stays outside a transaction.
  const passwordOk = candidate ? await verifyPassword(input.password, candidate.passwordHash) : await verifyDummy(input.password);
  return adminSystem("authenticate", async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('admin-login:' || ${ip}, 0))`);
    const [rate] = await tx.select({ n: count() }).from(auditLog).where(and(eq(auditLog.action, "admin.login_failed"), eq(auditLog.ip, ip), gt(auditLog.createdAt, sql`now()-interval '15 minutes'`)));
    if (Number(rate?.n ?? 0) >= 5) return false as const;
    const [row] = candidate ? await tx.select().from(superAdmin).where(eq(superAdmin.id, candidate.id)).for("update").limit(1) : [];
    let accepted = Boolean(row && !row.disabledAt && passwordOk && row.passwordHash === candidate?.passwordHash);
    let recovered = false;
    if (accepted && row) {
      if (input.recoveryCode) {
        const normalized = normalizeRecovery(input.recoveryCode);
        if (!/^[A-F0-9]{20}$/.test(normalized)) accepted = false;
        else {
          const [used] = await tx.update(adminRecoveryCode).set({ usedAt: sql`now()` }).where(and(eq(adminRecoveryCode.adminId, row.id), eq(adminRecoveryCode.codeHash, hashAdminSecret(normalized, "recovery")), isNull(adminRecoveryCode.usedAt))).returning({ id: adminRecoveryCode.id });
          accepted = Boolean(used); recovered = accepted;
        }
      } else {
        const step = matchingTotpStep(input.totp, decrypt(row.totpSecretEnc), row.lastTotpStep);
        accepted = step !== null;
        if (step !== null) await tx.update(superAdmin).set({ lastTotpStep: step }).where(eq(superAdmin.id, row.id));
      }
    }
    await tx.insert(auditLog).values({ actorType: "system", action: accepted ? (recovered ? "admin.login_recovery" : "admin.login") : "admin.login_failed", targetType: "superadmin", targetId: candidate?.id ?? null, ip, userAgent: meta.userAgent?.slice(0,300) ?? null });
    if (!accepted || !row) return false as const;
    const token = newAdminToken();
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    // Recovery implies possible device loss: revoke every earlier session.
    if (recovered) await tx.update(adminSession).set({ revokedAt: sql`now()` }).where(and(eq(adminSession.adminId,row.id),isNull(adminSession.revokedAt)));
    await tx.insert(adminSession).values({ adminId: row.id, tokenHash: hashAdminSecret(token,"session"), expiresAt, recovered, ip, userAgent: meta.userAgent?.slice(0,300) ?? null });
    await tx.update(superAdmin).set({ lastLoginAt: sql`now()` }).where(eq(superAdmin.id,row.id));
    return { id: row.id, token, expiresAt };
  });
}
export async function requireAdmin() { return getAdminSession(); }
