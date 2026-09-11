CREATE TABLE IF NOT EXISTS "team_invite" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "booth_id" uuid NOT NULL REFERENCES "booth"("id") ON DELETE CASCADE,
  "email" text NOT NULL,
  "token_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "used_at" timestamptz,
  "created_by" uuid REFERENCES "account"("id") ON DELETE SET NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "team_invite_token_uq" ON "team_invite" ("token_hash");
CREATE INDEX IF NOT EXISTS "team_invite_booth_idx" ON "team_invite" ("booth_id", "expires_at");
GRANT SELECT, INSERT, UPDATE, DELETE ON "team_invite" TO boothbell_app;
