-- 결제 후 아직 사용하지 않은 이용권의 시작일을 대표 계정이 조정한다.
-- 직접 UPDATE 권한을 열지 않고 검증과 변경을 SECURITY DEFINER 함수 안에 묶는다.
CREATE OR REPLACE FUNCTION change_scheduled_subscription_start(p_start_date date)
RETURNS TABLE(subscription_id uuid, period_start timestamptz, period_end timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_booth uuid := nullif(current_setting('app.booth_id', true), '')::uuid;
  v_account uuid := nullif(current_setting('app.account_id', true), '')::uuid;
  v_sub subscription%ROWTYPE;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF current_setting('app.actor_type', true) <> 'account'
     OR current_setting('app.account_role', true) <> 'owner'
     OR v_booth IS NULL OR v_account IS NULL THEN
    RAISE EXCEPTION '대표 계정만 시작일을 바꿀 수 있습니다.' USING ERRCODE = '42501';
  END IF;
  IF p_start_date < (now() AT TIME ZONE 'Asia/Seoul')::date THEN
    RAISE EXCEPTION '지난 날짜로는 바꿀 수 없습니다.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub FROM subscription
  WHERE booth_id = v_booth ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_sub.status <> 'active' OR v_sub.period_start <= now() THEN
    RAISE EXCEPTION '시작 전 이용권만 날짜를 바꿀 수 있습니다.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM business_day WHERE booth_id = v_booth)
     OR EXISTS (SELECT 1 FROM "order" WHERE booth_id = v_booth) THEN
    RAISE EXCEPTION '영업이나 주문 기록이 있어 시작일을 바꿀 수 없습니다.' USING ERRCODE = 'P0001';
  END IF;

  v_start := p_start_date::timestamp AT TIME ZONE 'Asia/Seoul';
  IF v_start = v_sub.period_start THEN
    RETURN QUERY SELECT v_sub.id, v_sub.period_start, v_sub.period_end;
    RETURN;
  END IF;
  v_end := v_start + (v_sub.period_end - v_sub.period_start);

  UPDATE subscription SET period_start = v_start, period_end = v_end, updated_at = now()
  WHERE id = v_sub.id;
  UPDATE billing_checkout SET period_start = v_start, period_end = v_end, festival_start = p_start_date, updated_at = now()
  WHERE booth_id = v_booth AND status = 'completed' AND merchant_uid = v_sub.provider_ref;
  INSERT INTO audit_log (booth_id, actor_type, actor_id, action, target_type, target_id, before, after, reason)
  VALUES (v_booth, 'account', v_account, 'subscription.changed', 'subscription', v_sub.id,
    jsonb_build_object('periodStart', v_sub.period_start, 'periodEnd', v_sub.period_end),
    jsonb_build_object('periodStart', v_start, 'periodEnd', v_end), '대표 계정이 시작일 변경');

  RETURN QUERY SELECT v_sub.id, v_start, v_end;
END;
$$;

REVOKE ALL ON FUNCTION change_scheduled_subscription_start(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION change_scheduled_subscription_start(date) TO boothbell_app;
