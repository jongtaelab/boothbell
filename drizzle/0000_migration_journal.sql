-- ═══════════════════════════════════════════════════════════════
-- 적용 이력 — db:setup 이 어떤 SQL 파일을 이 DB 에 반영했는지 기록한다 (2026-09-14)
--
--   applied    실행해서 반영함
--   baseline   이미 반영돼 있던 기존 DB 라 실행하지 않고 기록만 함 (npm run db:setup -- --baseline)
--   repeatable 매번 다시 적용하는 파일 (0001 정책 · 0002 권한). 마지막 checksum 을 남긴다
--
-- ★ 한 번 반영된 파일의 checksum 이 바뀌면 db:setup 이 멈춘다.
--   적용된 SQL 은 고치지 않는다. 바꿀 내용은 새 번호 파일(0011_…)로 쓴다.
-- RLS 정책은 0001_rls.sql, 앱 역할 권한 회수는 0002_app_role.sql 에 있다.
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS "schema_migration" (
  "name"       text PRIMARY KEY,
  "checksum"   text NOT NULL,
  "kind"       text NOT NULL CHECK ("kind" IN ('applied', 'baseline', 'repeatable')),
  "applied_at" timestamptz NOT NULL DEFAULT now()
);
