import { auditLog } from "@/lib/db/schema";
import { withSuperadmin, type Tx } from "@/lib/db/tx";
import { requireAdmin } from "./auth";

export async function adminRead<T>(reason: string, fn: (tx: Tx) => Promise<T>): Promise<T | null> {
  const session = await requireAdmin();
  if (!session) return null;
  return withSuperadmin({ type: "superadmin", superadminId: session.id, reason }, async (tx) => {
    const value = await fn(tx);
    await tx.insert(auditLog).values({ actorType: "superadmin", actorId: session.id, action: "superadmin.read", reason: reason.slice(0, 300) });
    return value;
  });
}
