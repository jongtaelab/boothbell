import { cookies } from "next/headers";

const COOKIE = "boothbell_withdrawal_recovery";

export async function setRecoveryCookie(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/account/restore", expires: expiresAt,
  });
}
export async function readRecoveryCookie(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}
/** ★ 설정할 때와 같은 path 로 지운다. delete(name) 만 쓰면 path "/" 로 지워져 복구 쿠키가 남는다. */
export async function clearRecoveryCookie(): Promise<void> {
  (await cookies()).delete({ name: COOKIE, path: "/account/restore" });
}
