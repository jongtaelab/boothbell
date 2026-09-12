-- 같은 부스 내부 최소권한 보강.
-- 0001_rls.sql의 최종 정책과 함께 적용한다.

-- account의 protected field는 RLS의 행 검사만으로 이전 값을 비교할 수 없으므로
-- trigger로 역할 상승·인증/탈퇴 필드 우회를 막는다.
CREATE OR REPLACE FUNCTION guard_account_protected_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.booth_id IS DISTINCT FROM OLD.booth_id THEN
    RAISE EXCEPTION 'account identity fields are immutable';
  END IF;

  IF app_actor() = 'account' THEN
    IF NEW.password_hash IS DISTINCT FROM OLD.password_hash
       OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
       OR NEW.last_login_at IS DISTINCT FROM OLD.last_login_at THEN
      RAISE EXCEPTION 'account authentication fields require system context';
    END IF;

    IF app_account_role() <> 'owner' AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'staff cannot change account roles';
    END IF;

    -- owner라도 자기 역할을 직접 내릴 수 없고, 다른 팀원에게는 역할 외 필드를
    -- 바꿀 수 없다. 서비스의 마지막-owner 검사만 믿지 않고 DB에서도 막는다.
    IF OLD.id = app_account() AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'accounts cannot change their own role';
    END IF;
    IF OLD.id <> app_account() AND (
      NEW.email IS DISTINCT FROM OLD.email OR NEW.name IS DISTINCT FROM OLD.name
      OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
      OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
      OR NEW.last_login_at IS DISTINCT FROM OLD.last_login_at
      OR NEW.deletion_requested_at IS DISTINCT FROM OLD.deletion_requested_at
      OR NEW.deletion_scheduled_at IS DISTINCT FROM OLD.deletion_scheduled_at
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    ) THEN
      RAISE EXCEPTION 'owners may only change another account role';
    END IF;

    IF (
      NEW.deletion_requested_at IS DISTINCT FROM OLD.deletion_requested_at
      OR NEW.deletion_scheduled_at IS DISTINCT FROM OLD.deletion_scheduled_at
    ) AND current_setting('app.account_withdrawal', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'account deletion fields require withdrawal context';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS account_protected_update ON "account";
CREATE TRIGGER account_protected_update
  BEFORE UPDATE ON "account"
  FOR EACH ROW EXECUTE FUNCTION guard_account_protected_update();

REVOKE ALL ON FUNCTION guard_account_protected_update() FROM PUBLIC;

CREATE OR REPLACE FUNCTION guard_account_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE owner_count integer;
BEGIN
  IF app_actor() = 'account' THEN
    IF OLD.id = app_account() THEN
      RAISE EXCEPTION 'accounts cannot delete themselves through team management';
    END IF;
    IF OLD.role = 'owner' THEN
      SELECT count(*) INTO owner_count FROM "account"
        WHERE booth_id = OLD.booth_id AND role = 'owner';
      IF owner_count <= 1 THEN
        RAISE EXCEPTION 'at least one owner must remain';
      END IF;
    END IF;
  END IF;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS account_protected_delete ON "account";
CREATE TRIGGER account_protected_delete BEFORE DELETE ON "account"
  FOR EACH ROW EXECUTE FUNCTION guard_account_delete();
REVOKE ALL ON FUNCTION guard_account_delete() FROM PUBLIC;

-- 주문의 소유·가격·개인정보는 생성 뒤 운영자가 바꿀 수 없다. 운영자는 상태와
-- 그 상태 전이에 딸린 결제/환불 시각·금액만 서비스 경로로 갱신한다.
CREATE OR REPLACE FUNCTION guard_order_protected_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF app_actor() = 'account' AND (
    NEW.id IS DISTINCT FROM OLD.id OR NEW.booth_id IS DISTINCT FROM OLD.booth_id
    OR NEW.kiosk_id IS DISTINCT FROM OLD.kiosk_id OR NEW.service_date IS DISTINCT FROM OLD.service_date
    OR NEW.queue_number IS DISTINCT FROM OLD.queue_number OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
    OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR NEW.payer_memo IS DISTINCT FROM OLD.payer_memo
    OR NEW.phone_enc IS DISTINCT FROM OLD.phone_enc OR NEW.notify_consent IS DISTINCT FROM OLD.notify_consent
    OR NEW.notify_status IS DISTINCT FROM OLD.notify_status OR NEW.notify_error IS DISTINCT FROM OLD.notify_error
    OR NEW.notified_at IS DISTINCT FROM OLD.notified_at OR NEW.created_at IS DISTINCT FROM OLD.created_at
  ) THEN
    RAISE EXCEPTION 'order protected fields are immutable for account actors';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS order_protected_update ON "order";
CREATE TRIGGER order_protected_update BEFORE UPDATE ON "order"
  FOR EACH ROW EXECUTE FUNCTION guard_order_protected_update();
REVOKE ALL ON FUNCTION guard_order_protected_update() FROM PUBLIC;

CREATE OR REPLACE FUNCTION guard_business_day_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF app_actor() = 'account' AND (
    NEW.id IS DISTINCT FROM OLD.id OR NEW.booth_id IS DISTINCT FROM OLD.booth_id
    OR NEW.service_date IS DISTINCT FROM OLD.service_date OR NEW.opened_at IS DISTINCT FROM OLD.opened_at
    OR NEW.opened_by IS DISTINCT FROM OLD.opened_by OR NEW.opening_cash IS DISTINCT FROM OLD.opening_cash
    OR (OLD.closed_at IS NOT NULL AND NOT (
      NEW.closed_at IS NULL AND NEW.closed_by IS NULL AND NEW.counted_cash IS NULL
      AND NEW.expected_cash IS NULL AND NEW.cash_note IS NULL AND NEW.phone_purge_at IS NULL
    ))
  ) THEN
    RAISE EXCEPTION 'business day identity and closed records are immutable';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS business_day_protected_update ON "business_day";
CREATE TRIGGER business_day_protected_update BEFORE UPDATE ON "business_day"
  FOR EACH ROW EXECUTE FUNCTION guard_business_day_update();
REVOKE ALL ON FUNCTION guard_business_day_update() FROM PUBLIC;
