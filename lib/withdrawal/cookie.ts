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
export async function clearRecoveryCookie(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
