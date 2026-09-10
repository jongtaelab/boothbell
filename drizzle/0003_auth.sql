-- ═══════════════════════════════════════════════════════════════
-- 인증 테이블 (2026.09.10)
--
-- ★ drizzle-kit push 를 쓰지 않고 손으로 쓴 이유
--   drizzle-kit 0.31 은 DB 의 RLS 상태·정책을 읽어서 schema.ts 와 비교한다.
--   schema.ts 에는 정책이 없으므로 push 하면 **정책 37개를 전부 지우고
--   RLS 를 끈다.** 정책 삭제는 "데이터 손실" 이 아니라서 확인 창도 안 뜬다.
--   → package.json 의 db:push 를 막아뒀다 · docs/08-architecture.md §13.1.4
--
-- 적용: scripts/db-setup.ts 가 이 파일을 0001_rls.sql 보다 **먼저** 돌린다.
-- 몇 번을 돌려도 같은 결과가 되도록 썼다 (IF NOT EXISTS · IF EXISTS).
-- 컬럼은 lib/db/schema.ts 와 같아야 한다 — tests/auth-flow.test.ts 가 비교한다.
-- ═══════════════════════════════════════════════════════════════

-- ── session : 로그인 세션 ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "session" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "booth_id"     uuid NOT NULL REFERENCES "booth"("id")   ON DELETE CASCADE,
  "account_id"   uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "token_hash"   text NOT NULL,
  "expires_at"   timestamptz NOT NULL,
  "last_seen_at" timestamptz NOT NULL DEFAULT now(),
  "revoked_at"   timestamptz,
  "ip"           text,
  "user_agent"   text,
  "created_at"   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "session_token_uq"    ON "session" ("token_hash");
CREATE        INDEX IF NOT EXISTS "session_account_idx" ON "session" ("account_id");

-- ── password_reset : 재설정 링크 (1회용 · 30분) ─────────────────────────
CREATE TABLE IF NOT EXISTS "password_reset" (
  "id"           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "booth_id"     uuid NOT NULL REFERENCES "booth"("id")   ON DELETE CASCADE,
  "account_id"   uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "token_hash"   text NOT NULL,
  "expires_at"   timestamptz NOT NULL,
  "used_at"      timestamptz,
  "requested_ip" text,
  "created_at"   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "pwreset_token_uq"    ON "password_reset" ("token_hash");
CREATE        INDEX IF NOT EXISTS "pwreset_account_idx" ON "password_reset" ("account_id");

-- ── audit_log : IP 기준 로그인 제한용 인덱스 ────────────────────────────
CREATE INDEX IF NOT EXISTS "audit_auth_ip_idx" ON "audit_log" ("action", "ip", "created_at");

-- ── audit_log.booth_id : FK 제거 (컬럼은 유지) ──────────────────────────
-- ON DELETE SET NULL 은 UPDATE 다. 수정 금지 트리거(audit_log_no_change)가
-- 그 UPDATE 를 막아서 **감사 기록이 하나라도 있는 부스는 지울 수 없었다.**
-- (2026.09.10 되돌리는 트랜잭션으로 실제 확인 — "감사 로그는 수정하거나 삭제할 수 없습니다")
-- 그리고 SET NULL 은 "누구의 기록이었나" 를 지운다. 부스가 사라져도 id 는 남긴다.
ALTER TABLE "audit_log" DROP CONSTRAINT IF EXISTS "audit_log_booth_id_booth_id_fk";
