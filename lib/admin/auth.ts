import { verifyDummy, verifyPassword } from "@/lib/auth/password";
import { adminConfigured, hashAdminSecret, newAdminToken, normalizeRecovery } from "./token";
import { getAdminSession } from "./session";
import type { ClientMeta } from "@/lib/auth";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { adminRecoveryCode, adminSession, auditLog, superAdmin } from "@/lib/db/schema";
import { adminSystem } from "./system";
import { consumeChallenge, issueChallenge, resendChallenge } from "./challenge";
import { validChallengeToken, validEmailCode } from "./email-code";
import type { Tx } from "@/lib/db/tx";

/**
 * 관리자 로그인 — 2단계 (2026-09-16 · D-091. 그전에는 한 번에 받는 인증 앱 코드였다).
 *
 *   1단계 startAdminLogin  이메일 + 비밀번호  → 메일로 6자리 코드 · challenge 토큰(쿠키)
 *   2단계 finishAdminLogin challenge + 코드   → 8시간 관리자 세션
 *   비상구  startAdminLogin 에 복구 코드를 함께 주면 곧바로 세션 (메일 장애 대비 · 결정 E2)
 *
 * ★ 메일은 여기서 보내지 않는다. 보낼 내용만 돌려주고 Server Action 이 after() 로 보낸다 —
 *   트랜잭션이 외부 API 를 기다리게 두지 않는다.
 * ★ 비밀번호를 **재설정**하는 길은 앱에 없다 (결정 E3). 소유자 CLI 뿐이다.
 *   그래서 이메일 계정만 털려도 비밀번호를 모르면 로그인할 수 없다.
 */

const SESSION_HOURS = 8;
/** IP 단위 잠금 — 여러 계정을 훑는 시도를 막는다 (예전부터 있던 것). */
const IP_FAILURES = 5;
/** 관리자 계정 단위 잠금 — 여러 IP 로 흩어서 한 계정을 두드리는 시도를 막는다 (10 §10.7 빈틈). */
const ACCOUNT_FAILURES = 10;

export type PendingAdminCode = { to: string; code: string; purpose: "login"; ip: string | null };
export type AdminLoginNotice = { to: string; at: Date; ip: string | null; recovered: boolean };
export type AdminGrant = { kind: "session"; id: string; token: string; expiresAt: Date; notice: AdminLoginNotice };
export type AdminChallenge = { kind: "challenge"; token: string; expiresAt: Date; mail: PendingAdminCode };

const tooLong = (input: { email: string; password: string; recoveryCode?: string }) =>
  input.email.length > 254 || input.password.length > 256 || (input.recoveryCode?.length ?? 0) > 40;

async function failures(tx: Tx, where: ReturnType<typeof and>) {
  const [row] = await tx.select({ n: count() }).from(auditLog).where(where);
  return Number(row?.n ?? 0);
}

const byIp = (ip: string) =>
  and(
    eq(auditLog.action, "admin.login_failed"),
    eq(auditLog.ip, ip),
    gt(auditLog.createdAt, sql`now()-interval '15 minutes'`),
  );
const byAccount = (id: string) =>
  and(
    eq(auditLog.action, "admin.login_failed"),
    eq(auditLog.targetId, id),
    gt(auditLog.createdAt, sql`now()-interval '15 minutes'`),
  );

async function newSession(tx: Tx, adminId: string, meta: ClientMeta, recovered: boolean) {
  const token = newAdminToken();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
  // Recovery implies possible device loss: revoke every earlier session.
  if (recovered) {
    await tx
      .update(adminSession)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(adminSession.adminId, adminId), isNull(adminSession.revokedAt)));
  }
  await tx.insert(adminSession).values({
    adminId,
    tokenHash: hashAdminSecret(token, "session"),
    expiresAt,
    recovered,
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  });
  await tx
    .update(superAdmin)
    .set({ lastLoginAt: sql`now()` })
    .where(eq(superAdmin.id, adminId));
  return { token, expiresAt };
}

/**
 * 1단계. 비밀번호가 맞아야만 코드를 보낸다 — 아무나 메일을 쏘아 과금시킬 수 없다.
 * 틀린 비밀번호와 없는 이메일은 같은 시간을 쓰고 같은 실패를 돌려준다.
 */
export async function startAdminLogin(
  input: { email: string; password: string; recoveryCode?: string },
  meta: ClientMeta,
): Promise<false | AdminGrant | AdminChallenge> {
  if (!adminConfigured() || tooLong(input)) return false as const;
  const email = input.email.trim().toLowerCase();
  const ip = meta.ip ?? "unknown";

  const candidate = await adminSystem("loginCandidate", async (tx) => {
    if ((await failures(tx, byIp(ip))) >= IP_FAILURES) return { blocked: true as const };
    const [row] = await tx
      .select({ id: superAdmin.id, passwordHash: superAdmin.passwordHash })
      .from(superAdmin)
      .where(eq(superAdmin.email, email))
      .limit(1);
    return row;
  });
  if (candidate && "blocked" in candidate) return false as const;
  // Expensive password work stays outside a transaction.
  const passwordOk = candidate
    ? await verifyPassword(input.password, candidate.passwordHash)
    : await verifyDummy(input.password);

  return adminSystem("startLogin", async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('admin-login:' || ${ip}, 0))`);
    if ((await failures(tx, byIp(ip))) >= IP_FAILURES) return false as const;
    const [row] = candidate
      ? await tx.select().from(superAdmin).where(eq(superAdmin.id, candidate.id)).for("update").limit(1)
      : [];
    if (row && (await failures(tx, byAccount(row.id))) >= ACCOUNT_FAILURES) return false as const;

    let accepted = Boolean(row && !row.disabledAt && passwordOk && row.passwordHash === candidate?.passwordHash);
    let recovered = false;
    if (accepted && row && input.recoveryCode) {
      const normalized = normalizeRecovery(input.recoveryCode);
      if (!/^[A-F0-9]{20}$/.test(normalized)) accepted = false;
      else {
        const [used] = await tx
          .update(adminRecoveryCode)
          .set({ usedAt: sql`now()` })
          .where(
            and(
              eq(adminRecoveryCode.adminId, row.id),
              eq(adminRecoveryCode.codeHash, hashAdminSecret(normalized, "recovery")),
              isNull(adminRecoveryCode.usedAt),
            ),
          )
          .returning({ id: adminRecoveryCode.id });
        accepted = Boolean(used);
        recovered = accepted;
      }
    }

    if (!accepted || !row) {
      await tx.insert(auditLog).values({
        actorType: "system",
        action: "admin.login_failed",
        targetType: "superadmin",
        targetId: candidate?.id ?? null,
        ip,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      });
      return false as const;
    }

    // 복구 코드는 그 자체가 두 번째 단계다 — 메일을 기다리지 않는다 (메일 장애 때의 비상구).
    if (recovered) {
      const { token, expiresAt } = await newSession(tx, row.id, meta, true);
      await tx.insert(auditLog).values({
        actorType: "system",
        action: "admin.login_recovery",
        targetType: "superadmin",
        targetId: row.id,
        ip,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      });
      return {
        kind: "session",
        id: row.id,
        token,
        expiresAt,
        notice: { to: row.email, at: new Date(), ip: meta.ip, recovered: true },
      } satisfies AdminGrant;
    }

    const challenge = await issueChallenge(tx, { adminId: row.id, purpose: "login", ip });
    await tx.insert(auditLog).values({
      actorType: "system",
      action: "admin.login_code_sent",
      targetType: "superadmin",
      targetId: row.id,
      ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    return {
      kind: "challenge",
      token: challenge.token,
      expiresAt: challenge.expiresAt,
      mail: { to: row.email, code: challenge.code, purpose: "login", ip: meta.ip },
    } satisfies AdminChallenge;
  });
}

/** 2단계. 코드가 맞으면 세션을 준다. 틀린 횟수는 challenge 안에서 센다. */
export async function finishAdminLogin(
  input: { challengeToken: unknown; code: string },
  meta: ClientMeta,
): Promise<false | AdminGrant> {
  if (!adminConfigured() || !validChallengeToken(input.challengeToken) || !validEmailCode(input.code))
    return false as const;
  const token = input.challengeToken;
  const ip = meta.ip ?? "unknown";

  return adminSystem("finishLogin", async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('admin-login-code:' || ${token}, 0))`);
    if ((await failures(tx, byIp(ip))) >= IP_FAILURES) return false as const;
    const consumed = await consumeChallenge(tx, { token, code: input.code, purpose: "login" });
    if (!consumed) {
      // 이 실패도 IP 잠금에 들어간다 — 코드 추측이 1단계 제한을 우회하지 못한다.
      await tx.insert(auditLog).values({
        actorType: "system",
        action: "admin.login_failed",
        targetType: "superadmin",
        targetId: null,
        ip,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      });
      return false as const;
    }
    const [row] = await tx.select().from(superAdmin).where(eq(superAdmin.id, consumed.adminId)).for("update").limit(1);
    if (!row || row.disabledAt) return false as const;
    const session = await newSession(tx, row.id, meta, false);
    await tx.insert(auditLog).values({
      actorType: "system",
      action: "admin.login",
      targetType: "superadmin",
      targetId: row.id,
      ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    return {
      kind: "session",
      id: row.id,
      token: session.token,
      expiresAt: session.expiresAt,
      notice: { to: row.email, at: new Date(), ip: meta.ip, recovered: false },
    } satisfies AdminGrant;
  });
}

/** 코드 다시 보내기. 간격·횟수 제한은 challenge 안에서 건다. */
export async function resendAdminLoginCode(challengeToken: unknown): Promise<PendingAdminCode | null> {
  if (!adminConfigured() || !validChallengeToken(challengeToken)) return null;
  const token = challengeToken;
  return adminSystem("startLogin", async (tx) => {
    const fresh = await resendChallenge(tx, { token, purpose: "login" });
    if (!fresh) return null;
    const [row] = await tx
      .select({ email: superAdmin.email, disabledAt: superAdmin.disabledAt })
      .from(superAdmin)
      .where(eq(superAdmin.id, fresh.adminId))
      .limit(1);
    if (!row || row.disabledAt) return null;
    return { to: row.email, code: fresh.code, purpose: "login" as const, ip: null };
  });
}

export async function requireAdmin() {
  return getAdminSession();
}
