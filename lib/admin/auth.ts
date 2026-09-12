import { verifyPassword } from "@/lib/auth/password";
import { verifyTotp } from "./totp";
import { adminConfigured, adminId, getAdminSession } from "./session";
import type { ClientMeta } from "@/lib/auth";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { auditLog } from "@/lib/db/schema";
import { adminSystem } from "./system";

export async function authenticateAdmin(input: { email: string; password: string; totp: string }, meta: ClientMeta) {
  if (!adminConfigured()) return false;
  const ip = meta.ip ?? "unknown";
  const blocked = await adminSystem("loginRate", async (tx) => {
    const [row] = await tx.select({ n: count() }).from(auditLog).where(and(
      eq(auditLog.action, "admin.login_failed"), eq(auditLog.ip, ip),
      gt(auditLog.createdAt, sql`now() - interval '15 minutes'`),
    ));
    return Number(row?.n ?? 0) >= 5;
  });
  if (blocked) return false;
  const emailOk = input.email.trim().toLowerCase() === process.env.ADMIN_EMAIL!.trim().toLowerCase();
  const passwordOk = await verifyPassword(input.password, process.env.ADMIN_PASSWORD_HASH!);
  const totpOk = verifyTotp(input.totp, process.env.ADMIN_TOTP_SECRET!);
  const accepted = emailOk && passwordOk && totpOk;
  await adminSystem("loginAudit", (tx) => tx.insert(auditLog).values({
    actorType: "system",
    action: accepted ? "admin.login" : "admin.login_failed",
    targetType: "superadmin",
    targetId: accepted ? adminId() : null,
    ip,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  }).then(() => undefined));
  return accepted ? { id: adminId() } : false;
}

export async function requireAdmin() { return getAdminSession(); }
