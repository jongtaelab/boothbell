/**
 * 웹훅 저장소 — **정제된 최소 정보만** 남긴다. (0016 · 2026-09-16)
 *
 * 받는 것과 처리하는 것을 분리한다. 처리 중 오류가 나도 이벤트는 이미 저장돼 있어
 * 재처리할 수 있다. → docs/03-pricing.md §5.4 규칙 3
 *
 * 멱등 : (provider, event_id) 와 (provider, idempotency_key) 둘 다 유니크다.
 *        같은 결제가 두 번 반영되지 않는다. → 규칙 4
 *
 * ★ 원본 payload 는 저장하지 않는다. 구매자 이메일·전화번호·설문·카드 정보가 들어 있다.
 *   무엇이 왔는지 대조할 수단으로 **본문 해시와 길이만** 남긴다.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "../tx";

export type WebhookRecord = {
  provider: string;
  eventId: string;
  eventType: string;
  /** sanitizeGrobleEvent 를 지난 객체만 넣는다. 원본을 그대로 넘기지 않는다. */
  payload: unknown;
  signatureOk: boolean;
  eventVersion?: string | null;
  /** ISO 문자열로 넘긴다 (raw SQL 파라미터는 Date 를 받지 않는다). */
  occurredAt?: string | null;
  idempotencyKey?: string | null;
  bodySha256?: string | null;
  bodyBytes?: number | null;
};

/**
 * 이벤트를 저장한다. 이미 있으면 아무것도 하지 않는다.
 * @returns 저장된 행 id · 중복이면 null
 */
export async function record(tx: Tx, e: WebhookRecord): Promise<string | null> {
  const rows = await tx.execute(sql`
    INSERT INTO webhook_event
      (provider, event_id, event_type, payload, signature_ok,
       event_version, occurred_at, idempotency_key, body_sha256, body_bytes)
    VALUES (${e.provider}, ${e.eventId}, ${e.eventType},
            ${JSON.stringify(e.payload)}::jsonb, ${e.signatureOk},
            ${e.eventVersion ?? null}, ${e.occurredAt ?? null}::timestamptz, ${e.idempotencyKey ?? null},
            ${e.bodySha256 ?? null}, ${e.bodyBytes ?? null})
    ON CONFLICT DO NOTHING
    RETURNING id
  `);
  return (rows as unknown as { id: string }[])[0]?.id ?? null;
}

/** 아직 처리하지 않은 이벤트. 처리기는 5단계에서 붙인다. */
export async function listUnprocessed(tx: Tx, limit = 50) {
  const rows = await tx.execute(sql`
    SELECT id, provider, event_id, event_type, event_version, occurred_at, payload, received_at, attempts
    FROM webhook_event
    WHERE processed_at IS NULL AND signature_ok = true
      AND (next_attempt_at IS NULL OR next_attempt_at <= now())
    ORDER BY occurred_at ASC NULLS LAST, received_at ASC
    LIMIT ${limit}
  `);
  return rows as unknown as {
    id: string; provider: string; event_id: string; event_type: string;
    event_version: string | null; occurred_at: Date | null;
    payload: unknown; received_at: Date; attempts: number;
  }[];
}
