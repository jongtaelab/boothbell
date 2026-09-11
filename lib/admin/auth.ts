import { verifyPassword } from "@/lib/auth/password";
import { verifyTotp } from "./totp";
import { adminConfigured, adminId, getAdminSession } from "./session";

export async function authenticateAdmin(input: { email: string; password: string; totp: string }) {
  if (!adminConfigured()) return false;
  const emailOk = input.email.trim().toLowerCase() === process.env.ADMIN_EMAIL!.trim().toLowerCase();
  const passwordOk = await verifyPassword(input.password, process.env.ADMIN_PASSWORD_HASH!);
  const totpOk = verifyTotp(input.totp, process.env.ADMIN_TOTP_SECRET!);
  return emailOk && passwordOk && totpOk ? { id: adminId() } : false;
}

export async function requireAdmin() { return getAdminSession(); }
