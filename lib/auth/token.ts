/**
 * 세션 토큰 · 재설정 토큰.
 *
 * 쿠키·메일 링크에는 **원문**, DB 에는 **HMAC 해시만** 둔다.
 *  - DB 가 통째로 새도 원문이 없으니 남의 세션을 쓸 수 없다
 *  - HMAC 키(SESSION_SECRET)가 없으면 해시가 맞는지 확인조차 못 한다
 *  - ★ 비상 스위치: SESSION_SECRET 을 바꾸고 재배포하면
 *    **모든 세션과 재설정 링크가 그 순간 무효**가 된다
 *
 * 토큰이 256비트 무작위라 느린 해시(scrypt)가 필요 없다. 무작위 대입이 불가능하다.
 *
 * ★ SESSION_SECRET 은 모듈을 읽을 때가 아니라 **호출할 때** 읽는다.
 *   모듈 최상단에서 읽으면 `next build` 가 시크릿을 요구한다. → docs/08 §13.1.2
 */
import { createHmac, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;
/** 32바이트 base64url 은 항상 43자 */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    throw new Error(
      "SESSION_SECRET 이 없거나 너무 짧습니다(32자 이상). " +
      "`openssl rand -base64 32` 로 만들어 .env.local 에 넣어 주세요.",
    );
  }
  return s;
}

export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** 쿠키·링크에서 온 값이 토큰 모양인가. 아니면 DB 를 조회하지 않는다. */
export function isTokenShape(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

export function hashToken(token: string): string {
  return createHmac("sha256", secret()).update(token).digest("hex");
}
