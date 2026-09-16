import "server-only";

import { createHash } from "node:crypto";
import { webhooks } from "@/lib/db/repo";
import { billingSystem } from "./system";
import {
  IDEMPOTENCY_HEADER,
  PREVIOUS_SIGNATURE_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  WEBHOOK_MAX_BYTES,
  verifyGrobleSignature,
} from "./groble-signature";
import { parseGrobleEvent } from "./groble-schema";
import { sanitizeGrobleEvent } from "./sanitize-event";

/**
 * 그로블 웹훅 **수신**. 저장까지만 하고 곧바로 응답한다. 상태 반영은 처리기(5단계)가 한다.
 *
 * 응답 코드는 그로블의 재시도 규칙에 맞춘다. → 03-pricing §5.4 · §5.5
 *   200 저장 완료(중복 포함) · 400 형식 오류(재시도 무의미) · 401 서명 실패
 *   413 너무 큼 · 500 저장 실패(재시도해 주기를 바람) · 503 시크릿 미설정(재시도 대상)
 *
 * 절대 하지 않는 것
 *   - 3xx 리다이렉트 (재시도 없이 최종 실패가 된다 — 규칙 2)
 *   - 원본 payload 저장 · 로그에 body·시크릿·구매자 정보 남기기
 *   - 여기서 이용권 켜기 (서명이 맞아도 금액·상품 대조는 처리기가 한다)
 */
export const PROVIDER = "groble";

export type ReceiveOutcome =
  | { status: 200; body: { ok: true; duplicate: boolean }; eventRowId: string | null }
  | { status: 400 | 401 | 413 | 500 | 503; body: { ok: false; error: string } };

const fail = (status: 400 | 401 | 413 | 500 | 503, error: string): ReceiveOutcome =>
  ({ status, body: { ok: false, error } });

export async function receiveGrobleWebhook(req: Request, now = Date.now()): Promise<ReceiveOutcome> {
  const secrets = [process.env.GROBLE_WEBHOOK_SECRET, process.env.GROBLE_WEBHOOK_SECRET_PREVIOUS];
  // 200 을 주면 "검증 없이 받아들였다" 가 된다. 503 은 재시도 대상이라 시크릿을 넣은 뒤 다시 들어온다.
  if (!secrets.some((value) => value && value.trim())) return fail(503, "unavailable");

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > WEBHOOK_MAX_BYTES) return fail(413, "payload too large");

  // ★ 규칙 1 — 파싱하기 전에 원본을 읽는다. 파싱하면 바이트가 달라져 서명이 맞지 않는다.
  const raw = await req.text();
  const bodyBytes = Buffer.byteLength(raw, "utf8");
  if (bodyBytes > WEBHOOK_MAX_BYTES) return fail(413, "payload too large");

  const verified = verifyGrobleSignature({
    raw,
    timestamp: req.headers.get(TIMESTAMP_HEADER),
    signatures: [req.headers.get(SIGNATURE_HEADER), req.headers.get(PREVIOUS_SIGNATURE_HEADER)],
    secrets,
    now,
  });
  // 401 은 최종 실패다. 서명이 틀린 요청은 우리 것이 아니므로 재시도할 이유가 없다.
  if (!verified.ok) return fail(401, "invalid signature or timestamp");

  const parsed = parseGrobleEvent(raw);
  if (!parsed.ok) return fail(400, parsed.code === "invalid_json" ? "invalid json" : "invalid payload");

  const sanitized = sanitizeGrobleEvent(parsed.event);
  const idempotencyKey = req.headers.get(IDEMPOTENCY_HEADER)?.trim() || null;
  if (idempotencyKey && idempotencyKey.length > 200) return fail(400, "invalid idempotency key");

  try {
    // ★ 규칙 3 — 저장까지만. 이용권 반영은 별건이다.
    const stored = await billingSystem("receiveWebhook", (tx) =>
      webhooks.record(tx, {
        provider: PROVIDER,
        eventId: sanitized.eventId,
        eventType: sanitized.type,
        payload: sanitized,
        signatureOk: true,
        eventVersion: sanitized.version,
        occurredAt: sanitized.occurredAt,
        idempotencyKey,
        bodySha256: createHash("sha256").update(raw, "utf8").digest("hex"),
        bodyBytes,
      }),
    );
    return { status: 200, body: { ok: true, duplicate: stored === null }, eventRowId: stored };
  } catch {
    // 500 은 재시도 대상이다. 저장에 실패했으면 다시 받는 게 맞다.
    // 오류 내용은 밖으로도 로그로도 내보내지 않는다 (본문에 구매자 정보가 섞여 있을 수 있다).
    return fail(500, "storage failed");
  }
}
