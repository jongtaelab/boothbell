import { desc, eq } from "drizzle-orm";
import { booth, subscription } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tx";
import { resolveEntitlement, type EntitlementSource } from "./entitlement";

export async function entitlementForBooth(tx: Tx, boothId: string, now = new Date()) {
  return (await subscriptionContextForBooth(tx, boothId, now)).entitlement;
}

/** 연결 전 system 경로도 같은 최근 이용권과 plan을 읽도록 한 조회 경계로 묶는다. */
export async function subscriptionContextForBooth(tx: Tx, boothId: string, now = new Date()) {
  const [info] = await tx.select({ isDemo: booth.isDemo, demoExpiresAt: booth.demoExpiresAt })
    .from(booth).where(eq(booth.id, boothId)).limit(1);
  if (!info) return { entitlement: "none" as const, plan: null };
  const [sub] = await tx.select({
    plan: subscription.plan,
    status: subscription.status,
    periodStart: subscription.periodStart,
    periodEnd: subscription.periodEnd,
    graceUntil: subscription.graceUntil,
  }).from(subscription).where(eq(subscription.boothId, boothId))
    .orderBy(desc(subscription.createdAt)).limit(1);
  const entitlement = resolveEntitlement({
    ...info,
    subscription: (sub ?? null) as EntitlementSource["subscription"],
  }, now);
  return { entitlement, plan: sub?.plan ?? null };
}

/** owner의 내 이용권 화면. withBooth 안에서만 호출하므로 RLS가 현재 부스만 반환한다. */
export async function latestSubscription(tx: Tx) {
  const [row] = await tx.select({
    plan: subscription.plan,
    status: subscription.status,
    periodStart: subscription.periodStart,
    periodEnd: subscription.periodEnd,
    provider: subscription.provider,
    createdAt: subscription.createdAt,
  }).from(subscription).orderBy(desc(subscription.createdAt)).limit(1);
  return row ?? null;
}
