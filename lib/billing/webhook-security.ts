import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/api/guard";

export const WEBHOOK_MAX_BYTES = 256 * 1024;
export const WEBHOOK_CLOCK_SKEW_MS = 5 * 60 * 1000;

function normalizedSignature(value: string | null): string {
  return (value ?? "").trim().replace(/^sha256=/i, "");
}

function timestampMillis(value: string | null): number | null {
  if (!value) return null;
  if (/^\d{10}$/.test(value)) return Number(value) * 1000;
  if (/^\d{13}$/.test(value)) return Number(value);
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** 현재/이전 시크릿과 현재/이전 서명 헤더의 모든 안전한 조합을 검사한다. */
export function verifyGrobleWebhook(input: {
  raw: string;
  signatures: Array<string | null>;
  secrets: Array<string | undefined>;
  timestamp: string | null;
  now?: number;
}): boolean {
  const at = timestampMillis(input.timestamp);
  if (at == null || Math.abs((input.now ?? Date.now()) - at) > WEBHOOK_CLOCK_SKEW_MS) return false;
  const signatures = input.signatures.map(normalizedSignature).filter(Boolean);
  const secrets = input.secrets.map((value) => value?.trim()).filter((value): value is string => Boolean(value));
  if (!signatures.length || !secrets.length) return false;
  return secrets.some((secret) => {
    const expected = createHmac("sha256", secret).update(input.raw, "utf8").digest("hex");
    return signatures.some((received) => safeEqual(received, expected));
  });
}
