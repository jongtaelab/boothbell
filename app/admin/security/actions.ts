"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/action-error";
import { revokeAdminSessions } from "@/lib/admin/commands";
import { rotateRecoveryCodes, ROTATE_LOCK_HOURS } from "@/lib/admin/recovery";
import { changeAdminPassword, requestAdminCode } from "@/lib/admin/reauth";
import { adminCodeMail, adminPasswordChangedMail } from "@/lib/mail/admin-code";
import { sendMail } from "@/lib/mail/send";
import type { ChallengePurpose } from "@/lib/admin/email-code";

/**
 * 관리자 보안 설정.
 *
 * 복구 코드 재발급·비밀번호 변경은 비밀번호에 더해 **메일로 받은 코드**를 요구한다 (2026-09-16 · D-091).
 * 메일은 after() 로 응답 뒤에 보낸다. 보냈는지 여부는 응답으로 구분해 주지 않는다.
 */

export async function revokeSessionAction(id?: string): Promise<ActionResult> {
  try {
    await revokeAdminSessions({
      id,
      reason: id ? "보안 설정에서 관리자 세션 폐기" : "보안 설정에서 다른 관리자 세션 전체 폐기",
    });
    revalidatePath("/admin/security");
    return ok();
  } catch {
    return fail("세션을 종료하지 못했습니다. 로그인 상태를 확인하고 다시 시도해 주세요.");
  }
}

/** 재확인 코드 요청. 간격 제한에 걸려도 같은 응답이다. */
export async function requestCodeAction(purpose: ChallengePurpose): Promise<ActionResult> {
  try {
    const pending = await requestAdminCode(purpose);
    if (pending) {
      after(async () => {
        try {
          await sendMail(adminCodeMail(pending.to, pending.code, pending.purpose, null));
        } catch {
          console.error("[admin] 재확인 코드 메일 발송 실패");
        }
      });
    }
  } catch {
    /* 아래와 같은 응답으로 떨어진다 */
  }
  return ok();
}

export async function rotateCodesAction(
  _previous: ActionResult<{ codes: string[] }> | null,
  data: FormData,
): Promise<ActionResult<{ codes: string[] }>> {
  try {
    const codes = await rotateRecoveryCodes({
      password: String(data.get("password") ?? ""),
      code: String(data.get("code") ?? "").trim(),
    });
    return codes
      ? ok({ codes })
      : fail(
          `비밀번호와 메일로 받은 코드를 확인해 주세요. 비밀번호를 바꾼 뒤 ${ROTATE_LOCK_HOURS}시간 동안은 재발급할 수 없습니다.`,
        );
  } catch {
    return fail("복구 코드를 재발급하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export async function changePasswordAction(_previous: ActionResult | null, data: FormData): Promise<ActionResult> {
  let result;
  try {
    result = await changeAdminPassword({
      current: String(data.get("current") ?? ""),
      next: String(data.get("next") ?? ""),
      code: String(data.get("code") ?? "").trim(),
    });
  } catch {
    return fail("비밀번호를 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  if (!result.ok)
    return fail("현재 비밀번호와 메일로 받은 코드를 확인해 주세요. 새 비밀번호는 12자 이상이어야 합니다.");
  const notice = result.notice;
  after(async () => {
    try {
      await sendMail(adminPasswordChangedMail(notice.to, notice.at));
    } catch {
      console.error("[admin] 비밀번호 변경 알림 메일 발송 실패");
    }
  });
  revalidatePath("/admin/security");
  return ok();
}
