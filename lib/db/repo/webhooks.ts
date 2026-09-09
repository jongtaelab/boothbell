/**
 * 웹훅 저장소 — 받은 것을 원본 그대로 남긴다.
 *
 * 받는 것과 처리하는 것을 분리한다. 처리 중 오류가 나도 이벤트는 이미 저장돼 있어
 * 재처리할 수 있다. → docs/03-pricing.md §5.4 규칙 3
 *
 * 멱등 : (provider, event_id) 가 유니크다. 같은 결제가 두 번 반영되지 않는다.
 */
import { sql } from "drizzle-orm";
import type { Tx } from "../tx";

export type WebhookRecord = {
  provider: string;
  eventId: string;
  eventType: string;
  payload: unknown;
  signatureOk: boolean;
};

/**
 * 이벤트를 저장한다. 이미 있으면 아무것도 하지 않는다.
 * @returns true = 새로 저장 · false = 중복
 */
export async function record(tx: Tx, e: WebhookRecord): Promise<boolean> {
  const rows = await tx.execute(sql`
    INSERT INTO webhook_event (provider, event_id, event_type, payload, signature_ok)
    VALUES (${e.provider}, ${e.eventId}, ${e.eventType},
            ${JSON.stringify(e.payload)}::jsonb, ${e.signatureOk})
    ON CONFLICT (provider, event_id) DO NOTHING
    RETURNING id
  `);
  return (rows as unknown as unknown[]).length > 0;
}

/** 아직 처리하지 않은 이벤트. 처리 로직은 아직 없다 — 별건이다. */
export async function listUnprocessed(tx: Tx, limit = 50) {
  const rows = await tx.execute(sql`
    SELECT id, provider, event_id, event_type, payload, received_at
    FROM webhook_event
    WHERE processed_at IS NULL AND signature_ok = true
    ORDER BY received_at ASC
    LIMIT ${limit}
  `);
  return rows as unknown as {
    id: string; provider: string; event_id: string;
    event_type: string; payload: unknown; received_at: Date;
  }[];
}
