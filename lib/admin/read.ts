import { sql } from "drizzle-orm";
import { auditLog } from "@/lib/db/schema";
import { withSuperadmin, type Tx } from "@/lib/db/tx";
import { clientMeta } from "@/lib/auth";
import { safeAuditReason } from "@/lib/audit";
import { requireAdmin } from "./auth";
import { adminReason } from "./validate";

export async function adminRead<T>(reasonInput: string, fn: (tx: Tx) => Promise<T>, target: { type: string; id?: string; boothId?: string } = { type: "admin_page" }): Promise<T | null> {
  const session = await requireAdmin();
  if (!session) return null;
  const reason = adminReason.parse(reasonInput);
  const meta = await clientMeta();
  return withSuperadmin({ type: "superadmin", superadminId: session.id, sessionTokenHash: session.tokenHash, reason }, async (tx) => {
    await tx.execute(sql`SELECT require_live_admin(${session.sessionId}::uuid)`);
    const value = await fn(tx);
    await tx.insert(auditLog).values({ actorType: "superadmin", actorId: session.id, action: "superadmin.read", targetType: target.type, targetId: target.id, boothId: target.boothId, reason: safeAuditReason(reason), ip: meta.ip, userAgent: meta.userAgent?.slice(0,300) });
    return value;
  });
}
