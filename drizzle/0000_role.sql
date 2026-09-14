-- ═══════════════════════════════════════════════════════════════
-- 앱 역할 — 다른 SQL 파일보다 먼저 만든다
--
-- ★ 왜 따로 떼었나 (2026-09-14)
--   0005 · 0006 · 0008 · 0009 · 0010 이 boothbell_app 에 GRANT/REVOKE 한다.
--   예전에는 역할을 db:role(0002) 이 만들어서, 빈 DB 에서는 db:setup 이 역할이 없어 실패하고
--   db:role 을 먼저 하면 0002 가 아직 없는 테이블에 GRANT 해서 실패했다 (순환 의존).
--   역할만 먼저 만들고, 권한(0002)은 db:setup 끝에서 적용한다.
--
-- 비밀번호는 넣지 않는다. scripts/db-role.ts 가 따로 설정한다.
-- NOBYPASSRLS · NOSUPERUSER 는 CREATE ROLE 의 기본값이다. db:role 이 실제 값을 확인한다.
-- ═══════════════════════════════════════════════════════════════
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boothbell_app') THEN
    CREATE ROLE boothbell_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;
