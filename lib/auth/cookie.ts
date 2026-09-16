/**
 * 세션 쿠키 읽기 · 쓰기.
 *
 * ★ 쓰기·지우기는 Server Action · Route Handler 에서만 된다.
 *   Server Component 렌더 중에는 쿠키를 바꿀 수 없다 (Next 16 cookies.md).
 *   그래서 끊긴 세션의 쿠키가 브라우저에 남을 수 있다 — 로그인 화면이
 *   "쿠키가 있으니 /app 으로" 판단하면 무한 리다이렉트가 된다. 판단하지 않는다.
 *
 * 04 §8 — HttpOnly · Secure · SameSite=Lax
 */
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "./cookie-name";

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/**
 * ★ 설정할 때와 같은 속성으로 지운다. delete(name) 만 쓰면 Secure 가 빠진 Set-Cookie 가 나가는데,
 *   브라우저는 `__Host-` 쿠키를 Secure 없이 받지 않아 **운영에서 로그아웃해도 쿠키가 남는다.**
 *   (세션은 DB 에서 끊겨 쓸 수 없지만, proxy 가 쿠키만 보고 통과시켜 `next` 없는 /login 으로 간다)
 *   → 브라우저 E2E `tests/e2e/auth-admin.spec.ts` 가 잡았다 (2026-09-15)
 */
export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete({
    name: SESSION_COOKIE,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

/**
 * 가입 코드 대기 증표 (2026-09-16 · D-092). 원문 challenge 토큰 — DB 에는 해시만 있다.
 *
 * `/signup` 에만 둔다 (Server Action 은 그 화면 주소로 POST 한다). `__Host-` 는 Path=/ 를 요구해 쓰지 않는다.
 * 지울 때는 만들 때와 **같은 속성**으로 지운다 (위 clearSessionCookie 교훈).
 */
const SIGNUP_CHALLENGE_COOKIE = "bb_signup_ch";
const signupChallengeOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/signup",
  maxAge: maxAgeSeconds,
});

export async function setSignupChallengeCookie(token: string, expiresAt: Date): Promise<void> {
  const seconds = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
  (await cookies()).set(SIGNUP_CHALLENGE_COOKIE, token, signupChallengeOptions(seconds));
}

export async function readSignupChallengeCookie(): Promise<string | undefined> {
  return (await cookies()).get(SIGNUP_CHALLENGE_COOKIE)?.value;
}

export async function clearSignupChallengeCookie(): Promise<void> {
  (await cookies()).set(SIGNUP_CHALLENGE_COOKIE, "", signupChallengeOptions(0));
}
