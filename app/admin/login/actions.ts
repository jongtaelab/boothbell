"use server";

import { redirect } from "next/navigation";
import { fail, type ActionResult } from "@/lib/action-error";
import { authenticateAdmin, clearAdminCookie, setAdminCookie } from "@/lib/admin";
import { clientMeta } from "@/lib/auth";

export async function adminLoginAction(_previous: ActionResult | null, data: FormData): Promise<ActionResult> {
  let result;
  try {
    result = await authenticateAdmin({ email: String(data.get("email") ?? ""), password: String(data.get("password") ?? ""), totp: String(data.get("totp") ?? "").trim(), recoveryCode: String(data.get("recoveryCode") ?? "").trim() }, await clientMeta());
  } catch {
    return fail("지금은 관리자 로그인을 확인할 수 없습니다");
  }
  if (!result) return fail("이메일, 비밀번호 또는 인증 코드를 확인해 주세요");
  await setAdminCookie(result.token, result.expiresAt); redirect("/admin");
}
export async function adminLogoutAction() { await clearAdminCookie(); redirect("/admin/login"); }
