-- ═══════════════════════════════════════════════════════════════
-- 정의자 함수·세션 폐기 경화 (2026-09-15 · W9-6 · W9-7 · W9-12 · G-7 · G-10)
--
-- 1. redact_withdrawal_audit 의 search_path 에 pg_temp 를 마지막으로 고정한다.
--    SECURITY DEFINER 함수가 search_path 에 pg_temp 를 명시하지 않으면 pg_temp 가 맨 앞에 검색되어
--    호출자가 만든 임시 테이블이 public 테이블을 가릴 수 있다. (0004 는 고치지 않고 여기서 ALTER)
--    ※ TEMP 권한 회수(REVOKE TEMP ON DATABASE)는 하지 않는다 — 앱 역할만 따로 뺄 수 없고(PUBLIC 기본 권한)
--      PUBLIC 에서 빼면 Supabase 내부 역할에 영향을 줄 수 있다. 모든 정의자 함수의 pg_temp 고정을
--      tests/rls-hardening.test.ts 가 검사하는 것으로 대신한다.
-- 2. set_kiosk_order_contact 가 문맥이 없거나(NULL) 암호문이 NULL 일 때 통과하던 것을 막는다.
--    `<>` 는 NULL 과 비교하면 NULL(거짓 아님)이라 IF 를 건너뛰었다.
-- 3. 폐기한 세션(session · admin_session)을 되살리지 못한다. 한 번 채운 revoked_at 은 바뀌지 않는다.
-- ═══════════════════════════════════════════════════════════════

ALTER FUNCTION redact_withdrawal_audit(uuid, uuid, boolean) SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION set_kiosk_order_contact(p_order_id uuid, p_phone_enc text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE updated_count integer;
BEGIN
  IF current_setting('app.actor_type', true) IS DISTINCT FROM 'kiosk'
     OR current_setting('app.kiosk_mode', true) IS DISTINCT FROM 'order' THEN
    RAISE EXCEPTION 'kiosk order context required';
  END IF;
  IF p_order_id IS NULL OR p_phone_enc IS NULL OR char_length(p_phone_enc) NOT BETWEEN 40 AND 512 THEN
    RAISE EXCEPTION 'invalid encrypted contact';
  END IF;

  UPDATE "order"
     SET phone_enc = p_phone_enc,
         notify_consent = true,
         notify_status = 'pending'
   WHERE id = p_order_id
     AND booth_id::text = current_setting('app.booth_id', true)
     AND kiosk_id::text = current_setting('app.kiosk_id', true)
     AND status = 'PENDING'
     AND phone_enc IS NULL;
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END;
$$;
REVOKE ALL ON FUNCTION set_kiosk_order_contact(uuid, text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION guard_revocation_irreversible() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'revoked sessions cannot be restored';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION guard_revocation_irreversible() FROM PUBLIC;

DROP TRIGGER IF EXISTS session_revocation_irreversible ON "session";
CREATE TRIGGER session_revocation_irreversible BEFORE UPDATE OF revoked_at ON "session"
  FOR EACH ROW EXECUTE FUNCTION guard_revocation_irreversible();
DROP TRIGGER IF EXISTS admin_session_revocation_irreversible ON admin_session;
CREATE TRIGGER admin_session_revocation_irreversible BEFORE UPDATE OF revoked_at ON admin_session
  FOR EACH ROW EXECUTE FUNCTION guard_revocation_irreversible();
