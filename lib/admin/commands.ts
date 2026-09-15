import "server-only";
import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { clientMeta } from "@/lib/auth";
import { DomainError } from "@/lib/db/context";
import { adminSession, auditLog } from "@/lib/db/schema";
import { withSuperadmin } from "@/lib/db/tx";
import { decrypt } from "@/lib/crypto";
import { safeAuditReason } from "@/lib/audit";
import { requireAdmin } from "./auth";
import { adminReason, boothStateInput, contactInput, subscriptionInput } from "./validate";

async function identity() {
  const session = await requireAdmin();
  if (!session) throw new DomainError("관리자 로그인이 필요합니다.", { code: "ADMIN_UNAUTHENTICATED", status: 401 });
  return session;
}
export async function setBoothState(raw: unknown) {
  const input = boothStateInput.parse(raw); const session = await identity(); const meta = await clientMeta();
  return withSuperadmin({type:"superadmin",superadminId:session.id,sessionTokenHash:session.tokenHash,reason:input.reason}, async (tx) => {
    await tx.execute(sql`SELECT admin_set_booth_state(${session.sessionId}::uuid,${input.boothId}::uuid,${input.suspend},${input.reason},${meta.ip})`);
  });
}
export async function adjustSubscription(raw: unknown) {
  const input = subscriptionInput.parse(raw); const session = await identity(); const meta = await clientMeta();
  return withSuperadmin({type:"superadmin",superadminId:session.id,sessionTokenHash:session.tokenHash,reason:input.reason}, async (tx) => {
    await tx.execute(sql`SELECT admin_adjust_subscription(${session.sessionId}::uuid,${input.boothId}::uuid,${input.subscriptionId}::uuid,${input.periodEnd}::timestamptz,${input.status},${input.reason},${meta.ip})`);
  });
}
export async function revealContact(raw: unknown): Promise<string> {
  const input = contactInput.parse(raw); const session = await identity(); const meta = await clientMeta();
  const encrypted = await withSuperadmin({type:"superadmin",superadminId:session.id,sessionTokenHash:session.tokenHash,reason:input.reason}, async (tx) => {
    const [row] = await tx.execute(sql`SELECT admin_reveal_contact(${session.sessionId}::uuid,${input.boothId}::uuid,${input.orderId}::uuid,${input.reason},${meta.ip}) AS value`) as unknown as {value:string}[];
    if (!row?.value) throw new DomainError("연락처를 확인할 수 없습니다.", { code: "CONTACT_UNAVAILABLE", status: 404 });
    return row.value;
  });
  // Only release plaintext after the transaction (including audit) committed.
  return decrypt(encrypted);
}
export async function listAdminSessions() {
  const session = await identity();
  return withSuperadmin({type:"superadmin",superadminId:session.id,sessionTokenHash:session.tokenHash,reason:"관리자 세션 조회"}, async (tx) => {
    await tx.execute(sql`SELECT require_live_admin(${session.sessionId}::uuid)`);
    await tx.insert(auditLog).values({actorType:"superadmin",actorId:session.id,action:"superadmin.read",targetType:"admin_session",targetId:session.id,reason:"관리자 세션 조회"});
    return tx.select({id:adminSession.id,createdAt:adminSession.createdAt,expiresAt:adminSession.expiresAt,ip:adminSession.ip,userAgent:adminSession.userAgent}).from(adminSession).where(and(eq(adminSession.adminId,session.id),isNull(adminSession.revokedAt),gt(adminSession.expiresAt,sql`now()`))).orderBy(desc(adminSession.createdAt));
  });
}
export async function revokeAdminSessions(raw: unknown) {
  const input = z.object({id:z.string().uuid().optional(),reason:adminReason}).parse(raw);
  const session = await identity(); const meta = await clientMeta();
  return withSuperadmin({type:"superadmin",superadminId:session.id,sessionTokenHash:session.tokenHash,reason:input.reason}, async (tx) => {
    await tx.execute(sql`SELECT require_live_admin(${session.sessionId}::uuid)`);
    const rows = await tx.update(adminSession).set({revokedAt:sql`now()`}).where(and(eq(adminSession.adminId,session.id),isNull(adminSession.revokedAt),input.id ? eq(adminSession.id,input.id) : ne(adminSession.id,session.sessionId))).returning({id:adminSession.id});
    await tx.insert(auditLog).values({actorType:"superadmin",actorId:session.id,action:"admin.sessions_revoked",targetType:"superadmin",targetId:session.id,after:{count:rows.length},reason:safeAuditReason(input.reason),ip:meta.ip,userAgent:meta.userAgent?.slice(0,300)});
    return rows.length;
  });
}
