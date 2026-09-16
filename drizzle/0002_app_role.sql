-- ═══════════════════════════════════════════════════════════════
-- 앱 전용 DB 역할
--
-- ★ 이 파일이 없으면 RLS 가 아무 일도 하지 않는다.
--
-- Supabase 가 대시보드에서 주는 연결 문자열은 `postgres` 역할인데,
-- 이 역할에는 BYPASSRLS 가 붙어 있다. BYPASSRLS 는 정책을 통째로 무시한다.
-- FORCE ROW LEVEL SECURITY 를 걸어도 소용없다.
-- (2026.09.09 — 격리 검증에서 실제로 뚫려서 발견)
--
--   DATABASE_URL (앱 · 6543)        → boothbell_app  ← 이 역할
--   DIRECT_URL   (마이그레이션 · 5432) → postgres      ← DDL 에는 소유자가 필요
--
-- 몇 번을 돌려도 같은 결과가 되도록 썼다.
--
-- ★ 2026-09-14 부터 db:setup 이 모든 SQL 을 적용한 뒤 이 파일을 매번 다시 적용한다.
--   0010 등이 REVOKE 로 권한을 회수해도 같은 실행 안에서 곧바로 되돌아온다.
--   db:role 은 이 파일을 한 번 더 적용하고 비밀번호만 설정한다.
-- ═══════════════════════════════════════════════════════════════

-- 역할 (비밀번호는 scripts/db-role.ts 가 따로 넣는다) --------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boothbell_app') THEN
    CREATE ROLE boothbell_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

-- NOBYPASSRLS · NOSUPERUSER 는 CREATE ROLE 의 기본값이라 따로 걸지 않는다.
-- ALTER ROLE 로 이 속성을 바꾸려면 superuser 가 필요한데 Supabase 의 postgres 는
-- superuser 가 아니다. 대신 scripts/db-role.ts 가 적용 후 실제 값을 확인하고,
-- BYPASSRLS 가 켜져 있으면 실패로 끝낸다.

-- 스키마 -----------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO boothbell_app;

-- 테넌트 테이블 : 읽고 쓴다. 어느 행을 볼지는 RLS 가 정한다 --------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "booth", "account", "subscription", "kiosk", "menu_item",
  "order", "order_item", "business_day",
  "queue_counter", "notify_counter", "webhook_event"
TO boothbell_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON "withdrawal_request", "legal_billing_record" TO boothbell_app;
GRANT SELECT, INSERT, UPDATE ON "notification_outbox" TO boothbell_app;
REVOKE DELETE ON "notification_outbox" FROM boothbell_app;
GRANT EXECUTE ON FUNCTION redact_withdrawal_audit(uuid, uuid, boolean) TO boothbell_app;

-- 인증 테이블 : UPDATE 는 컬럼 단위로만 (2026.09.10) --------------------
-- 정책은 "어느 행" 을, 컬럼 권한은 "어느 칸" 을 막는다.
-- 누가 로그인한 세션인지(account_id)·토큰(token_hash)을 바꾸는 길을 **누구에게도**
-- 두지 않는다 — system 포함. 바뀌면 남의 세션을 자기 것으로 만들 수 있다.
-- ★ 아래 ALTER DEFAULT PRIVILEGES 가 새 테이블에 UPDATE 전체를 이미 준다.
--   그래서 GRANT 만 추가하면 안 되고 **먼저 REVOKE** 한다.
GRANT SELECT, INSERT, DELETE ON "session", "password_reset" TO boothbell_app;
REVOKE UPDATE ON "session", "password_reset" FROM boothbell_app;
GRANT UPDATE ("revoked_at", "last_seen_at") ON "session"        TO boothbell_app;
GRANT UPDATE ("used_at")                    ON "password_reset" TO boothbell_app;
GRANT SELECT, INSERT, DELETE ON "email_verification" TO boothbell_app;
REVOKE UPDATE ON "email_verification" FROM boothbell_app;
GRANT UPDATE ("used_at") ON "email_verification" TO boothbell_app;

-- 감사 로그 : 쓰고 읽을 수만 있다. 고치거나 지울 수 없다 ------------------
-- 책임 추적이 목적이라 사후 조작 경로를 아예 만들지 않는다. (04 §5)
GRANT SELECT, INSERT ON "audit_log" TO boothbell_app;
REVOKE UPDATE, DELETE ON "audit_log" FROM boothbell_app;

-- 시퀀스 (있다면) --------------------------------------------------------
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO boothbell_app;

-- 앞으로 postgres 가 만드는 테이블에도 자동 적용 --------------------------
-- ★ 새 테이블에는 RLS 정책도 함께 넣어야 한다. 권한만 있고 정책이 없으면
--   그 테이블은 전부 차단된다(고장). 정책만 있고 권한이 없어도 차단된다.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO boothbell_app;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO boothbell_app;

-- Administrator identity cannot be replaced by a session or booth caller.
REVOKE ALL ON super_admin, admin_session, admin_recovery_code FROM boothbell_app;
GRANT SELECT ON super_admin TO boothbell_app;
GRANT UPDATE (last_totp_step,last_login_at,password_hash,password_changed_at) ON super_admin TO boothbell_app;
GRANT SELECT,INSERT ON admin_session TO boothbell_app;
GRANT UPDATE (revoked_at) ON admin_session TO boothbell_app;
GRANT SELECT,INSERT ON admin_recovery_code TO boothbell_app;
GRANT UPDATE (used_at) ON admin_recovery_code TO boothbell_app;
-- 이메일 코드 대기 상태 (0015). DELETE 는 주지 않는다 — 파기는 purge_finished_admin_challenges 만.
REVOKE ALL ON admin_email_challenge FROM boothbell_app;
GRANT SELECT,INSERT ON admin_email_challenge TO boothbell_app;
GRANT UPDATE (code_hash,attempts,sent_count,last_sent_at,used_at,revoked_at) ON admin_email_challenge TO boothbell_app;
-- 가입 이메일 코드 대기 (0017). 누구의 가입인지(email·password_hash·booth_name)와 challenge 해시는 아무도 바꾸지 못한다.
-- DELETE 는 보존 기한 파기(lib/retention/process.ts)가 쓴다 — password_reset 과 같다.
REVOKE ALL ON signup_challenge FROM boothbell_app;
GRANT SELECT, INSERT, DELETE ON signup_challenge TO boothbell_app;
GRANT UPDATE (code_hash, attempts, sent_count, last_sent_at, used_at, revoked_at) ON signup_challenge TO boothbell_app;
-- 재가입이 예전 미인증 부스를 대체해도 되는지 — RLS 에 가려지지 않게 함수가 판단한다 (0017)
GRANT EXECUTE ON FUNCTION signup_booth_replaceable(uuid) TO boothbell_app;
GRANT EXECUTE ON FUNCTION require_live_admin(uuid) TO boothbell_app;
-- 슈퍼어드민 정책이 부르는 살아 있는 세션 확인 (0011 · 2026-09-15). 정책 식은 호출자 권한으로 실행된다.
GRANT EXECUTE ON FUNCTION app_superadmin_live() TO boothbell_app;
GRANT EXECUTE ON FUNCTION admin_set_booth_state(uuid,uuid,boolean,text,text) TO boothbell_app;
GRANT EXECUTE ON FUNCTION admin_adjust_subscription(uuid,uuid,uuid,timestamptz,text,text,text) TO boothbell_app;
GRANT EXECUTE ON FUNCTION admin_reveal_contact(uuid,uuid,uuid,text,text) TO boothbell_app;

-- 운영 원장·보존 상태 테이블 (0014 · 2026-09-15). 어느 행인지는 RLS 가 정한다 (system 쓰기 · 살아 있는 관리자 읽기).
-- ★ 명시적으로 준다. 빈 DB 에서는 0014 가 이 파일의 ALTER DEFAULT PRIVILEGES 보다 먼저 실행되어
--   기본 권한이 붙지 않는다 (2026-09-15 빈 DB 검증에서 발견 — 오래 쓴 DB 에서는 가려졌다).
GRANT SELECT, INSERT, UPDATE, DELETE ON ops_job_run, ops_alert, booth_retention TO boothbell_app;

-- 보존 기한 파기 전용 함수 (0014 · 2026-09-15). 기한·문맥·batch 상한은 함수 안에 고정돼 있다.
GRANT EXECUTE ON FUNCTION purge_expired_audit_log(integer) TO boothbell_app;
GRANT EXECUTE ON FUNCTION purge_expired_admin_sessions(integer) TO boothbell_app;
GRANT EXECUTE ON FUNCTION purge_finished_notification_outbox(integer) TO boothbell_app;
GRANT EXECUTE ON FUNCTION purge_finished_admin_challenges(integer) TO boothbell_app;

-- 결제 원장 (0016 · 2026-09-16). 어느 행인지는 RLS 가 정한다.
-- billing_transaction 은 **고치지 않는 원장**이라 UPDATE·DELETE 를 주지 않는다.
GRANT SELECT, INSERT, UPDATE ON "billing_checkout" TO boothbell_app;
GRANT SELECT, INSERT ON "billing_transaction" TO boothbell_app;
GRANT SELECT, INSERT, UPDATE ON "email_outbox" TO boothbell_app;
REVOKE DELETE ON "billing_checkout", "billing_transaction", "email_outbox" FROM boothbell_app;
-- ★ 이미 돌던 DB 에서는 이 파일의 ALTER DEFAULT PRIVILEGES 로 UPDATE 가 먼저 붙어 있다.
--   원장은 덧붙이기만 한다 — 명시적으로 회수한다 (2026-09-16 운영 적용에서 발견).
REVOKE UPDATE ON "billing_transaction" FROM boothbell_app;

-- 적용 이력은 db:setup(소유자)만 쓴다. 기본 권한으로 받은 것을 회수한다 (2026-09-14).
REVOKE ALL ON "schema_migration" FROM boothbell_app;
