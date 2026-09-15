import { cache } from "react";
import { cookies } from "next/headers";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { adminSession, auditLog, superAdmin } from "@/lib/db/schema";
import { adminSystem } from "./system";
import { adminConfigured, hashAdminSecret, validAdminToken } from "./token";
export { adminConfigured } from "./token";

const COOKIE = "bb_admin";
// tokenHash: 원문 토큰이 아니라 DB 에 저장된 것과 같은 HMAC 해시. withSuperadmin 이 RLS 에 넘긴다 (W9-1)
export type AdminIdentity = { id: string; sessionId: string; tokenHash: string; recovered: boolean };

export async function resolveAdminSession(token: unknown): Promise<AdminIdentity | null> {
  if (!adminConfigured() || !validAdminToken(token)) return null;
  const tokenHash = hashAdminSecret(token, "session");
  return adminSystem("resolveSession", async (tx) => {
    const [row] = await tx.select({ id: superAdmin.id, sessionId: adminSession.id, recovered: adminSession.recovered }).from(adminSession)
      .innerJoin(superAdmin, eq(adminSession.adminId, superAdmin.id)).where(and(eq(adminSession.tokenHash,tokenHash),isNull(adminSession.revokedAt),gt(adminSession.expiresAt,sql`clock_timestamp()`),isNull(superAdmin.disabledAt))).limit(1);
    return row ? { ...row, tokenHash } : null;
  });
}
export const getAdminSession = cache(async () => resolveAdminSession((await cookies()).get(COOKIE)?.value));
export async function setAdminCookie(token: string, expiresAt: Date) {
  (await cookies()).set(COOKIE,token,{ httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/admin",expires:expiresAt });
}
export async function clearAdminCookie() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (validAdminToken(token)) await adminSystem("logout", async (tx) => {
    const [row] = await tx.update(adminSession).set({revokedAt:sql`now()`}).where(and(eq(adminSession.tokenHash,hashAdminSecret(token,"session")),isNull(adminSession.revokedAt))).returning({id:adminSession.id,adminId:adminSession.adminId});
    if (row) await tx.insert(auditLog).values({actorType:"system",action:"admin.logout",targetType:"admin_session",targetId:row.id});
  });
  jar.set(COOKIE,"",{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/admin",maxAge:0});
}
