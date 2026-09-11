-- 회원 탈퇴: 7일 유예, 직접 복구, 멱등 삭제 원장
DO $$ BEGIN
  ALTER TYPE booth_status ADD VALUE IF NOT EXISTS 'deleting';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE withdrawal_scope AS ENUM ('account', 'booth'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE withdrawal_mode AS ENUM ('grace', 'immediate'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE withdrawal_status AS ENUM ('pending', 'cancelled', 'processing', 'completed', 'failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE account ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;
ALTER TABLE account ADD COLUMN IF NOT EXISTS deletion_scheduled_at timestamptz;

CREATE TABLE IF NOT EXISTS withdrawal_request (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope withdrawal_scope NOT NULL,
  mode withdrawal_mode NOT NULL,
  status withdrawal_status NOT NULL DEFAULT 'pending',
  account_id uuid NOT NULL,
  booth_id uuid NOT NULL,
  previous_booth_status text,
  purge_at timestamptz NOT NULL,
  recovery_token_hash text,
  idempotency_key text NOT NULL UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  last_error_code text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_recovery_token_uq ON withdrawal_request(recovery_token_hash);
CREATE INDEX IF NOT EXISTS withdrawal_due_idx ON withdrawal_request(status, purge_at);
CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_active_account_uq ON withdrawal_request(account_id)
  WHERE status IN ('pending', 'processing', 'failed');
CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_active_booth_uq ON withdrawal_request(booth_id)
  WHERE scope = 'booth' AND status IN ('pending', 'processing', 'failed');

CREATE TABLE IF NOT EXISTS legal_billing_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_request_id uuid NOT NULL,
  provider text NOT NULL,
  provider_ref text NOT NULL,
  plan text NOT NULL,
  status text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  retention_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(withdrawal_request_id, provider, provider_ref)
);
CREATE INDEX IF NOT EXISTS legal_billing_retention_idx ON legal_billing_record(retention_until);

-- 일반 경로의 감사 로그 불변성은 유지하면서 탈퇴 처리만 개인정보를 NULL 처리한다.
CREATE OR REPLACE FUNCTION redact_withdrawal_audit(p_account uuid, p_booth uuid, p_whole_booth boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'system' OR NOT EXISTS (
    SELECT 1 FROM withdrawal_request
    WHERE status = 'processing' AND account_id = p_account AND booth_id = p_booth
      AND scope = CASE WHEN p_whole_booth THEN 'booth'::withdrawal_scope ELSE 'account'::withdrawal_scope END
  ) THEN
    RAISE EXCEPTION '탈퇴 처리 중인 system만 감사 로그를 비식별화할 수 있습니다.';
  END IF;
  PERFORM set_config('app.audit_redaction', 'on', true);
  UPDATE audit_log SET
    actor_id = CASE WHEN actor_id = p_account OR p_whole_booth THEN NULL ELSE actor_id END,
    target_id = NULL, before = NULL, after = NULL, reason = NULL, ip = NULL, user_agent = NULL
  WHERE (actor_id = p_account OR (p_whole_booth AND booth_id = p_booth));
  PERFORM set_config('app.audit_redaction', '', true);
END $$;
REVOKE ALL ON FUNCTION redact_withdrawal_audit(uuid, uuid, boolean) FROM PUBLIC;
