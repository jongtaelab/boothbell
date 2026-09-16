/**
 * 그로블 웹훅 서명 검증 — 공식식.
 *
 *   HEX(HMAC-SHA256(secret, "{timestamp}.{raw_body}"))
 *
 * ★ 기존 `webhook-security.ts` 는 timestamp 를 빼고 raw body 만 넣어서
 *   **공식 규격대로 서명된 요청을 전부 거절**했다. 이 모듈이 그것을 대체한다.
 *
 * 규칙 (03-pricing §5.4 · §5.6)
 *  - 검증은 **JSON 파싱 전 원본 문자열**로 한다. 파싱하면 바이트가 달라진다
 *  - `X-Groble-Timestamp` 가 현재 ±5분 이내여야 한다 (재전송 방어)
 *  - 시크릿 재발급 후 24시간은 이전 키도 유효하므로 현재/이전 **키와 헤더의 모든 조합**을 본다
 *  - 비교는 타이밍 안전 비교로 한다
 */
import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/api/guard";

export const WEBHOOK_MAX_BYTES = 256 * 1024;
export const WEBHOOK_CLOCK_SKEW_MS = 5 * 60 * 1000;

export const SIGNATURE_HEADER = "x-groble-signature";
export const PREVIOUS_SIGNATURE_HEADER = "x-groble-signature-previous";
export const TIMESTAMP_HEADER = "x-groble-timestamp";
export const IDEMPOTENCY_HEADER = "x-groble-idempotency-key";

export type SignatureFailure = "no_secret" | "bad_timestamp" | "stale_timestamp" | "no_signature" | "mismatch";

export type SignatureResult = { ok: true } | { ok: false; reason: SignatureFailure };

function normalizeSignature(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/^sha256=/i, "");
}

/** 초·밀리초 숫자와 ISO 문자열을 모두 받는다. 실제 형식은 테스트 웹훅으로 확인한다. */
export function timestampMillis(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{10}$/.test(trimmed)) return Number(trimmed) * 1000;
  if (/^\d{13}$/.test(trimmed)) return Number(trimmed);
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 공식식 그대로의 서명 문자열. 테스트가 이 함수로 fixture 서명을 만든다. */
export function grobleSignature(secret: string, timestamp: string, raw: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${raw}`, "utf8").digest("hex");
}

export function verifyGrobleSignature(input: {
  raw: string;
  timestamp: string | null | undefined;
  signatures: Array<string | null | undefined>;
  secrets: Array<string | undefined>;
  now?: number;
}): SignatureResult {
  const secrets = input.secrets
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  if (!secrets.length) return { ok: false, reason: "no_secret" };

  const at = timestampMillis(input.timestamp);
  if (at === null) return { ok: false, reason: "bad_timestamp" };
  if (Math.abs((input.now ?? Date.now()) - at) > WEBHOOK_CLOCK_SKEW_MS) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const received = input.signatures.map(normalizeSignature).filter(Boolean);
  if (!received.length) return { ok: false, reason: "no_signature" };

  // 헤더에 온 timestamp 원문을 그대로 서명 대상에 넣는다. 정규화하면 값이 달라진다.
  const timestamp = (input.timestamp ?? "").trim();
  const matched = secrets.some((secret) => {
    const expected = grobleSignature(secret, timestamp, input.raw);
    return received.some((value) => safeEqual(value, expected));
  });
  return matched ? { ok: true } : { ok: false, reason: "mismatch" };
}
