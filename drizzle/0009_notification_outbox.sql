-- 문자 발송은 주문 트랜잭션 뒤 별도 처리한다. 전화번호는 outbox에 복제하지 않는다.
CREATE TABLE IF NOT EXISTS "notification_outbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "booth_id" uuid NOT NULL REFERENCES "booth"("id") ON DELETE CASCADE,
  "order_id" uuid NOT NULL REFERENCES "order"("id") ON DELETE CASCADE,
  "status" text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','skipped')),
  "attempts" integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 2),
  "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
  "claimed_at" timestamptz,
  "sent_at" timestamptz,
  "provider_message_id" text,
  "last_error_code" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "notification_order_uq" ON "notification_outbox" ("order_id");
CREATE INDEX IF NOT EXISTS "notification_pending_idx" ON "notification_outbox" ("status", "next_attempt_at");
GRANT SELECT, INSERT, UPDATE ON "notification_outbox" TO boothbell_app;
REVOKE DELETE ON "notification_outbox" FROM boothbell_app;
