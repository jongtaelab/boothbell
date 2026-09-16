-- ═══════════════════════════════════════════════════════════════
-- 가입 중 이메일 6자리 코드 (2026-09-16 · D-092)
--
-- 왜
--   가입하면 곧바로 계정이 생기고 인증은 나중이었다. 2026-09-13 부터 /app 전에 인증이 필수가 되면서
--   "가입은 됐는데 인증 안 된 계정" 이 정상 경로로 생겼고, 그 계정이 로그인하면 설명 없이 /verify 로 튕겼다.
--   이제 코드를 맞혀야 계정·부스가 생긴다 → 미인증 계정이 새로 생기지 않는다.
--
-- 1. signup_challenge : 가입 폼을 제출한 뒤 코드를 기다리는 한 건
--      · 부스·계정이 아직 없다 → booth_id 가 없다. system 문맥에서만 읽고 쓴다 (정책 0001 · 권한 0002)
--      · challenge·code 는 HMAC 해시만. 원문은 쿠키와 메일에만 있다
--      · 비밀번호는 scrypt 해시로만 둔다 (account.password_hash 와 같은 형식)
--   파기는 lib/retention/process.ts 가 끝난 행(사용·폐기·만료) +1일 뒤 지운다 (앱 역할 DELETE — password_reset 과 같다)
-- 2. signup_booth_replaceable(uuid) : 예전 방식 미인증 owner 부스를 재가입이 대체해도 되는지 (아래 주석)
--
-- email_verification 테이블은 더 쓰지 않지만 지우지 않는다 — 되돌릴 여지 · 남은 행은 보존 기한 파기가 정리한다.
-- 추가만 하는 마이그레이션이다.
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS signup_challenge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  booth_name text NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS signup_challenge_hash_uq ON signup_challenge (challenge_hash);
CREATE INDEX IF NOT EXISTS signup_challenge_email_idx ON signup_challenge (email, created_at DESC);

-- 기본 권한 없음. 0002 가 필요한 만큼만 다시 준다.
REVOKE ALL ON signup_challenge FROM PUBLIC;

-- 2. signup_booth_replaceable : 인증 안 된 예전 owner 부스를 재가입이 지워도 되는가
--    ★ 앱 쿼리로 세지 않고 함수로 판단한다. system 문맥에 SELECT 정책이 없는 테이블(menu_item 등)은
--      앱 역할로 세면 **에러 없이 0행**이 나와 "지워도 된다" 로 잘못 판단한다 (2026-09-16 구현 중 테스트로 발견).
--    ★ 보수적으로 막는다 — 하나라도 있으면 false. 막힌 사람은 문의로 푼다.
--    호출은 system 문맥(lib/auth/sign-up.ts confirmSignUp · requestSignUpCode)만. 부스 ID 하나만 받고 지우지는 않는다.
CREATE OR REPLACE FUNCTION signup_booth_replaceable(p_booth uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'system context required';
  END IF;
  RETURN EXISTS (SELECT 1 FROM booth b WHERE b.id = p_booth
      AND b.status NOT IN ('suspended', 'deleting') AND NOT b.is_demo AND b.qr_image_url IS NULL)
    -- 계정은 인증 안 된 owner 하나뿐
    AND (SELECT count(*) FROM account a WHERE a.booth_id = p_booth) = 1
    AND EXISTS (SELECT 1 FROM account a WHERE a.booth_id = p_booth
      AND a.role = 'owner' AND NOT a.email_verified AND a.deletion_requested_at IS NULL)
    -- 운영 흔적 (손님 전화번호는 notification_outbox 에, 주문에 딸려 있다)
    AND NOT EXISTS (SELECT 1 FROM "order" WHERE booth_id = p_booth)
    AND NOT EXISTS (SELECT 1 FROM business_day WHERE booth_id = p_booth)
    -- 업로드한 파일 — Storage 삭제가 아직 없어 지우면 파일이 남는다
    AND NOT EXISTS (SELECT 1 FROM menu_item WHERE booth_id = p_booth AND image_url IS NOT NULL)
    -- 결제·이용권·탈퇴·보존 (legal_billing_record 는 withdrawal_request 에 딸려 있다)
    AND NOT EXISTS (SELECT 1 FROM subscription WHERE booth_id = p_booth)
    AND NOT EXISTS (SELECT 1 FROM billing_checkout WHERE booth_id = p_booth)
    AND NOT EXISTS (SELECT 1 FROM billing_transaction WHERE booth_id = p_booth)
    AND NOT EXISTS (SELECT 1 FROM withdrawal_request WHERE booth_id = p_booth)
    AND NOT EXISTS (SELECT 1 FROM booth_retention WHERE booth_id = p_booth);
END $$;
REVOKE ALL ON FUNCTION signup_booth_replaceable(uuid) FROM PUBLIC;
