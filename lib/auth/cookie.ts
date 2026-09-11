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

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
