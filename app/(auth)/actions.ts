"use server";
/**
 * A1 · A2 · A3 · 로그아웃 — Server Action.
 *
 * 인증 판단은 전부 lib/auth 가 한다. 여기는 폼 ↔ 쿠키 ↔ 메일 ↔ 이동만.
 * Server Action 은 Next 가 Origin 을 검사한다 (CSRF · 04 §8).
 *
 * 가입은 두 단계다 (2026-09-16 · D-092) — ① 코드 받기 ② 코드 확인. 이메일 인증 화면(A4 /verify)은 없어졌다.
 */
import { after } from "next/server";
import { redirect } from "next/navigation";
import {
  clearSessionCookie, clearSignupChallengeCookie, clientMeta, confirmSignUp, firstError, getSession, logIn,
  readSignupChallengeCookie, requestPasswordReset, requestSignUpCode, resendSignUpCode, resetPassword,
  resetRequestInput, RESET_REQUESTED, revokeSession, safeNextPath, setSessionCookie, setSignupChallengeCookie, SIGNUP_EMAIL_TAKEN,
  SIGNUP_CODE_RESEND_SECONDS,
  type LogInFailureReason, type PendingSignUpCodeMail,
} from "@/lib/auth";
import { sendPasswordResetMail } from "@/lib/mail/password-reset";
import { sendSignupCodeMail } from "@/lib/mail/signup-code";
import { fail, ok, type ActionResult } from "@/lib/action-error";

/**
 * 폼 Action 의 응답. 성공하면 대부분 이동하므로 실패 모양이 중심이다.
 * 실패해도 다시 치지 않게 email·boothName 은 되돌려준다 (비밀번호는 절대 되돌리지 않는다).
 */
export type SignUpCodeState = ActionResult<
  { stage: "code"; email: string; resendSeconds: number },
  { email: string; boothName: string; emailTaken?: boolean }
>;

/** 가입 ① 에서 읽는 칸. 소속 5칸은 D-093 (학교 이름·구분은 서버가 코드로 채운다) */
const SIGN_UP_KEYS = ["boothName", "email", "password", "eventKind", "schoolCode", "schoolName", "department", "eventName"] as const;
export type ConfirmSignUpState = ActionResult<object, { restart?: boolean }>;
export type LogInResult = ActionResult<object, { email: string; reason: LogInFailureReason }>;
export type ResetRequestResult = ActionResult<{ done: string; email: string }, { email: string }>;

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

/**
 * 메일은 after() 로 **응답을 보낸 뒤** 보낸다. 트랜잭션도 사용자도 메일 API 를 기다리지 않는다.
 * 실패는 화면에 알리지 않는다 — 코드가 안 오면 "다시 보내기" 로 간다. 받는 사람 주소·코드는 로그에 남기지 않는다.
 */
function mailSignupCode(pending: PendingSignUpCodeMail) {
  after(async () => {
    try {
      await sendSignupCodeMail(pending);
    } catch (e) {
      console.error("[mail] 가입 코드 메일을 보내지 못했습니다", e instanceof Error ? e.message : "unknown");
    }
  });
}

/** 가입 ① — 폼을 받아 코드를 메일로 보낸다. 계정은 아직 만들지 않는다. */
export async function requestSignUpCodeAction(_: SignUpCodeState | null, fd: FormData): Promise<SignUpCodeState> {
  const input = Object.fromEntries(SIGN_UP_KEYS.map((k) => [k, text(fd, k)])) as Record<(typeof SIGN_UP_KEYS)[number], string>;
  const r = await requestSignUpCode(input, await clientMeta());
  if (!r.ok) {
    return fail(r.error, { field: r.field, email: input.email, boothName: input.boothName, emailTaken: r.error === SIGNUP_EMAIL_TAKEN });
  }
  await setSignupChallengeCookie(r.challengeToken, r.expiresAt);
  mailSignupCode(r.mail);
  // 화면에는 사용자가 입력한(정규화된) 주소만 보인다 — 오타를 확인하게
  return ok({ stage: "code" as const, email: r.mail.to, resendSeconds: SIGNUP_CODE_RESEND_SECONDS });
}

/** 가입 ② — 코드가 맞으면 부스·계정·세션을 만들고 이용권 화면으로. */
export async function confirmSignUpAction(_: ConfirmSignUpState | null, fd: FormData): Promise<ConfirmSignUpState> {
  const r = await confirmSignUp(await readSignupChallengeCookie(), text(fd, "code"), await clientMeta());
  if (!r.ok) {
    if (r.restart) await clearSignupChallengeCookie();
    return fail(r.error, { restart: r.restart });
  }
  await clearSignupChallengeCookie();
  await setSessionCookie(r.token, r.expiresAt);
  redirect("/plans?signup=1");
}

/** 코드 다시 보내기. 실제로 보냈는지는 알려주지 않는다 — 간격·횟수 제한도 같은 응답이다. */
export async function resendSignUpCodeAction(): Promise<ActionResult> {
  const pending = await resendSignUpCode(await readSignupChallengeCookie(), await clientMeta());
  if (pending) mailSignupCode(pending);
  return ok();
}

/** "이메일 다시 입력" — 대기 증표만 버린다. 대기 행은 만료되고 보존 기한 파기가 지운다. */
export async function restartSignUpAction(): Promise<void> {
  await clearSignupChallengeCookie();
}

export async function logInAction(_: LogInResult | null, fd: FormData): Promise<LogInResult> {
  const r = await logIn({ email: text(fd, "email"), password: text(fd, "password") }, await clientMeta());
  if (!r.ok) return fail(r.error, { field: r.field, email: text(fd, "email"), reason: r.reason });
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
