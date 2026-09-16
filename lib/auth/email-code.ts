/**
 * 가입 이메일 6자리 코드 — 생성 · 모양 검사 · 해시 (2026-09-16 · D-092).
 *
 * 관리자 2단계(lib/admin/email-code.ts · D-091)와 **같은 규칙**이다. 키만 다르다.
 *   관리자는 ADMIN_SESSION_SECRET, 부스 계정은 SESSION_SECRET — 한쪽 키가 새도 다른 쪽 코드는 못 만든다.
 *
 * ★ 원문은 어디에도 저장하지 않는다. 코드는 메일로만, challenge 토큰은 HttpOnly 쿠키로만 나간다.
 * ★ 코드 해시에 challenge 해시를 섞는다. 섞지 않으면 "000000" 의 해시가 늘 같다.
 * ★ 추측 확률은 5회 시도 제한으로 막는다 (5 / 1,000,000). 만료·1회용이 함께 걸린다.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { isTokenShape, newToken } from "./token";

/** 코드 유효 시간(분). 메일 지연을 감안하되 짧게. */
export const SIGNUP_CODE_MINUTES = 10;
/** 틀릴 수 있는 횟수. 넘으면 그 가입 요청을 폐기하고 처음부터. */
export const SIGNUP_CODE_MAX_ATTEMPTS = 5;
/** 재발송 최소 간격(초) — 메일 폭탄·과금 방지. 화면의 카운트다운도 이 값을 쓴다. */
export const SIGNUP_CODE_RESEND_SECONDS = 60;
/** 한 가입 요청이 보낼 수 있는 최대 메일 수(최초 1회 + 재발송 4회). */
export const SIGNUP_CODE_MAX_SENDS = 5;

export const newChallengeToken = newToken;
export const validChallengeToken = isTokenShape;

/** 숫자 6자리. Math.random 이 아니라 암호학적 난수. */
export const newEmailCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const validEmailCode = (value: unknown): value is string => typeof value === "string" && /^\d{6}$/.test(value);

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET 이 없거나 너무 짧습니다(32자 이상).");
  return s;
}

/** 용도를 해시 입력에 넣는다 — 세션 토큰 해시(token.ts)와 섞여 쓰이지 않게. */
export function hashSignupSecret(value: string, kind: "challenge" | "code"): string {
  return createHmac("sha256", secret()).update(`boothbell.signup.${kind}:`).update(value).digest("hex");
}

export const signupCodeHash = (challengeHash: string, code: string) => hashSignupSecret(`${challengeHash}:${code}`, "code");

/** 길이가 같은 해시끼리만 — 다르면 timingSafeEqual 이 던진다. */
export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
