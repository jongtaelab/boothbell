-- 기기 페어링 실패 횟수와 최초 연결 시각.
-- 코드당 5회 실패 폐기와 B5 연결 상태 표시에 사용한다.
ALTER TABLE "kiosk" ADD COLUMN IF NOT EXISTS "pairing_attempts" integer NOT NULL DEFAULT 0;
ALTER TABLE "kiosk" ADD COLUMN IF NOT EXISTS "paired_at" timestamptz;

-- K3에서 손님이 주문 뒤 알림 동의를 선택할 수 있게 한다.
-- 앱 역할에 order UPDATE 전체를 열지 않고, 현재 order 키오스크가 만든 주문의
-- 전화번호 관련 열만 바꾸는 좁은 함수를 제공한다.
CREATE OR REPLACE FUNCTION set_kiosk_order_contact(p_order_id uuid, p_phone_enc text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE updated_count integer;
BEGIN
  IF current_setting('app.actor_type', true) <> 'kiosk'
     OR current_setting('app.kiosk_mode', true) <> 'order' THEN
    RAISE EXCEPTION 'kiosk order context required';
  END IF;
  IF char_length(p_phone_enc) NOT BETWEEN 40 AND 512 THEN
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
GRANT EXECUTE ON FUNCTION set_kiosk_order_contact(uuid, text) TO boothbell_app;
