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
  clearSessionCookie, clientMeta, getSession, logIn, requestPasswordReset, resetPassword,
  RESET_REQUESTED, revokeSession, safeNextPath, setSessionCookie, signUp,
} from "@/lib/auth";
import { sendPasswordResetMail } from "@/lib/mail/password-reset";

export type FormState = {
  error?: string;
  field?: string;
  /** 실패해도 다시 치지 않게 되돌려준다 (비밀번호는 절대 되돌리지 않는다) */
  email?: string;
  boothName?: string;
  done?: string;
};

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

export async function signUpAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await signUp(
    { email: text(fd, "email"), password: text(fd, "password"), boothName: text(fd, "boothName") },
    await clientMeta(),
  );
  if (!r.ok) return { error: r.error, field: r.field, email: text(fd, "email"), boothName: text(fd, "boothName") };
  await setSessionCookie(r.token, r.expiresAt);
  redirect("/app");
}

export async function logInAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await logIn({ email: text(fd, "email"), password: text(fd, "password") }, await clientMeta());
  if (!r.ok) return { error: r.error, email: text(fd, "email") };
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
export async function requestResetAction(_: FormState, fd: FormData): Promise<FormState> {
  const pending = await requestPasswordReset({ email: text(fd, "email") }, await clientMeta());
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
  return { done: RESET_REQUESTED };
}

export async function resetAction(_: FormState, fd: FormData): Promise<FormState> {
  const r = await resetPassword({ token: text(fd, "token"), password: text(fd, "password") }, await clientMeta());
  if (!r.ok) return { error: r.error, field: r.field };
  redirect("/login?reset=1");
}
