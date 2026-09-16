-- ═══════════════════════════════════════════════════════════════
-- 그로블 결제 실연동 — 결제 원장 (2026-09-16 · 그로블 폴더 02 §5)
--
-- 1. billing_checkout    : 결제 버튼을 누른 **한 번의 의도**. 랜덤 참조값(해시)·예상 금액·기간을 결제 전에 고정한다
-- 2. billing_transaction : 결제·환불의 **최소 원장**. 금액과 공급자 식별자만. 고치지 않고 덧붙인다
-- 3. email_outbox        : 가입·이용권·환불 안내 메일 대기열 (문자 outbox 와 별개)
-- 4. webhook_event 보강  : 공식 봉투 필드(type/version/occurredAt) · 처리 상태 · 재시도
-- 5. legal_billing_record 보강 : 탈퇴 때 **거래 단위**로 5년 보존 (결정 #9 A안)
--
-- 개인정보는 어디에도 넣지 않는다 — 구매자 이름·이메일·전화번호·설문·카드 정보는
-- 수신 단계(lib/billing/sanitize-event.ts)에서 이미 버린다.
-- 정책은 0001_rls.sql, 권한은 0002_app_role.sql.
-- ═══════════════════════════════════════════════════════════════

-- 1. billing_checkout ----------------------------------------------------
CREATE TABLE IF NOT EXISTS billing_checkout (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booth_id uuid NOT NULL REFERENCES booth(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  plan_key text NOT NULL CHECK (plan_key ~ '^[a-z][a-z0-9-]{1,40}$'),
  expected_amount integer NOT NULL CHECK (expected_amount > 0 AND expected_amount <= 100000000),
  currency text NOT NULL DEFAULT 'KRW' CHECK (currency ~ '^[A-Z]{3}$'),
  festival_start date NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL CHECK (period_end > period_start),
  -- URL 로 나간 참조값 원문은 저장하지 않는다. 유출돼도 되돌려 쓸 수 없게 해시만 둔다.
  reference_hash text NOT NULL CHECK (reference_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'opened', 'completed', 'cancelled', 'failed', 'conflict', 'expired', 'refunded')),
  -- 취소 요청(payment.cancel_requested)을 받은 시각. 돈이 돌아갔다는 뜻이 아니다 —
  -- 실제 환불은 payment.refunded 가 와야 확정한다. 화면에는 "환불 확인 중" 으로 보인다.
  refund_requested_at timestamptz,
  -- 완료 웹훅에서 받은 그로블 결제 식별자. 취소·환불 이벤트를 원 결제에 잇는 유일한 키다.
  merchant_uid text CHECK (merchant_uid IS NULL OR length(merchant_uid) BETWEEN 1 AND 200),
  last_event_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS billing_checkout_reference_uq ON billing_checkout (reference_hash);
CREATE UNIQUE INDEX IF NOT EXISTS billing_checkout_merchant_uq ON billing_checkout (merchant_uid)
  WHERE merchant_uid IS NOT NULL;
-- 한 부스에 열려 있는 결제 의도는 하나뿐이다. 이중 결제를 DB 가 막는다.
CREATE UNIQUE INDEX IF NOT EXISTS billing_checkout_open_uq ON billing_checkout (booth_id)
  WHERE status IN ('created', 'opened');
CREATE INDEX IF NOT EXISTS billing_checkout_booth_idx ON billing_checkout (booth_id, created_at DESC);
CREATE INDEX IF NOT EXISTS billing_checkout_expiry_idx ON billing_checkout (status, expires_at);

-- 2. billing_transaction -------------------------------------------------
CREATE TABLE IF NOT EXISTS billing_transaction (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booth_id uuid NOT NULL REFERENCES booth(id) ON DELETE CASCADE,
  checkout_id uuid REFERENCES billing_checkout(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES subscription(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'groble',
  provider_event_id text NOT NULL CHECK (length(provider_event_id) BETWEEN 1 AND 200),
  merchant_uid text NOT NULL CHECK (length(merchant_uid) BETWEEN 1 AND 200),
  kind text NOT NULL CHECK (kind IN ('payment', 'refund')),
  amount integer NOT NULL CHECK (amount >= 0 AND amount <= 100000000),
  currency text NOT NULL DEFAULT 'KRW' CHECK (currency ~ '^[A-Z]{3}$'),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 같은 이벤트가 두 번 들어와도 원장은 한 줄이다.
CREATE UNIQUE INDEX IF NOT EXISTS billing_transaction_event_uq
  ON billing_transaction (provider, provider_event_id);
CREATE INDEX IF NOT EXISTS billing_transaction_booth_idx ON billing_transaction (booth_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS billing_transaction_merchant_idx ON billing_transaction (merchant_uid);

-- 3. email_outbox --------------------------------------------------------
-- 문자 outbox(notification_outbox)는 주문·손님 전화번호에 묶여 있다. 거래성 메일은 따로 둔다.
CREATE TABLE IF NOT EXISTS email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booth_id uuid REFERENCES booth(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  template text NOT NULL CHECK (template ~ '^[a-z][a-z0-9-]{1,60}$'),
  -- 같은 사건에 메일이 두 번 나가지 않게 하는 키. (가입·이용권 활성화·환불)
  dedupe_key text NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 200),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  provider_message_id text CHECK (provider_message_id IS NULL OR length(provider_message_id) <= 200),
  last_error_code text CHECK (last_error_code IS NULL OR last_error_code ~ '^[A-Z][A-Z0-9_]{1,60}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS email_outbox_dedupe_uq ON email_outbox (template, dedupe_key);
CREATE INDEX IF NOT EXISTS email_outbox_pending_idx ON email_outbox (status, next_attempt_at);

-- 4. webhook_event 보강 --------------------------------------------------
-- 지금까지는 payload 를 원본 그대로 넣었다. 앞으로는 정제된 최소 객체만 넣고,
-- 공식 봉투 필드와 처리 상태를 컬럼으로 둔다. (기존 행과 호환되도록 전부 nullable)
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS event_version text;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS occurred_at timestamptz;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS idempotency_key text;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS body_sha256 text;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS body_bytes integer;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz;
ALTER TABLE webhook_event ADD COLUMN IF NOT EXISTS error_code text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'webhook_event_error_code_chk') THEN
    ALTER TABLE webhook_event ADD CONSTRAINT webhook_event_error_code_chk
      CHECK (error_code IS NULL OR error_code ~ '^[A-Z][A-Z0-9_]{1,60}$') NOT VALID;
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS webhook_event_idempotency_uq
  ON webhook_event (provider, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS webhook_event_retry_idx
  ON webhook_event (processed_at, next_attempt_at) WHERE processed_at IS NULL;

-- 5. legal_billing_record 보강 (결정 #9 A안) -----------------------------
-- 부스를 지울 때 subscription 만 복사하면 **얼마를 받았고 얼마를 돌려줬는지**가 사라진다.
-- 거래 단위로 복사할 수 있도록 금액·구분·공급자 식별자·발생 시각을 더한다. 기존 행은 NULL 로 남는다.
ALTER TABLE legal_billing_record ADD COLUMN IF NOT EXISTS kind text;
ALTER TABLE legal_billing_record ADD COLUMN IF NOT EXISTS amount integer;
ALTER TABLE legal_billing_record ADD COLUMN IF NOT EXISTS currency text;
ALTER TABLE legal_billing_record ADD COLUMN IF NOT EXISTS merchant_uid text;
ALTER TABLE legal_billing_record ADD COLUMN IF NOT EXISTS occurred_at timestamptz;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'legal_billing_kind_chk') THEN
    ALTER TABLE legal_billing_record ADD CONSTRAINT legal_billing_kind_chk
      CHECK (kind IS NULL OR kind IN ('payment', 'refund')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'legal_billing_amount_chk') THEN
    ALTER TABLE legal_billing_record ADD CONSTRAINT legal_billing_amount_chk
      CHECK (amount IS NULL OR (amount >= 0 AND amount <= 100000000)) NOT VALID;
  END IF;
END $$;
-- 같은 거래를 두 번 복사하지 않도록 조회용 인덱스만 둔다.
-- UNIQUE 로 걸지 않는다: 이미 돌아간 운영 DB 에 중복 행이 있으면 migration 자체가 실패한다.
-- 중복 방지는 복사 쿼리(lib/withdrawal/service.ts)의 NOT EXISTS 가 맡는다.
CREATE INDEX IF NOT EXISTS legal_billing_txn_idx
  ON legal_billing_record (withdrawal_request_id, provider, provider_ref);
