import { auditLog } from "@/lib/db/schema";
import type { ActorContext } from "@/lib/db/context";
import type { Tx } from "@/lib/db/tx";
import { safeAuditPayload, safeAuditReason, type AuditAction, type AuditPayload } from "./events";

export type AuditMeta = { ip?: string | null; userAgent?: string | null };

export async function writeAudit(
  tx: Tx,
  entry: {
    actor: ActorContext;
    action: AuditAction;
    targetType: string;
    targetId?: string | null;
    before?: AuditPayload;
    after?: AuditPayload;
    reason?: string | null;
    meta?: AuditMeta;
  },
): Promise<void> {
  const before = safeAuditPayload(entry.before);
  const after = safeAuditPayload(entry.after);
  const boothId = "boothId" in entry.actor ? entry.actor.boothId : null;
  const actorId = entry.actor.type === "account"
    ? entry.actor.accountId
    : entry.actor.type === "kiosk"
      ? entry.actor.kioskId
      : entry.actor.type === "superadmin"
        ? entry.actor.superadminId
        : null;

  await tx.insert(auditLog).values({
    boothId,
    actorType: entry.actor.type,
    actorId,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    before,
    after,
    reason: safeAuditReason(entry.reason),
    ip: entry.meta?.ip ?? null,
    userAgent: entry.meta?.userAgent?.slice(0, 300) ?? null,
  });
}
