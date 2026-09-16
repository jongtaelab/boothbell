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
