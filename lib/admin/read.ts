import { sql } from "drizzle-orm";
import { auditLog } from "@/lib/db/schema";
import { withSuperadmin, type Tx } from "@/lib/db/tx";
import { clientMeta } from "@/lib/auth";
import { safeAuditReason } from "@/lib/audit";
import { requireAdmin } from "./auth";
import { adminReason } from "./validate";

async function liveAdmin<T>(reason: string, fn: (tx: Tx) => Promise<T>): Promise<T | null> {
  const session = await requireAdmin();
  if (!session) return null;
  return withSuperadmin(
    { type: "superadmin", superadminId: session.id, sessionTokenHash: session.tokenHash, reason },
    async (tx) => {
      await tx.execute(sql`SELECT require_live_admin(${session.sessionId}::uuid)`);
      return fn(tx);
    },
  );
}

/** 저민감 운영 요약용 조회. 로그인·세션 감사는 남지만 자동 갱신마다 read 행을 만들지 않는다. */
export async function adminObserve<T>(fn: (tx: Tx) => Promise<T>): Promise<T | null> {
  return liveAdmin("운영 현황 자동 갱신", fn);
}

export async function adminRead<T>(
  reasonInput: string,
  fn: (tx: Tx) => Promise<T>,
  target: { type: string; id?: string; boothId?: string } = { type: "admin_page" },
): Promise<T | null> {
  const session = await requireAdmin();
  if (!session) return null;
  const reason = adminReason.parse(reasonInput);
  const safeReason = safeAuditReason(reason);
  const meta = await clientMeta();
  return withSuperadmin(
    { type: "superadmin", superadminId: session.id, sessionTokenHash: session.tokenHash, reason },
    async (tx) => {
      await tx.execute(sql`SELECT require_live_admin(${session.sessionId}::uuid)`);
      const value = await fn(tx);
      // 같은 관리자가 같은 대상·사유를 자동 갱신해도 10분에 한 행만 남긴다.
      // 민감정보 원문 열람은 commands.ts 의 별도 건별 감사 경로를 사용하므로 이 집계 대상이 아니다.
      const recent = await tx
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(
          sql`
        actor_type = 'superadmin' AND actor_id = ${session.id}
        AND action = 'superadmin.read' AND target_type = ${target.type}
        AND target_id IS NOT DISTINCT FROM ${target.id ?? null}::uuid
        AND booth_id IS NOT DISTINCT FROM ${target.boothId ?? null}::uuid
        AND reason IS NOT DISTINCT FROM ${safeReason}
        AND created_at > now() - interval '10 minutes'
      `,
        )
        .limit(1);
      if (!recent.length) {
        await tx.insert(auditLog).values({
          actorType: "superadmin",
          actorId: session.id,
          action: "superadmin.read",
          targetType: target.type,
          targetId: target.id,
          boothId: target.boothId,
          reason: safeReason,
          ip: meta.ip,
          userAgent: meta.userAgent?.slice(0, 300),
        });
      }
      return value;
    },
  );
}
