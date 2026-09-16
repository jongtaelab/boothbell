"use server";
/**
 * A1 · A2 · A3 · 로그아웃 — Server Action.
 *
 * 인증 판단은 전부 lib/auth 가 한다. 여기는 폼 ↔ 쿠키 ↔ 이동만.
 * Server Action 은 Next 가 Origin 을 검사한다 (CSRF · 04 §8).
 */
import { after } from "next/server";
import { redirect } from "next/navigation";
import {
  clearSessionCookie, clientMeta, firstError, getSession, logIn, requestPasswordReset,
  resetPassword, resetRequestInput, RESET_REQUESTED, revokeSession, safeNextPath,
  setSessionCookie, signUp, requestEmailVerification, verifyEmail,
} from "@/lib/auth";
import { sendPasswordResetMail } from "@/lib/mail/password-reset";
import { sendEmailVerificationMail } from "@/lib/mail/email-verification";
import { fail, ok, type ActionResult } from "@/lib/action-error";

/**
 * 폼 Action 의 응답. 성공하면 대부분 이동하므로 실패 모양이 중심이다.
 * 실패해도 다시 치지 않게 email·boothName·소속 입력은 되돌려준다 (비밀번호는 절대 되돌리지 않는다).
 * ★ 로그인 실패 문구는 lib/auth 가 정한 한 가지를 그대로 싣는다 — 계정 존재 여부를 응답 모양으로도 드러내지 않는다.
 */
export type SignUpValues = {
  email: string; boothName: string;
  eventKind: string; schoolCode: string; schoolName: string; department: string; eventName: string;
};
export type SignUpResult = ActionResult<object, SignUpValues>;
export type LogInResult = ActionResult<object, { email: string }>;
export type ResetRequestResult = ActionResult<{ done: string; email: string }, { email: string }>;
export type DoneResult = ActionResult<{ done: string }>;

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

const SIGN_UP_KEYS = ["email", "boothName", "eventKind", "schoolCode", "schoolName", "department", "eventName"] as const;

export async function signUpAction(_: SignUpResult | null, fd: FormData): Promise<SignUpResult> {
  const values = Object.fromEntries(SIGN_UP_KEYS.map((k) => [k, text(fd, k)])) as SignUpValues;
  const r = await signUp({ ...values, password: text(fd, "password") }, await clientMeta());
  if (!r.ok) return fail(r.error, { field: r.field, ...values });
  await setSessionCookie(r.token, r.expiresAt);
  redirect("/plans?signup=1");
}

export async function logInAction(_: LogInResult | null, fd: FormData): Promise<LogInResult> {
  const r = await logIn({ email: text(fd, "email"), password: text(fd, "password") }, await clientMeta());
  if (!r.ok) return fail(r.error, { email: text(fd, "email") });
  await setSessionCookie(r.token, r.expiresAt);
  redirect(safeNextPath(text(fd, "next")));
}

export async function logOutAction(): Promise<void> {
  const s = await getSession();
  if (s) await revokeSession(s, await clientMeta());
  await clearSessionCookie();
  redirect("/login");
}

/**
 * 재설정 요청 — 가입 여부와 상관없이 **항상 같은 문구**.
 * 메일은 after() 로 **응답을 보낸 뒤** 보낸다. 계정이 있을 때만 메일 API 를 부르므로
 * 응답 전에 보내면 응답 시간으로 가입 여부가 샌다.
 */
export async function requestResetAction(_: ResetRequestResult | null, fd: FormData): Promise<ResetRequestResult> {
  const rawEmail = text(fd, "email");
  const parsed = resetRequestInput.safeParse({ email: rawEmail });
  if (!parsed.success) {
    return fail(firstError(parsed.error), { field: "email", email: rawEmail });
  }

  const email = parsed.data.email;
  const pending = await requestPasswordReset({ email }, await clientMeta());
  if (pending) {
    after(async () => {
      try {
        await sendPasswordResetMail(pending);
      } catch (e) {
        // 받는 사람 주소는 남기지 않는다
        console.error("[mail] 재설정 메일을 보내지 못했습니다", e instanceof Error ? e.message : "unknown");
      }
    });
  }
  // DB 에 저장된 이메일이 아니라 사용자가 제출하고 검증한 값만 돌려준다.
  // 계정 존재 여부는 반환값·화면 양쪽에서 계속 숨긴다.
  return ok({ done: RESET_REQUESTED, email });
}

export async function resetAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const r = await resetPassword({ token: text(fd, "token"), password: text(fd, "password") }, await clientMeta());
  if (!r.ok) return fail(r.error, { field: r.field });
  redirect("/login?reset=1");
}

export async function requestVerificationAction(_: DoneResult | null, _fd: FormData): Promise<DoneResult> {
  const next = safeNextPath(text(_fd, "next"));
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (s.emailVerified) redirect(next);
  const pending = await requestEmailVerification(s, await clientMeta());
  if (pending) {
    after(async () => {
      try {
        await sendEmailVerificationMail(pending);
      } catch (e) {
        console.error("[mail] 인증 메일을 보내지 못했습니다", e instanceof Error ? e.message : "unknown");
      }
    });
  }
  return ok({ done: "인증 메일을 요청했습니다. 메일함과 스팸함을 확인해 주세요." });
}

export async function verifyEmailAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const result = await verifyEmail(text(fd, "token"), await clientMeta());
  if (!result.ok) return fail(result.error);
  redirect(safeNextPath(text(fd, "next")));
}
