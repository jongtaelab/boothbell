import { cookies } from "next/headers";

export const KIOSK_COOKIE = "bb_kiosk";

export async function readKioskToken(): Promise<string | undefined> {
  return (await cookies()).get(KIOSK_COOKIE)?.value;
}

export async function setKioskCookie(token: string): Promise<void> {
  (await cookies()).set(KIOSK_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/k",
    maxAge: 60 * 60 * 24 * 180,
  });
}

/** ★ 설정할 때와 같은 path 로 지운다. delete(name) 만 쓰면 path "/" 로 지워져 /k 쿠키가 남는다. */
export async function clearKioskCookie(): Promise<void> {
  (await cookies()).delete({ name: KIOSK_COOKIE, path: "/k" });
}
