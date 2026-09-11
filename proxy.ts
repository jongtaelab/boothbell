/**
 * Proxy (Next 16 에서 middleware 가 proxy 로 이름이 바뀌었다).
 *
 * ★ 여기는 **낙관적 검사**만 한다 — 쿠키가 있는지만 본다.
 *   진짜 검사(세션이 살아 있는지 · 어느 부스인지)는 lib/auth/current.ts 의
 *   requireAccount() 가 한다. Next 16 문서도 proxy 를 유일한 방어선으로 쓰지 말라고 한다.
 * ★ DB 를 보지 않는다. lib/db 를 import 하지 않는다 — 모든 요청·프리페치에서 돈다.
 * ★ /login 에서 "쿠키가 있으니 /app 으로" 보내지 않는다. 끊긴 세션의 쿠키가 남아 있으면
 *   /app → /login → /app … 무한 리다이렉트가 된다.
 */
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/cookie-name";

export function proxy(req: NextRequest) {
  if (req.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = new URL("/login", req.url);
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/app", "/app/:path*"] };
