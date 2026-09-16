-- ═══════════════════════════════════════════════════════════════
-- 관리자 2단계 인증 — 인증 앱(TOTP) → 이메일 6자리 코드 (2026-09-16 · D-091)
--
-- 왜 바꾸나
--   인증 앱은 설치·키 입력·매 로그인마다 앱 열기가 불편하고, 폰을 잃으면 SQL 없이는 복구가 없다.
--   관리자는 지금 0명이라 옮길 사용자·데이터가 없다 — 전환 비용이 가장 낮은 시점이다.
--
-- 무엇이 약해지나 (숨기지 않는다 · 01_진단 §5)
--   두 번째 단계가 별도 기기(폰) → 이메일 계정이 된다. 그래서
--     · 비밀번호는 **메일로 바꿀 수 없다** (재설정은 소유자 CLI 뿐 · 결정 E3)
--       → 메일 계정만 털려도 비밀번호를 모르면 로그인할 수 없다
--     · 복구 코드 10개는 그대로 비상구로 남는다 (메일 장애 때 유일한 진입로 · 결정 E2)
--
-- 1. admin_email_challenge : 1단계(이메일+비밀번호)를 통과한 뒤의 대기 상태 한 건
--      코드·challenge 는 **HMAC 해시만** 저장한다. 원문은 메일과 쿠키에만 있고 DB·로그에 남지 않는다.
-- 2. super_admin.totp_secret_enc : NOT NULL 해제 (이제 등록에 인증 앱 비밀키를 받지 않는다)
--      컬럼 자체는 지우지 않는다 — 되돌릴 여지를 남기고, 이미 배포된 앱이 읽어도 깨지지 않는다.
-- 3. super_admin.password_changed_at : 비밀번호를 바꾼 시각 (바꾼 직후 24시간 복구 코드 회전 금지)
-- 4. purge_finished_admin_challenges : 끝난 challenge 7일 뒤 파기 (0014 와 같은 형식 · system 문맥만)
--
-- 정책은 0001_rls.sql, 권한은 0002_app_role.sql 에 있다. 추가만 하는 마이그레이션이다.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS admin_email_challenge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES super_admin(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('login', 'rotate_recovery', 'change_password')),
  challenge_hash text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  sent_count integer NOT NULL DEFAULT 1 CHECK (sent_count >= 1),
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_email_challenge_hash_uq ON admin_email_challenge (challenge_hash);
CREATE INDEX IF NOT EXISTS admin_email_challenge_admin_idx ON admin_email_challenge (admin_id, created_at DESC);

ALTER TABLE super_admin ALTER COLUMN totp_secret_enc DROP NOT NULL;
ALTER TABLE super_admin ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;

-- 관리자 자격증명 테이블과 같은 취급 — 기본 권한 없음. 0002 가 필요한 만큼만 다시 준다.
REVOKE ALL ON admin_email_challenge FROM PUBLIC;
REVOKE ALL ON admin_email_challenge FROM boothbell_app;

-- 끝난 challenge(사용·폐기·만료) 는 7일 뒤 지운다. 기한은 함수 안에 고정하고 대상 ID 는 밖에서 받지 않는다.
CREATE OR REPLACE FUNCTION purge_finished_admin_challenges(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE deleted integer;
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'system retention context required';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 THEN
    RAISE EXCEPTION 'retention batch must be 1 to 5000';
  END IF;
  DELETE FROM admin_email_challenge WHERE id IN (
    SELECT id FROM admin_email_challenge
    WHERE COALESCE(used_at, revoked_at, expires_at) < now() - interval '7 days'
    ORDER BY created_at LIMIT p_limit
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END $$;
REVOKE ALL ON FUNCTION purge_finished_admin_challenges(integer) FROM PUBLIC;
