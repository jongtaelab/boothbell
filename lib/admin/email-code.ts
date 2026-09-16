import "server-only";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * 관리자 2단계 — 이메일 6자리 코드 (2026-09-16 · D-091).
 *
 * ★ 원문은 어디에도 저장하지 않는다.
 *   코드는 메일로만, challenge 토큰은 HttpOnly 쿠키로만 나간다. DB 에는 HMAC 해시뿐이다.
 * ★ 코드 해시에 challenge 를 섞는다.
 *   섞지 않으면 "000000" 의 해시가 늘 같아서, 다른 요청에서 새어 나온 해시를 그대로 쓸 수 있다.
 * ★ 추측 확률은 5회 시도 제한으로 막는다 (5 / 1,000,000). 만료·1회용이 함께 걸린다.
 */

/** 코드 유효 시간(분). 메일 지연을 감안하되 짧게. */
export const CODE_MINUTES = 10;
/** 코드를 틀릴 수 있는 횟수. 넘으면 그 challenge 를 폐기하고 1단계부터 다시. */
export const MAX_ATTEMPTS = 5;
/** 재발송 최소 간격(초) — 메일 폭탄·과금 방지. */
export const RESEND_SECONDS = 60;
/** 한 challenge 가 보낼 수 있는 최대 메일 수(최초 1회 + 재발송 4회). */
export const MAX_SENDS = 5;

export type ChallengePurpose = "login" | "rotate_recovery" | "change_password";

/** 1단계 통과 증표. 쿠키에만 들어간다. */
export const newChallengeToken = () => randomBytes(32).toString("base64url");
export const validChallengeToken = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

/** 숫자 6자리. Math.random 이 아니라 암호학적 난수를 쓴다. */
export const newEmailCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const validEmailCode = (value: unknown): value is string => typeof value === "string" && /^\d{6}$/.test(value);

/** 길이가 같은 해시 문자열끼리만 부른다 — 길이가 다르면 timingSafeEqual 이 던진다. */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
