-- ═══════════════════════════════════════════════════════════════
-- 부스 격리 정책 (RLS)
-- 출처: docs/05-data-model.md §7 · docs/04-tenancy-security.md §3.2
--
-- 애플리케이션 코드에서 booth_id 조건을 한 번만 빠뜨려도 데이터가 샌다.
-- 사람은 반드시 실수하므로, DB 가 거부하도록 만든다.
--
-- 세션 컨텍스트는 lib/db/tx.ts 가 SET LOCAL 로 넣는다.
--   app.actor_type : account | kiosk | superadmin | system
--   app.booth_id   : uuid
--   app.kiosk_mode : order | display  (키오스크일 때만)
-- ═══════════════════════════════════════════════════════════════

-- 헬퍼 : 컨텍스트 읽기 ---------------------------------------------------
CREATE OR REPLACE FUNCTION app_actor() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT current_setting('app.actor_type', true) $$;

CREATE OR REPLACE FUNCTION app_booth() RETURNS uuid
  LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.booth_id', true), '')::uuid
  $$;

CREATE OR REPLACE FUNCTION app_kiosk_mode() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT current_setting('app.kiosk_mode', true) $$;

CREATE OR REPLACE FUNCTION app_kiosk() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.kiosk_id', true), '')::uuid $$;

CREATE OR REPLACE FUNCTION app_account() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.account_id', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION app_account_role() RETURNS text
  LANGUAGE sql STABLE AS $$ SELECT current_setting('app.account_role', true) $$;

-- 내 부스인가 : 모든 정책의 공통 조건
CREATE OR REPLACE FUNCTION is_my_booth(row_booth uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT app_booth() IS NOT NULL AND row_booth = app_booth()
  $$;

-- ── booth ───────────────────────────────────────────────────────────────
ALTER TABLE "booth" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "booth" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS booth_account ON "booth";
DROP POLICY IF EXISTS booth_account_read ON "booth";
CREATE POLICY booth_account_read ON "booth" FOR SELECT
  USING (app_actor() = 'account' AND id = app_booth());
DROP POLICY IF EXISTS booth_owner_update ON "booth";
CREATE POLICY booth_owner_update ON "booth" FOR UPDATE
  USING (app_actor() = 'account' AND id = app_booth())
  WITH CHECK (app_actor() = 'account' AND app_account_role() = 'owner' AND id = app_booth());
DROP POLICY IF EXISTS booth_owner_delete ON "booth";
CREATE POLICY booth_owner_delete ON "booth" FOR DELETE
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND id = app_booth());

-- 키오스크는 자기 부스의 표시용 정보만 읽는다 (계좌번호는 컬럼 권한으로 따로 막는다)
DROP POLICY IF EXISTS booth_kiosk_read ON "booth";
CREATE POLICY booth_kiosk_read ON "booth" FOR SELECT
  USING (app_actor() = 'kiosk' AND id = app_booth());

DROP POLICY IF EXISTS booth_superadmin_read ON "booth";
CREATE POLICY booth_superadmin_read ON "booth" FOR SELECT
  USING (app_actor() = 'superadmin');

DROP POLICY IF EXISTS booth_system ON "booth";
CREATE POLICY booth_system ON "booth" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── account ─────────────────────────────────────────────────────────────
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "account" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_self ON "account";
DROP POLICY IF EXISTS account_booth_read ON "account";
CREATE POLICY account_booth_read ON "account" FOR SELECT
  USING (app_actor() = 'account' AND is_my_booth(booth_id))
;
DROP POLICY IF EXISTS account_self_update ON "account";
CREATE POLICY account_self_update ON "account" FOR UPDATE
  USING (app_actor() = 'account' AND id = app_account() AND is_my_booth(booth_id))
  WITH CHECK (
    app_actor() = 'account' AND id = app_account() AND is_my_booth(booth_id)
    AND role::text = app_account_role()
  );
DROP POLICY IF EXISTS account_owner_manage ON "account";
DROP POLICY IF EXISTS account_owner_update ON "account";
CREATE POLICY account_owner_update ON "account" FOR UPDATE
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id))
  WITH CHECK (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS account_owner_delete ON "account";
CREATE POLICY account_owner_delete ON "account" FOR DELETE
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));

-- 슈퍼어드민은 계정의 존재만 본다. 비밀번호 해시 변경 경로는 만들지 않는다.
DROP POLICY IF EXISTS account_superadmin_read ON "account";
CREATE POLICY account_superadmin_read ON "account" FOR SELECT
  USING (app_actor() = 'superadmin');

DROP POLICY IF EXISTS account_system ON "account";
CREATE POLICY account_system ON "account" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── session : 로그인 세션 (2026.09.10) ──────────────────────────────────
-- ★ account 에게 FOR ALL 을 주지 않는다. 주면 staff 가 자기 부스에 세션 행을
--   INSERT(토큰을 자기가 정해서) 하거나 기존 세션의 account_id 를 owner 로
--   UPDATE 해서 **owner 로 로그인된 상태가 된다.**
--   account 는 보고(기기 목록) 끊기(로그아웃)만 한다. 만드는 건 로그인(system)뿐.
--   UPDATE 가능한 컬럼은 0002_app_role.sql 이 revoked_at · last_seen_at 으로 좁힌다.
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "session" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS session_account_select ON "session";
CREATE POLICY session_account_select ON "session" FOR SELECT
  USING (
    app_actor() = 'account' AND is_my_booth(booth_id)
    AND (account_id = app_account() OR app_account_role() = 'owner')
  );
DROP POLICY IF EXISTS session_account_update ON "session";
CREATE POLICY session_account_update ON "session" FOR UPDATE
  USING (
    app_actor() = 'account' AND is_my_booth(booth_id)
    AND (account_id = app_account() OR app_account_role() = 'owner')
  )
  WITH CHECK (
    app_actor() = 'account' AND is_my_booth(booth_id)
    AND (account_id = app_account() OR app_account_role() = 'owner')
  );
-- 로그인·세션·이메일 인증은 부스를 모르는 채 시작한다 → lib/auth/system.ts 허용 목록만
DROP POLICY IF EXISTS session_system ON "session";
CREATE POLICY session_system ON "session" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── password_reset : system 만 (2026.09.10) ─────────────────────────────
-- account·kiosk·superadmin 은 0행. 재설정 토큰은 누구의 화면에도 나오지 않는다.
ALTER TABLE "password_reset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "password_reset" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pwreset_system ON "password_reset";
CREATE POLICY pwreset_system ON "password_reset" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');
DROP POLICY IF EXISTS pwreset_account_delete ON "password_reset";
CREATE POLICY pwreset_account_delete ON "password_reset" FOR DELETE
  USING (app_actor() = 'account' AND account_id = app_account() AND is_my_booth(booth_id));
DROP POLICY IF EXISTS pwreset_owner_delete ON "password_reset";

-- ── email_verification : 제한된 인증 system 경로만 ─────────────────────
ALTER TABLE "email_verification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "email_verification" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_verify_system ON "email_verification";
CREATE POLICY email_verify_system ON "email_verification" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── team_invite : owner 관리 · 가입 전 token 확인은 제한 system 경로 ───
ALTER TABLE "team_invite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "team_invite" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS team_invite_owner ON "team_invite";
DROP POLICY IF EXISTS team_invite_owner_read ON "team_invite";
CREATE POLICY team_invite_owner_read ON "team_invite" FOR SELECT
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS team_invite_owner_insert ON "team_invite";
CREATE POLICY team_invite_owner_insert ON "team_invite" FOR INSERT
  WITH CHECK (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS team_invite_owner_delete ON "team_invite";
CREATE POLICY team_invite_owner_delete ON "team_invite" FOR DELETE
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS team_invite_system ON "team_invite";
CREATE POLICY team_invite_system ON "team_invite" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');
DROP POLICY IF EXISTS team_invite_superadmin_read ON "team_invite";
CREATE POLICY team_invite_superadmin_read ON "team_invite" FOR SELECT
  USING (app_actor() = 'superadmin');

-- ── subscription ────────────────────────────────────────────────────────
ALTER TABLE "subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscription" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sub_account_read ON "subscription";
CREATE POLICY sub_account_read ON "subscription" FOR SELECT
  USING (app_actor() = 'account' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS sub_superadmin_read ON "subscription";
CREATE POLICY sub_superadmin_read ON "subscription" FOR SELECT
  USING (app_actor() = 'superadmin');
-- 구독 변경은 웹훅(system)만 한다. 사람이 손으로 바꾸지 않는다.
DROP POLICY IF EXISTS sub_system ON "subscription";
CREATE POLICY sub_system ON "subscription" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── kiosk ───────────────────────────────────────────────────────────────
ALTER TABLE "kiosk" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kiosk" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS kiosk_account ON "kiosk";
DROP POLICY IF EXISTS kiosk_owner_read ON "kiosk";
CREATE POLICY kiosk_owner_read ON "kiosk" FOR SELECT
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS kiosk_owner_insert ON "kiosk";
CREATE POLICY kiosk_owner_insert ON "kiosk" FOR INSERT
  WITH CHECK (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS kiosk_owner_update ON "kiosk";
CREATE POLICY kiosk_owner_update ON "kiosk" FOR UPDATE
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id))
  WITH CHECK (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS kiosk_self_read ON "kiosk";
CREATE POLICY kiosk_self_read ON "kiosk" FOR SELECT
  USING (app_actor() = 'kiosk' AND id = app_kiosk() AND is_my_booth(booth_id));
DROP POLICY IF EXISTS kiosk_superadmin_read ON "kiosk";
CREATE POLICY kiosk_superadmin_read ON "kiosk" FOR SELECT
  USING (app_actor() = 'superadmin');
DROP POLICY IF EXISTS kiosk_system ON "kiosk";
CREATE POLICY kiosk_system ON "kiosk" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── menu_item ───────────────────────────────────────────────────────────
ALTER TABLE "menu_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "menu_item" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menu_account ON "menu_item";
DROP POLICY IF EXISTS menu_account_read ON "menu_item";
DROP POLICY IF EXISTS menu_account_insert ON "menu_item";
DROP POLICY IF EXISTS menu_account_update ON "menu_item";
DROP POLICY IF EXISTS menu_owner_delete ON "menu_item";
CREATE POLICY menu_account_read ON "menu_item" FOR SELECT
  USING (app_actor() = 'account' AND is_my_booth(booth_id));
CREATE POLICY menu_account_insert ON "menu_item" FOR INSERT
  WITH CHECK (app_actor() = 'account' AND is_my_booth(booth_id) AND is_active = true);
CREATE POLICY menu_account_update ON "menu_item" FOR UPDATE
  USING (
    app_actor() = 'account' AND is_my_booth(booth_id)
    AND (app_account_role() = 'owner' OR is_active = true)
  )
  WITH CHECK (
    app_actor() = 'account' AND is_my_booth(booth_id)
    AND (app_account_role() = 'owner' OR is_active = true)
  );
CREATE POLICY menu_owner_delete ON "menu_item" FOR DELETE
  USING (app_actor() = 'account' AND app_account_role() = 'owner' AND is_my_booth(booth_id));
-- 주문용 키오스크는 판매중 메뉴만 읽는다
DROP POLICY IF EXISTS menu_kiosk_read ON "menu_item";
CREATE POLICY menu_kiosk_read ON "menu_item" FOR SELECT
  USING (
    app_actor() = 'kiosk' AND app_kiosk_mode() = 'order'
    AND is_my_booth(booth_id) AND is_active = true
  );
DROP POLICY IF EXISTS menu_superadmin_read ON "menu_item";
CREATE POLICY menu_superadmin_read ON "menu_item" FOR SELECT
  USING (app_actor() = 'superadmin');

-- ── order ───────────────────────────────────────────────────────────────
-- 전화번호(phone_enc)는 account 만 본다. kiosk·superadmin 은 불가.
-- RLS 는 행 단위라 컬럼은 API 에서 거른다. 마감 후 7일(business_day.phone_purge_at)에 지운다.
ALTER TABLE "order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_account ON "order";
DROP POLICY IF EXISTS order_account_read ON "order";
CREATE POLICY order_account_read ON "order" FOR SELECT
  USING (app_actor() = 'account' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS order_account_update ON "order";
CREATE POLICY order_account_update ON "order" FOR UPDATE
  USING (app_actor() = 'account' AND is_my_booth(booth_id))
  WITH CHECK (app_actor() = 'account' AND is_my_booth(booth_id));

-- 주문용 키오스크: 생성만. 목록 조회는 불가 (남의 주문을 보면 안 된다)
DROP POLICY IF EXISTS order_kiosk_insert ON "order";
CREATE POLICY order_kiosk_insert ON "order" FOR INSERT
  WITH CHECK (
    app_actor() = 'kiosk' AND app_kiosk_mode() = 'order' AND is_my_booth(booth_id)
    AND kiosk_id = app_kiosk()
    AND status = 'PENDING' AND cash_received IS NULL AND change_amount IS NULL
    AND refund_amount IS NULL AND refund_done = false AND cancel_reason IS NULL
    AND cancelled_at IS NULL AND called_at IS NULL AND phone_enc IS NULL
    AND notify_consent = false AND notify_status = 'none'
    AND EXISTS (SELECT 1 FROM booth b WHERE b.id = booth_id AND b.status <> 'deleting')
  );
-- 방금 만든 자기 주문의 대기번호만 되읽는다
DROP POLICY IF EXISTS order_kiosk_read_own ON "order";
CREATE POLICY order_kiosk_read_own ON "order" FOR SELECT
  USING (
    app_actor() = 'kiosk' AND app_kiosk_mode() = 'order'
    AND is_my_booth(booth_id)
    AND kiosk_id::text = current_setting('app.kiosk_id', true)
  );
-- 호출 디스플레이: 호출 대상만 읽기 (PENDING·CANCELLED 는 보이지 않는다)
DROP POLICY IF EXISTS order_kiosk_display ON "order";
CREATE POLICY order_kiosk_display ON "order" FOR SELECT
  USING (
    app_actor() = 'kiosk' AND app_kiosk_mode() = 'display'
    AND is_my_booth(booth_id)
    AND status IN ('PAID','PREPARING','COMPLETED')
  );
DROP POLICY IF EXISTS order_superadmin_read ON "order";
CREATE POLICY order_superadmin_read ON "order" FOR SELECT
  USING (app_actor() = 'superadmin');
DROP POLICY IF EXISTS order_system ON "order";
CREATE POLICY order_system ON "order" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── order_item ──────────────────────────────────────────────────────────
ALTER TABLE "order_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_item" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_item_account ON "order_item";
CREATE POLICY order_item_account ON "order_item" FOR SELECT
  USING (app_actor() = 'account' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS order_item_kiosk_insert ON "order_item";
CREATE POLICY order_item_kiosk_insert ON "order_item" FOR INSERT
  WITH CHECK (
    app_actor() = 'kiosk' AND app_kiosk_mode() = 'order' AND is_my_booth(booth_id)
    AND EXISTS (
      SELECT 1 FROM "order" o
      WHERE o.id = "order_item".order_id
        AND o.booth_id = "order_item".booth_id
        AND o.kiosk_id = app_kiosk()
    )
  );
DROP POLICY IF EXISTS order_item_superadmin_read ON "order_item";
CREATE POLICY order_item_superadmin_read ON "order_item" FOR SELECT
  USING (app_actor() = 'superadmin');
-- 정합성 감시(/api/cron/integrity)가 금액 불일치·고아 항목·부스 불일치(2·3·5번 검사)를 읽는다.
-- 이 정책이 없으면 system 에게 order_item 이 0행으로 보여 격리 경보가 영원히 울리지 않는다 (2026-09-14 발견).
-- 읽기만 준다. 쓰기는 키오스크 주문 경로 하나뿐이다.
DROP POLICY IF EXISTS order_item_system_read ON "order_item";
CREATE POLICY order_item_system_read ON "order_item" FOR SELECT
  USING (app_actor() = 'system');

-- ── business_day : 영업 시작 · 마감 · 시재 ───────────────────────────────
ALTER TABLE "business_day" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business_day" FORCE  ROW LEVEL SECURITY;

-- staff·owner 모두 영업 시작·마감·시재 입력을 한다 (역할 구분은 API 에서)
DROP POLICY IF EXISTS business_day_account ON "business_day";
DROP POLICY IF EXISTS business_day_account_read ON "business_day";
CREATE POLICY business_day_account_read ON "business_day" FOR SELECT
  USING (app_actor() = 'account' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS business_day_account_insert ON "business_day";
CREATE POLICY business_day_account_insert ON "business_day" FOR INSERT
  WITH CHECK (app_actor() = 'account' AND is_my_booth(booth_id) AND opened_by = app_account() AND closed_at IS NULL);
DROP POLICY IF EXISTS business_day_account_update ON "business_day";
CREATE POLICY business_day_account_update ON "business_day" FOR UPDATE
  USING (app_actor() = 'account' AND is_my_booth(booth_id))
  WITH CHECK (app_actor() = 'account' AND is_my_booth(booth_id));
-- 키오스크는 열려 있는지만 확인한다 (주문·호출 모드 모두). 시재는 컬럼 권한으로 API 에서 거른다.
DROP POLICY IF EXISTS business_day_kiosk_read ON "business_day";
CREATE POLICY business_day_kiosk_read ON "business_day" FOR SELECT
  USING (app_actor() = 'kiosk' AND is_my_booth(booth_id));
DROP POLICY IF EXISTS business_day_superadmin ON "business_day";
CREATE POLICY business_day_superadmin ON "business_day" FOR ALL
  USING (app_actor() = 'superadmin') WITH CHECK (app_actor() = 'superadmin');
-- 전화번호 파기 잡이 phone_purge_at 을 읽는다
DROP POLICY IF EXISTS business_day_system ON "business_day";
CREATE POLICY business_day_system ON "business_day" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');

-- ── queue_counter / notify_counter ──────────────────────────────────────
ALTER TABLE "queue_counter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "queue_counter" FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS queue_counter_rw ON "queue_counter";
CREATE POLICY queue_counter_rw ON "queue_counter" FOR ALL
  USING (app_actor() = 'kiosk' AND app_kiosk_mode() = 'order' AND is_my_booth(booth_id))
  WITH CHECK (app_actor() = 'kiosk' AND app_kiosk_mode() = 'order' AND is_my_booth(booth_id));

ALTER TABLE "notify_counter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notify_counter" FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notify_counter_rw ON "notify_counter";
CREATE POLICY notify_counter_rw ON "notify_counter" FOR ALL
  USING (app_actor() = 'system')
  WITH CHECK (app_actor() = 'system');

-- ── notification_outbox : enqueue는 account, 발송 상태는 system ─────────
ALTER TABLE "notification_outbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_outbox" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_account_insert ON "notification_outbox";
CREATE POLICY notification_account_insert ON "notification_outbox" FOR INSERT
  WITH CHECK (
    app_actor() = 'account' AND is_my_booth(booth_id)
    AND status = 'pending' AND attempts = 0 AND next_attempt_at <= now()
    AND claimed_at IS NULL AND sent_at IS NULL AND provider_message_id IS NULL AND last_error_code IS NULL
    AND EXISTS (
      SELECT 1 FROM "order" o
      WHERE o.id = order_id AND o.booth_id = notification_outbox.booth_id
        AND o.status = 'COMPLETED' AND o.notify_consent = true
        AND o.phone_enc IS NOT NULL AND o.notify_status = 'pending'
    )
  );
DROP POLICY IF EXISTS notification_system ON "notification_outbox";
CREATE POLICY notification_system ON "notification_outbox" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');
DROP POLICY IF EXISTS notification_superadmin_read ON "notification_outbox";
CREATE POLICY notification_superadmin_read ON "notification_outbox" FOR SELECT
  USING (app_actor() = 'superadmin');

-- ── audit_log : append-only ─────────────────────────────────────────────
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_log" FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_insert ON "audit_log";
CREATE POLICY audit_insert ON "audit_log" FOR INSERT
  WITH CHECK (
    (app_actor() = 'account' AND actor_type = 'account' AND actor_id = app_account() AND booth_id = app_booth())
    OR (app_actor() = 'kiosk' AND actor_type = 'kiosk' AND actor_id = app_kiosk() AND booth_id = app_booth())
    OR (
      app_actor() = 'superadmin' AND actor_type = 'superadmin'
      AND actor_id::text = current_setting('app.superadmin_id', true)
    )
    OR (app_actor() = 'system' AND actor_type = 'system' AND actor_id IS NULL)
  );
DROP POLICY IF EXISTS audit_account_read ON "audit_log";
CREATE POLICY audit_account_read ON "audit_log" FOR SELECT
  USING (false);
DROP POLICY IF EXISTS audit_superadmin_read ON "audit_log";
CREATE POLICY audit_superadmin_read ON "audit_log" FOR SELECT
  USING (app_actor() = 'superadmin');

-- IP 기준 로그인 제한(lib/auth/throttle.ts)이 실패 횟수를 센다.
-- 서버리스라 메모리에 둘 수 없고, 감사 기록 한 줄로 감사 + 제한을 같이 한다.
-- system 은 인증·기기 인증 제한 기록만 읽는다 — 다른 부스의 운영 기록은 보이지 않는다.
DROP POLICY IF EXISTS audit_system_auth_read ON "audit_log";
CREATE POLICY audit_system_auth_read ON "audit_log" FOR SELECT
  USING (app_actor() = 'system' AND (action LIKE 'auth.%' OR action LIKE 'admin.login%' OR action = 'kiosk.pair_failed'));

-- UPDATE / DELETE 정책을 만들지 않는다.
-- RLS 가 켜진 테이블에 해당 정책이 없으면 그 동작은 전부 거부된다.
-- 슈퍼어드민도 감사 로그를 지울 수 없다. 지울 수 있는 로그는 로그가 아니다.
REVOKE UPDATE, DELETE ON "audit_log" FROM PUBLIC;

-- 트리거로 한 번 더 막는다 (테이블 소유자 실수 방지)
CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger
  LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION '감사 로그는 수정하거나 삭제할 수 없습니다.';
  END $$;

DROP TRIGGER IF EXISTS audit_log_no_change ON "audit_log";
CREATE TRIGGER audit_log_no_change
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW
  WHEN (current_setting('app.audit_redaction', true) IS DISTINCT FROM 'on')
  EXECUTE FUNCTION audit_log_immutable();

-- ── webhook_event : 부스에 속하지 않는다. system 만 ─────────────────────
ALTER TABLE "webhook_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webhook_event" FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS webhook_system ON "webhook_event";
CREATE POLICY webhook_system ON "webhook_event" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');
DROP POLICY IF EXISTS webhook_superadmin_read ON "webhook_event";
CREATE POLICY webhook_superadmin_read ON "webhook_event" FOR SELECT
  USING (app_actor() = 'superadmin');

-- ── withdrawal_request : 본인은 상태만, 변경은 전용 system 처리기만 ──────
ALTER TABLE "withdrawal_request" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "withdrawal_request" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS withdrawal_account_read ON "withdrawal_request";
CREATE POLICY withdrawal_account_read ON "withdrawal_request" FOR SELECT
  USING (app_actor() = 'account' AND account_id = app_account() AND booth_id = app_booth());
DROP POLICY IF EXISTS withdrawal_account_insert ON "withdrawal_request";
CREATE POLICY withdrawal_account_insert ON "withdrawal_request" FOR INSERT
  WITH CHECK (app_actor() = 'account' AND account_id = app_account() AND booth_id = app_booth());
DROP POLICY IF EXISTS withdrawal_system ON "withdrawal_request";
CREATE POLICY withdrawal_system ON "withdrawal_request" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');
DROP POLICY IF EXISTS withdrawal_superadmin_read ON "withdrawal_request";
CREATE POLICY withdrawal_superadmin_read ON "withdrawal_request" FOR SELECT
  USING (app_actor() = 'superadmin');

-- 결제 보존 레코드는 개인정보를 갖지 않으며 system과 읽기 전용 운영자만 본다.
ALTER TABLE "legal_billing_record" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "legal_billing_record" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS legal_billing_system ON "legal_billing_record";
CREATE POLICY legal_billing_system ON "legal_billing_record" FOR ALL
  USING (app_actor() = 'system') WITH CHECK (app_actor() = 'system');
DROP POLICY IF EXISTS legal_billing_superadmin_read ON "legal_billing_record";

-- Internal administrator credentials and revocable sessions.
ALTER TABLE super_admin ENABLE ROW LEVEL SECURITY;
ALTER TABLE super_admin FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_identity_read ON super_admin;
CREATE POLICY admin_identity_read ON super_admin FOR SELECT USING (
  app_actor()='system' OR (app_actor()='superadmin' AND id::text=current_setting('app.superadmin_id',true))
);
DROP POLICY IF EXISTS admin_identity_auth_update ON super_admin;
CREATE POLICY admin_identity_auth_update ON super_admin FOR UPDATE USING (app_actor()='system') WITH CHECK (app_actor()='system');
ALTER TABLE admin_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_session FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_session_read ON admin_session;
CREATE POLICY admin_session_read ON admin_session FOR SELECT USING (
  app_actor()='system' OR (app_actor()='superadmin' AND admin_id::text=current_setting('app.superadmin_id',true))
);
DROP POLICY IF EXISTS admin_session_insert ON admin_session;
CREATE POLICY admin_session_insert ON admin_session FOR INSERT WITH CHECK (app_actor()='system');
DROP POLICY IF EXISTS admin_session_revoke ON admin_session;
CREATE POLICY admin_session_revoke ON admin_session FOR UPDATE USING (
  app_actor()='system' OR (app_actor()='superadmin' AND admin_id::text=current_setting('app.superadmin_id',true))
) WITH CHECK (app_actor()='system' OR (app_actor()='superadmin' AND admin_id::text=current_setting('app.superadmin_id',true)));
ALTER TABLE admin_recovery_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_recovery_code FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_recovery_read ON admin_recovery_code;
CREATE POLICY admin_recovery_read ON admin_recovery_code FOR SELECT USING (app_actor()='system');
DROP POLICY IF EXISTS admin_recovery_insert ON admin_recovery_code;
CREATE POLICY admin_recovery_insert ON admin_recovery_code FOR INSERT WITH CHECK (app_actor()='system');
DROP POLICY IF EXISTS admin_recovery_consume ON admin_recovery_code;
CREATE POLICY admin_recovery_consume ON admin_recovery_code FOR UPDATE USING (app_actor()='system') WITH CHECK (app_actor()='system');

-- ── schema_migration : 적용 이력 (2026-09-14) ─────────────────────────────
-- db:setup 이 소유자 연결로만 쓰고 읽는다. 앱 역할은 0002 에서 권한 자체를 회수한다.
-- 정책이 하나도 없으면 db:setup 검사가 "정책 없는 테이블" 로 실패하므로 system 읽기만 둔다.
ALTER TABLE "schema_migration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "schema_migration" FORCE  ROW LEVEL SECURITY;
DROP POLICY IF EXISTS schema_migration_system_read ON "schema_migration";
CREATE POLICY schema_migration_system_read ON "schema_migration" FOR SELECT
  USING (app_actor() = 'system');
