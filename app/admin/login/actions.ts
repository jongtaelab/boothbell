"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { fail, ok, type ActionResult } from "@/lib/action-error";
import {
  clearAdminChallengeCookie,
  clearAdminCookie,
  finishAdminLogin,
  readAdminChallengeCookie,
  resendAdminLoginCode,
  setAdminChallengeCookie,
  setAdminCookie,
  startAdminLogin,
  type AdminGrant,
  type PendingAdminCode,
} from "@/lib/admin";
import { clientMeta } from "@/lib/auth";
import { adminCodeMail, adminLoginNoticeMail } from "@/lib/mail/admin-code";
import { sendMail } from "@/lib/mail/send";

/**
 * 관리자 로그인 폼 ↔ 쿠키 ↔ 이동. 판단은 전부 lib/admin 이 한다.
 *
 * ★ 메일은 after() 로 **응답을 보낸 뒤** 보낸다. 트랜잭션도 사용자도 메일 API 를 기다리지 않는다.
 * ★ 메일 발송 실패는 화면에 알리지 않는다 — 코드가 안 오면 "다시 보내기" 나 복구 코드로 간다.
 *   실패를 그대로 보여주면 "비밀번호는 맞았다" 는 사실을 알려주는 꼴이 된다.
 * ★ 실패 문구는 한 가지뿐이다. 이메일이 있는지, 비밀번호가 틀렸는지 구분해 주지 않는다.
 */

const FAILED = "이메일, 비밀번호 또는 인증 코드를 확인해 주세요";

/** 2단계 화면이 필요한지 알려주는 성공 응답. */
export type AdminLoginState = ActionResult<{ stage: "code"; expiresAt: string }>;

function mailCode(pending: PendingAdminCode) {
  after(async () => {
    try {
      await sendMail(adminCodeMail(pending.to, pending.code, pending.purpose, pending.ip));
    } catch {
      // 받는 사람 주소·코드는 로그에 남기지 않는다.
      console.error("[admin] 인증 코드 메일 발송 실패");
    }
  });
}

function mailNotice(grant: AdminGrant) {
  after(async () => {
    try {
      await sendMail(adminLoginNoticeMail(grant.notice.to, grant.notice.at, grant.notice.ip, grant.notice.recovered));
    } catch {
      console.error("[admin] 로그인 알림 메일 발송 실패");
    }
  });
}

export async function adminLoginAction(_previous: AdminLoginState | null, data: FormData): Promise<AdminLoginState> {
  let result;
  try {
    result = await startAdminLogin(
      {
        email: String(data.get("email") ?? ""),
        password: String(data.get("password") ?? ""),
        recoveryCode: String(data.get("recoveryCode") ?? "").trim(),
      },
      await clientMeta(),
    );
  } catch {
    return fail("지금은 관리자 로그인을 확인할 수 없습니다");
  }
  if (!result) return fail(FAILED);
  if (result.kind === "challenge") {
    await setAdminChallengeCookie(result.token, result.expiresAt);
    mailCode(result.mail);
    return ok({ stage: "code" as const, expiresAt: result.expiresAt.toISOString() });
  }
  mailNotice(result);
  await setAdminCookie(result.token, result.expiresAt);
  redirect("/admin");
}

export async function adminCodeAction(_previous: AdminLoginState | null, data: FormData): Promise<AdminLoginState> {
  let result;
  try {
    result = await finishAdminLogin(
      { challengeToken: await readAdminChallengeCookie(), code: String(data.get("code") ?? "").trim() },
      await clientMeta(),
    );
  } catch {
    return fail("지금은 관리자 로그인을 확인할 수 없습니다");
  }
  if (!result) return fail(FAILED);
  await clearAdminChallengeCookie();
  mailNotice(result);
  await setAdminCookie(result.token, result.expiresAt);
  redirect("/admin");
}

/** 코드 다시 보내기. 실제로 보냈는지는 알려주지 않는다 — 간격 제한도 같은 응답이다. */
export async function adminResendCodeAction(): Promise<ActionResult> {
  try {
    const pending = await resendAdminLoginCode(await readAdminChallengeCookie());
    if (pending) mailCode(pending);
  } catch {
    // 아래와 같은 응답으로 떨어진다.
  }
  return ok();
}

export async function adminLoginRestartAction(): Promise<void> {
  await clearAdminChallengeCookie();
}

export async function adminLogoutAction() {
  await clearAdminCookie();
  redirect("/admin/login");
}
