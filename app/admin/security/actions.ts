"use server";

import { revalidatePath } from "next/cache";
import { revokeAdminSessions } from "@/lib/admin/commands";
import { rotateRecoveryCodes } from "@/lib/admin/recovery";

export async function revokeSessionAction(id?: string): Promise<{ error?: string }> {
  try {
    await revokeAdminSessions({ id, reason: id ? "보안 설정에서 관리자 세션 폐기" : "보안 설정에서 다른 관리자 세션 전체 폐기" });
    revalidatePath("/admin/security");
    return {};
  } catch { return { error: "세션을 종료하지 못했습니다. 로그인 상태를 확인하고 다시 시도해 주세요." }; }
}
export async function rotateCodesAction(_previous: { error?: string; codes?: string[] }, data: FormData): Promise<{ error?: string; codes?: string[] }> {
  try {
    const codes = await rotateRecoveryCodes({ password: String(data.get("password") ?? ""), totp: String(data.get("totp") ?? "").trim() });
    return codes ? { codes } : { error: "비밀번호와 새로운 인증 앱 코드를 확인해 주세요. 반복 실패 시 15분 후 다시 시도하세요." };
  } catch { return { error: "복구 코드를 재발급하지 못했습니다. 잠시 후 다시 시도해 주세요." }; }
}
