import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { and, count, eq, gt, isNull, or, sql } from "drizzle-orm";
import { auditLog, booth, kiosk } from "@/lib/db/schema";
import type { BoothContext } from "@/lib/db/context";
import { hashToken, isTokenShape, newToken } from "@/lib/auth/token";
import type { ClientMeta } from "@/lib/auth/audit";
import { readKioskToken } from "./cookie";
import { kioskSystem } from "./system";
import { deviceLimitMessage, deviceLimitsFor, entitlementForBooth, subscriptionContextForBooth } from "@/lib/subscription";
import type { EntitlementStatus } from "@/lib/policy";

export type KioskSession = {
  kioskId: string;
  boothId: string;
  boothName: string;
  boothStatus: "setup" | "active" | "closed" | "suspended" | "deleting";
  mode: "order" | "display";
  entitlement: EntitlementStatus;
};

type PairResult =
  | { ok: true; token: string; kiosk: KioskSession }
  | { ok: false; error: string };

const ipKey = (meta: ClientMeta) => meta.ip ?? "unknown";

export async function pairKiosk(
  code: string,
  meta: ClientMeta,
): Promise<PairResult> {
  if (!/^\d{6}$/.test(code))
    return { ok: false, error: "6자리 코드를 확인해 주세요" };
  return kioskSystem("pair", async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:pair-ip:' || ${ipKey(meta)}, 0))`,
    );
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:pair-code:' || ${code}, 0))`,
    );
    const [rate] = await tx
      .select({ n: count() })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "kiosk.pair_failed"),
          eq(auditLog.ip, ipKey(meta)),
          gt(auditLog.createdAt, sql`now() - interval '1 minute'`),
        ),
      );
    if (Number(rate?.n ?? 0) >= 10)
      return { ok: false, error: "잠시 뒤 다시 시도해 주세요" };

    const [row] = await tx
      .select({
        kioskId: kiosk.id,
        boothId: kiosk.boothId,
        boothName: booth.name,
        boothStatus: booth.status,
        mode: kiosk.mode,
        expires: kiosk.pairingExpires,
        attempts: kiosk.pairingAttempts,
      })
      .from(kiosk)
      .innerJoin(booth, eq(booth.id, kiosk.boothId))
      .where(and(eq(kiosk.pairingCode, code), isNull(kiosk.revokedAt)))
      .limit(1);

    const invalid =
      !row ||
      !row.expires ||
      row.expires.getTime() <= Date.now() ||
      row.attempts >= 5;
    if (invalid) {
      if (row) {
        const attempts = row.attempts + 1;
        await tx
          .update(kiosk)
          .set({
            pairingAttempts: attempts,
            pairingCode: attempts >= 5 ? null : code,
            pairingExpires: attempts >= 5 ? null : row.expires,
          })
          .where(eq(kiosk.id, row.kioskId));
      }
      await tx.insert(auditLog).values({
        boothId: row?.boothId ?? null,
        actorType: "system",
        action: "kiosk.pair_failed",
        targetType: row ? "kiosk" : null,
        targetId: row?.kioskId ?? null,
        ip: ipKey(meta),
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      });
      return { ok: false, error: "코드가 맞지 않거나 시간이 지났어요" };
    }

    // 서로 다른 코드가 동시에 입력돼도 같은 부스의 마지막 한 자리를 둘 다 차지할 수 없다.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended('boothbell:pair:' || ${row.boothId}::text, 0))`,
    );
    const limitContext = await subscriptionContextForBooth(tx, row.boothId);
    const policy = deviceLimitsFor(limitContext);
    const [usage] = await tx.select({ n: count() }).from(kiosk).where(and(
      eq(kiosk.boothId, row.boothId),
      eq(kiosk.mode, row.mode),
      sql`${kiosk.pairedAt} is not null`,
      isNull(kiosk.revokedAt),
    ));
    const used = Number(usage?.n ?? 0);
    if (used >= policy.limits[row.mode]) {
      await tx.insert(auditLog).values({
        boothId: row.boothId,
        actorType: "system",
        action: "kiosk.pair_limit",
        targetType: "kiosk",
        targetId: row.kioskId,
        after: { mode: row.mode, used, limit: policy.limits[row.mode] },
        ip: ipKey(meta),
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
      });
      return { ok: false, error: deviceLimitMessage(row.mode, policy.limits[row.mode]) };
    }

    const token = newToken();
    const [paired] = await tx
      .update(kiosk)
      .set({
        tokenHash: hashToken(token),
        pairingCode: null,
        pairingExpires: null,
        pairingAttempts: 0,
        pairedAt: sql`now()`,
        lastSeen: sql`now()`,
      })
      .where(
        and(
          eq(kiosk.id, row.kioskId),
          eq(kiosk.pairingCode, code),
          isNull(kiosk.revokedAt),
          isNull(kiosk.tokenHash),
          gt(kiosk.pairingExpires, sql`now()`),
        ),
      )
      .returning({ id: kiosk.id });
    if (!paired)
      return { ok: false, error: "이미 사용했거나 해제된 연결 코드예요" };
    await tx.insert(auditLog).values({
      boothId: row.boothId,
      actorType: "system",
      actorId: null,
      action: "kiosk.paired",
      targetType: "kiosk",
      targetId: row.kioskId,
      ip: ipKey(meta),
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    const entitlement = await entitlementForBooth(tx, row.boothId);
    return {
      ok: true,
      token,
      kiosk: { ...row, kioskId: row.kioskId, entitlement },
    };
  });
}

export async function resolveKioskToken(
  token: unknown,
): Promise<KioskSession | null> {
  if (!isTokenShape(token)) return null;
  return kioskSystem("resolve", async (tx) => {
    const [row] = await tx
      .select({
        kioskId: kiosk.id,
        boothId: kiosk.boothId,
        boothName: booth.name,
        boothStatus: booth.status,
        mode: kiosk.mode,
      })
      .from(kiosk)
      .innerJoin(booth, eq(booth.id, kiosk.boothId))
      .where(
        and(eq(kiosk.tokenHash, hashToken(token)), isNull(kiosk.revokedAt)),
      )
      .limit(1);
    if (!row) return null;
    await tx
      .update(kiosk)
      .set({ lastSeen: sql`now()` })
      .where(
        and(
          eq(kiosk.id, row.kioskId),
          or(
            isNull(kiosk.lastSeen),
            sql`${kiosk.lastSeen} < now() - interval '1 minute'`,
          ),
        ),
      );
    return { ...row, entitlement: await entitlementForBooth(tx, row.boothId) };
  });
}

export const getKioskSession = cache(async () => resolveKioskToken(await readKioskToken()));

/**
 * Server Action · 라우트용 — 세션이 없거나 모드가 다르면 null.
 * 결과 객체로 오류를 돌려줘야 하는 곳에서 쓴다 (리다이렉트하지 않는다).
 */
export async function requireKiosk(mode?: "order" | "display"): Promise<KioskSession | null> {
  const session = await getKioskSession();
  if (!session || (mode && session.mode !== mode)) return null;
  return session;
}

/**
 * 기기 화면(page)용 — 세션이 없으면 페어링, 모드가 다르면 그 모드의 화면으로 보낸다.
 * ★ redirect 는 예외로 동작한다. try/catch 안에서 부르지 않는다.
 */
export async function requireKioskPage(mode: "order" | "display"): Promise<KioskSession> {
  const session = await getKioskSession();
  if (!session) redirect("/k/pair");
  if (session.mode !== mode) redirect(mode === "order" ? "/k/display" : "/k/menu");
  return session;
}

export function kioskContext(session: KioskSession): Extract<BoothContext, { type: "kiosk" }> {
  return { type: "kiosk", boothId: session.boothId, kioskId: session.kioskId, mode: session.mode };
}

export function kioskAccess(session: KioskSession): import("@/lib/policy").AccessContext {
  return { actor: kioskContext(session), boothStatus: session.boothStatus, entitlement: session.entitlement };
}
