import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { clientMeta } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { adminEmailChallenge, adminSession, auditLog, superAdmin } from "@/lib/db/schema";
import { requireAdmin } from "./auth";
import { issueChallenge, consumeChallengeForAdmin } from "./challenge";
import { RESEND_SECONDS, type ChallengePurpose } from "./email-code";
import { adminSystem } from "./system";
import { adminPassword } from "./validate";

/**
 * 이미 로그인한 관리자의 재확인 (2026-09-16 · D-091).
 *
 * /admin/security 의 두 가지 — 복구 코드 재발급 · 비밀번호 변경 — 는 비밀번호에 더해
 * **메일로 받은 코드**를 요구한다. 세션 쿠키만 훔친 사람이 자격증명을 갈아치우지 못하게 한다.
 *
 * ★ 비밀번호 **재설정**(잊었을 때)은 여기에 없다. 소유자 CLI 뿐이다 (결정 E3) —
 *   메일 계정만으로는 비밀번호를 바꿀 수 없어야 한다.
 */

export type PendingReauthCode = { to: string; code: string; purpose: ChallengePurpose };

/** 재확인용 코드를 메일로 받는다. 너무 자주 누르면(60초) 새로 보내지 않는다. */
export async function requestAdminCode(purpose: ChallengePurpose): Promise<PendingReauthCode | null> {
  if (purpose === "login") return null;
  const identity = await requireAdmin();
  if (!identity) return null;
  return adminSystem("changePassword", async (tx) => {
    const [admin] = await tx
      .select({ id: superAdmin.id, email: superAdmin.email })
      .from(superAdmin)
      .where(and(eq(superAdmin.id, identity.id), isNull(superAdmin.disabledAt)))
      .limit(1);
    if (!admin) return null;
    const [recent] = await tx
      .select({ lastSentAt: adminEmailChallenge.lastSentAt })
      .from(adminEmailChallenge)
      .where(and(eq(adminEmailChallenge.adminId, admin.id), eq(adminEmailChallenge.purpose, purpose)))
      .orderBy(desc(adminEmailChallenge.lastSentAt))
      .limit(1);
    if (recent && recent.lastSentAt.getTime() > Date.now() - RESEND_SECONDS * 1000) return null;
    const { code } = await issueChallenge(tx, { adminId: admin.id, purpose });
    return { to: admin.email, code, purpose };
  });
}

export type PasswordChange = { ok: true; notice: { to: string; at: Date } } | { ok: false };

/**
 * 비밀번호 변경 — 현재 비밀번호 + 메일 코드.
 * 성공하면 **다른 세션을 전부 끊고** 알림 메일을 보낸다. 지금 쓰는 세션만 남는다.
 */
export async function changeAdminPassword(input: {
  current: string;
  next: string;
  code: string;
}): Promise<PasswordChange> {
  const identity = await requireAdmin();
  if (!identity) return { ok: false };
  if (input.current.length > 256 || !adminPassword.safeParse(input.next).success) return { ok: false };
  const meta = await clientMeta();

  const candidate = await adminSystem("changePassword", async (tx) => {
    const [row] = await tx
      .select({ passwordHash: superAdmin.passwordHash })
      .from(superAdmin)
      .where(and(eq(superAdmin.id, identity.id), isNull(superAdmin.disabledAt)))
      .limit(1);
    return row;
  });
  if (!candidate) return { ok: false };
  // Expensive password work stays outside a transaction.
  const currentOk = await verifyPassword(input.current, candidate.passwordHash);
  const nextHash = currentOk ? await hashPassword(input.next) : null;

  return adminSystem("changePassword", async (tx) => {
    const [admin] = await tx.select().from(superAdmin).where(eq(superAdmin.id, identity.id)).for("update").limit(1);
    if (!admin || admin.disabledAt || !nextHash || admin.passwordHash !== candidate.passwordHash) {
      await tx.insert(auditLog).values({
        actorType: "system",
        action: "admin.password_change_failed",
        targetType: "superadmin",
        targetId: identity.id,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      });
      return { ok: false as const };
    }
    const verified = await consumeChallengeForAdmin(tx, {
      adminId: identity.id,
      code: input.code,
      purpose: "change_password",
    });
    if (!verified) {
      await tx.insert(auditLog).values({
        actorType: "system",
        action: "admin.password_change_failed",
        targetType: "superadmin",
        targetId: identity.id,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 300),
      });
      return { ok: false as const };
    }
    await tx
      .update(superAdmin)
      .set({ passwordHash: nextHash, passwordChangedAt: sql`now()` })
      .where(eq(superAdmin.id, identity.id));
    // 지금 쓰는 세션만 남기고 나머지는 끊는다 — 훔친 쿠키가 살아 있지 않게.
    await tx
      .update(adminSession)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          eq(adminSession.adminId, identity.id),
          isNull(adminSession.revokedAt),
          sql`${adminSession.id} <> ${identity.sessionId}`,
        ),
      );
    await tx.insert(auditLog).values({
      actorType: "system",
      action: "admin.password_changed",
      targetType: "superadmin",
      targetId: identity.id,
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300),
    });
    return { ok: true as const, notice: { to: admin.email, at: new Date() } };
  });
}
