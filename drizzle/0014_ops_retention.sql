-- ═══════════════════════════════════════════════════════════════
-- 운영 원장 · 보존 기한 파기 (2026-09-15 · 운영 검증 C · 결정 O2 · O3 기본안)
--
-- 1. ops_job_run   : cron 실행마다 시작·끝·처리 건수·오류 코드. 개인정보·원문 오류 메시지 없음
-- 2. ops_alert     : 경보 한 건. 심각도·코드·잡·건수만. 전달 시각·전달 실패 코드와 중복 억제 키
-- 3. booth_retention: 구독 만료 +60일 통지 → +90일 운영 데이터 파기 상태기 (11-legal-privacy §4.1 · §4.3)
-- 4. 앱 역할이 지울 수 없는 세 곳의 좁은 파기 함수 — 기한은 함수 안에 고정, system 문맥만, 한 번에 최대 5000행
--      purge_expired_audit_log        : 감사 로그 1년 (불변 트리거는 이 함수 안에서만 우회)
--      purge_expired_admin_sessions   : 만료·폐기 +30일 관리자 세션
--      purge_finished_notification_outbox : 끝난(sent·failed·skipped) 문자 outbox +90일
--
-- 정책은 0001_rls.sql, 실행 권한은 0002_app_role.sql. 대상 ID 는 밖에서 받지 않는다 (설계 §7-4).
-- ═══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS ops_job_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job text NOT NULL CHECK (job ~ '^[a-z][a-z0-9-]{1,40}$'),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'failed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  processed integer NOT NULL DEFAULT 0 CHECK (processed >= 0),
  error_code text CHECK (error_code IS NULL OR error_code ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  details jsonb
);
CREATE INDEX IF NOT EXISTS ops_job_run_job_idx ON ops_job_run (job, started_at DESC);

CREATE TABLE IF NOT EXISTS ops_alert (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  severity text NOT NULL CHECK (severity IN ('critical', 'high', 'normal')),
  code text NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9_]{1,60}$'),
  job text NOT NULL CHECK (job ~ '^[a-z][a-z0-9-]{1,40}$'),
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  run_id uuid,
  dedupe_key text NOT NULL,
  suppressed boolean NOT NULL DEFAULT false,
  delivered_at timestamptz,
  delivery_error text CHECK (delivery_error IS NULL OR delivery_error ~ '^[A-Z][A-Z0-9_]{1,60}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_alert_dedupe_idx ON ops_alert (dedupe_key, created_at DESC);

CREATE TABLE IF NOT EXISTS booth_retention (
  booth_id uuid PRIMARY KEY REFERENCES booth(id) ON DELETE CASCADE,
  expired_at timestamptz NOT NULL,
  notice_due_at timestamptz NOT NULL,
  notice_sent_at timestamptz,
  purge_due_at timestamptz NOT NULL,
  purged_at timestamptz,
  status text NOT NULL DEFAULT 'waiting_notice'
    CHECK (status IN ('waiting_notice', 'notice_sent', 'blocked_storage', 'purged')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION purge_expired_audit_log(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE deleted integer;
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'system retention context required';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 THEN
    RAISE EXCEPTION 'retention batch must be 1 to 5000';
  END IF;
  PERFORM set_config('app.audit_redaction', 'on', true);
  DELETE FROM audit_log WHERE id IN (
    SELECT id FROM audit_log WHERE created_at < now() - interval '1 year' ORDER BY created_at LIMIT p_limit
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  PERFORM set_config('app.audit_redaction', '', true);
  RETURN deleted;
END $$;
REVOKE ALL ON FUNCTION purge_expired_audit_log(integer) FROM PUBLIC;

CREATE OR REPLACE FUNCTION purge_expired_admin_sessions(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE deleted integer;
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'system retention context required';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 THEN
    RAISE EXCEPTION 'retention batch must be 1 to 5000';
  END IF;
  DELETE FROM admin_session WHERE id IN (
    SELECT id FROM admin_session
    WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < now() - interval '30 days'
    ORDER BY created_at LIMIT p_limit
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END $$;
REVOKE ALL ON FUNCTION purge_expired_admin_sessions(integer) FROM PUBLIC;

CREATE OR REPLACE FUNCTION purge_finished_notification_outbox(p_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE deleted integer;
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'system' THEN
    RAISE EXCEPTION 'system retention context required';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 THEN
    RAISE EXCEPTION 'retention batch must be 1 to 5000';
  END IF;
  -- pending·processing 은 기한과 무관하게 남긴다
  DELETE FROM notification_outbox WHERE id IN (
    SELECT id FROM notification_outbox
    WHERE status IN ('sent', 'failed', 'skipped')
      AND COALESCE(sent_at, claimed_at, created_at) < now() - interval '90 days'
    ORDER BY created_at LIMIT p_limit
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END $$;
REVOKE ALL ON FUNCTION purge_finished_notification_outbox(integer) FROM PUBLIC;

-- 5. 관리자 연락처 공개도 파기 기한과 같은 기준으로 막는다 (구조 검토 F-7a)
--    이전: 마감 안 한 영업일이면 주문일이 7일을 넘어도 공개됐다 (closed_at IS NULL OR phone_purge_at > now).
--    이후: purge-phones 와 같은 COALESCE(phone_purge_at, 주문 +7일) — 파기 잡이 하루 늦어도 공개되지 않는다.
CREATE OR REPLACE FUNCTION admin_reveal_contact(p_session uuid,p_booth uuid,p_order uuid,p_reason text,p_ip text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor uuid; encrypted text; reason text;
BEGIN
  actor:=require_live_admin(p_session); reason:=clean_admin_reason(p_reason);
  SELECT o.phone_enc INTO encrypted FROM "order" o JOIN business_day d ON d.booth_id=o.booth_id AND d.service_date=o.service_date
    WHERE o.booth_id=p_booth AND o.id=p_order
      AND COALESCE(d.phone_purge_at, o.created_at + interval '7 days') > clock_timestamp();
  IF encrypted IS NULL THEN RAISE EXCEPTION 'contact unavailable'; END IF;
  INSERT INTO audit_log(booth_id,actor_type,actor_id,action,target_type,target_id,reason,ip)
    VALUES(p_booth,'superadmin',actor,'admin.contact_revealed','order',p_order,reason,left(p_ip,100));
  RETURN encrypted;
END $$;
REVOKE ALL ON FUNCTION admin_reveal_contact(uuid,uuid,uuid,text,text) FROM PUBLIC;
