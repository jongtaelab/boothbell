import "server-only";
import { decrypt, maskAccount } from "@/lib/crypto";
import { and, count, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { account, auditLog, booth, businessDay, kiosk, order, orderItem, subscription } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/tx";
import { AUDIT_PAGE_SIZE, auditDateRange, auditQuery, type AuditQuery } from "@/lib/audit/query";

export async function dashboard(tx: Tx) {
  const booths = await tx.select({ id: booth.id, name: booth.name, status: booth.status, createdAt: booth.createdAt }).from(booth).orderBy(desc(booth.createdAt));
  const todayOrders = await tx.select({ boothId: order.boothId, n: count() }).from(order).where(gte(order.createdAt, sql`date_trunc('day', now())`)).groupBy(order.boothId);
  const devices = await tx.select({ boothId: kiosk.boothId, n: count() }).from(kiosk).where(sql`${kiosk.revokedAt} is null`).groupBy(kiosk.boothId);
  const subscriptions = await tx.select({ boothId: subscription.boothId, status: subscription.status, periodEnd: subscription.periodEnd }).from(subscription).orderBy(desc(subscription.createdAt));
  return booths.map((row) => ({ ...row, todayOrders: Number(todayOrders.find((item) => item.boothId === row.id)?.n ?? 0), devices: Number(devices.find((item) => item.boothId === row.id)?.n ?? 0), subscription: subscriptions.find((item) => item.boothId === row.id) ?? null }));
}

export async function boothDetail(tx: Tx, id: string) {
  const [info] = await tx.select({id:booth.id,name:booth.name,status:booth.status,createdAt:booth.createdAt,bankName:booth.bankName,accountNumberEnc:booth.accountNumberEnc}).from(booth).where(eq(booth.id, id)).limit(1);
  if (!info) return null;
  const accounts = await tx.select({ id: account.id, email: account.email, name: account.name, role: account.role, lastLoginAt: account.lastLoginAt }).from(account).where(eq(account.boothId, id));
  const kiosks = await tx.select({ id: kiosk.id, name: kiosk.name, mode: kiosk.mode, lastSeen: kiosk.lastSeen, revokedAt: kiosk.revokedAt }).from(kiosk).where(eq(kiosk.boothId, id));
  const subscriptions = await tx.select({id:subscription.id,plan:subscription.plan,status:subscription.status,periodStart:subscription.periodStart,periodEnd:subscription.periodEnd,provider:subscription.provider}).from(subscription).where(eq(subscription.boothId, id)).orderBy(desc(subscription.createdAt),desc(subscription.id));
  const orders = await tx.select({
    id: order.id, queueNumber: order.queueNumber, status: order.status,
    paymentMethod: order.paymentMethod, totalAmount: order.totalAmount, createdAt: order.createdAt,
    phoneEnc: sql<string | null>`case when ${businessDay.closedAt} is null or ${businessDay.phonePurgeAt} > now() then ${order.phoneEnc} else null end`,
  }).from(order).innerJoin(businessDay, and(
    eq(businessDay.boothId, order.boothId), eq(businessDay.serviceDate, order.serviceDate),
  )).where(eq(order.boothId, id)).orderBy(desc(order.createdAt)).limit(100);
  const items = orders.length ? await tx.select({ orderId: orderItem.orderId, name: orderItem.nameSnapshot, quantity: orderItem.quantity }).from(orderItem).where(and(eq(orderItem.boothId, id),inArray(orderItem.orderId,orders.map(row=>row.id)))) : [];
  const {accountNumberEnc,...safeInfo} = info;
  return {
    info:{...safeInfo,maskedAccount:accountNumberEnc ? maskAccount(decrypt(accountNumberEnc)) : "미등록"},
    accounts:accounts.map(({email,...row})=>({...row,maskedEmail:email.replace(/^(.).*(@.*)$/, "$1***$2")})),
    kiosks, subscriptions,
    orders:orders.map(({phoneEnc,...row})=>{
      const digits=phoneEnc ? decrypt(phoneEnc).replace(/\D/g,"") : "";
      return {...row,maskedPhone:digits.length>=7 ? `${digits.slice(0,3)}-****-${digits.slice(-4)}` : "—",hasContact:Boolean(phoneEnc)};
    }), items,
  };
}

export async function audit(tx: Tx, raw: AuditQuery) {
  const query = auditQuery.parse(raw);
  const range = auditDateRange(query);
  const rows = await tx.select({ id: auditLog.id, createdAt: auditLog.createdAt, actorType: auditLog.actorType, actorId: auditLog.actorId, boothId: auditLog.boothId, action: auditLog.action, targetType: auditLog.targetType, targetId: auditLog.targetId, reason: auditLog.reason, ip: auditLog.ip, before: auditLog.before, after: auditLog.after }).from(auditLog)
    .where(and(query.action ? eq(auditLog.action, query.action) : undefined,
      query.boothId ? eq(auditLog.boothId, query.boothId) : undefined,
      query.at ? lte(auditLog.createdAt, new Date(query.at)) : undefined,
      range.from ? gte(auditLog.createdAt, range.from) : undefined,
      range.until ? lt(auditLog.createdAt, range.until) : undefined))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id)).limit(AUDIT_PAGE_SIZE + 1).offset((query.page - 1) * AUDIT_PAGE_SIZE);
  return { rows: rows.slice(0, AUDIT_PAGE_SIZE), hasNext: rows.length > AUDIT_PAGE_SIZE };
}
