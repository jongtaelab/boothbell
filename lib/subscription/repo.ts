import { desc, eq } from "drizzle-orm";
import { booth, subscription } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tx";
import { resolveEntitlement, type EntitlementSource } from "./entitlement";

export async function entitlementForBooth(tx: Tx, boothId: string, now = new Date()) {
  const [info] = await tx.select({ isDemo: booth.isDemo, demoExpiresAt: booth.demoExpiresAt })
    .from(booth).where(eq(booth.id, boothId)).limit(1);
  if (!info) return "none" as const;
  const [sub] = await tx.select({
    status: subscription.status,
    periodEnd: subscription.periodEnd,
    graceUntil: subscription.graceUntil,
  }).from(subscription).where(eq(subscription.boothId, boothId))
    .orderBy(desc(subscription.createdAt)).limit(1);
  return resolveEntitlement({
    ...info,
    subscription: (sub ?? null) as EntitlementSource["subscription"],
  }, now);
}
