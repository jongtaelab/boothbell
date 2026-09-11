"use server";

import { redirect } from "next/navigation";
import { authenticateAdmin, clearAdminCookie, setAdminCookie } from "@/lib/admin";

export type AdminLoginState = { error?: string };
export async function adminLoginAction(_previous: AdminLoginState, data: FormData): Promise<AdminLoginState> {
  const result = await authenticateAdmin({ email: String(data.get("email") ?? ""), password: String(data.get("password") ?? ""), totp: String(data.get("totp") ?? "").replace(/\D/g, "") });
  if (!result) return { error: "이메일, 비밀번호 또는 인증 코드를 확인해 주세요" };
  await setAdminCookie(); redirect("/admin");
}
export async function adminLogoutAction() { await clearAdminCookie(); redirect("/admin/login"); }
