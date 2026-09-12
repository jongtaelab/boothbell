-- 이메일 인증: DB에는 원문이 아닌 HMAC 해시만 저장하는 30분 1회용 토큰
CREATE TABLE IF NOT EXISTS "email_verification" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "booth_id" uuid NOT NULL REFERENCES "booth"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "used_at" timestamptz,
  "requested_ip" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "email_verify_token_uq" ON "email_verification" ("token_hash");
CREATE INDEX IF NOT EXISTS "email_verify_account_idx" ON "email_verification" ("account_id", "created_at");

GRANT SELECT, INSERT, DELETE ON "email_verification" TO boothbell_app;
REVOKE UPDATE ON "email_verification" FROM boothbell_app;
GRANT UPDATE ("used_at") ON "email_verification" TO boothbell_app;
