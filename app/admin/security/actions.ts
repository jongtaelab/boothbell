"use server";

import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/action-error";
import { revokeAdminSessions } from "@/lib/admin/commands";
import { rotateRecoveryCodes } from "@/lib/admin/recovery";

export async function revokeSessionAction(id?: string): Promise<ActionResult> {
  try {
    await revokeAdminSessions({ id, reason: id ? "보안 설정에서 관리자 세션 폐기" : "보안 설정에서 다른 관리자 세션 전체 폐기" });
    revalidatePath("/admin/security");
    return ok();
  } catch { return fail("세션을 종료하지 못했습니다. 로그인 상태를 확인하고 다시 시도해 주세요."); }
}
export async function rotateCodesAction(_previous: ActionResult<{ codes: string[] }> | null, data: FormData): Promise<ActionResult<{ codes: string[] }>> {
  try {
    const codes = await rotateRecoveryCodes({ password: String(data.get("password") ?? ""), totp: String(data.get("totp") ?? "").trim() });
    return codes ? ok({ codes }) : fail("비밀번호와 새로운 인증 앱 코드를 확인해 주세요. 반복 실패 시 15분 후 다시 시도하세요.");
  } catch { return fail("복구 코드를 재발급하지 못했습니다. 잠시 후 다시 시도해 주세요."); }
}
