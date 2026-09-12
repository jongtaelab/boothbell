-- Additive migration. Run before final RLS and app-role grants.
CREATE TABLE IF NOT EXISTS super_admin (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL,
  password_hash text NOT NULL, totp_secret_enc text NOT NULL,
  last_totp_step integer NOT NULL DEFAULT -1, disabled_at timestamptz,
  last_login_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS super_admin_email_uq ON super_admin(email);
CREATE TABLE IF NOT EXISTS admin_session (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES super_admin(id) ON DELETE CASCADE,
  token_hash text NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz,
  recovered boolean NOT NULL DEFAULT false, ip text, user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_session_token_uq ON admin_session(token_hash);
CREATE INDEX IF NOT EXISTS admin_session_admin_idx ON admin_session(admin_id);
CREATE TABLE IF NOT EXISTS admin_recovery_code (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES super_admin(id) ON DELETE CASCADE,
  code_hash text NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_recovery_hash_uq ON admin_recovery_code(code_hash);
CREATE INDEX IF NOT EXISTS admin_recovery_admin_idx ON admin_recovery_code(admin_id);
ALTER TABLE booth ADD COLUMN IF NOT EXISTS suspended_from booth_status;

-- No generic table mutation grant for administrators. Commands will be explicit.
REVOKE ALL ON super_admin, admin_session, admin_recovery_code FROM PUBLIC;
REVOKE ALL ON super_admin, admin_session, admin_recovery_code FROM boothbell_app;

CREATE OR REPLACE FUNCTION require_live_admin(p_session uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor uuid; expiry timestamptz;
BEGIN
  IF app_actor() IS DISTINCT FROM 'superadmin' THEN RAISE EXCEPTION 'administrator required'; END IF;
  SELECT a.id,s.expires_at INTO actor,expiry FROM super_admin a JOIN admin_session s ON s.admin_id=a.id
    WHERE s.id=p_session AND a.id::text=current_setting('app.superadmin_id',true)
      AND a.disabled_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    FOR SHARE OF a,s;
  IF actor IS NULL OR expiry<=clock_timestamp() THEN RAISE EXCEPTION 'administrator session expired'; END IF;
  RETURN actor;
END $$;
REVOKE ALL ON FUNCTION require_live_admin(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION clean_admin_reason(p_reason text) RETURNS text
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason))<3 OR length(p_reason)>300 THEN RAISE EXCEPTION 'reason must be 3 to 300 characters'; END IF;
  RETURN regexp_replace(regexp_replace(btrim(p_reason),'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}','[email removed]','g'),'(\d[ -]?){10,16}','[number removed]','g');
END $$;
REVOKE ALL ON FUNCTION clean_admin_reason(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION admin_set_booth_state(p_session uuid,p_booth uuid,p_suspend boolean,p_reason text,p_ip text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor uuid; previous booth_status; saved booth_status; next_status booth_status; reason text;
BEGIN
  actor:=require_live_admin(p_session); reason:=clean_admin_reason(p_reason);
  SELECT status,suspended_from INTO previous,saved FROM booth WHERE id=p_booth FOR UPDATE;
  IF previous IS NULL OR previous='deleting' OR p_suspend IS NULL THEN RAISE EXCEPTION 'booth unavailable'; END IF;
  IF p_suspend THEN
    IF previous='suspended' THEN RAISE EXCEPTION 'already suspended'; END IF;
    next_status:='suspended';
    UPDATE booth SET status=next_status,suspended_from=previous WHERE id=p_booth;
  ELSE
    IF previous<>'suspended' THEN RAISE EXCEPTION 'not suspended'; END IF;
    next_status:=CASE WHEN saved IN ('active','closed','setup') THEN saved ELSE 'setup'::booth_status END;
    UPDATE booth SET status=next_status,suspended_from=NULL WHERE id=p_booth;
  END IF;
  INSERT INTO audit_log(booth_id,actor_type,actor_id,action,target_type,target_id,before,after,reason,ip)
    VALUES(p_booth,'superadmin',actor,CASE WHEN p_suspend THEN 'admin.booth_suspended' ELSE 'admin.booth_restored' END,'booth',p_booth,jsonb_build_object('status',previous),jsonb_build_object('status',next_status),reason,left(p_ip,100));
  RETURN next_status::text;
END $$;
REVOKE ALL ON FUNCTION admin_set_booth_state(uuid,uuid,boolean,text,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION admin_adjust_subscription(p_session uuid,p_booth uuid,p_sub uuid,p_end timestamptz,p_status text,p_reason text,p_ip text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor uuid; current_sub subscription%ROWTYPE; target uuid; before_value jsonb; reason text; booth_state booth_status;
BEGIN
  actor:=require_live_admin(p_session); reason:=clean_admin_reason(p_reason);
  IF p_status IS NULL OR p_status NOT IN ('active','expired','cancelled') OR p_end IS NULL OR NOT isfinite(p_end) OR p_end>now()+interval '366 days' THEN RAISE EXCEPTION 'invalid subscription adjustment'; END IF;
  SELECT status INTO booth_state FROM booth WHERE id=p_booth FOR UPDATE;
  IF booth_state IS NULL OR booth_state='deleting' THEN RAISE EXCEPTION 'booth unavailable'; END IF;
  SELECT * INTO current_sub FROM subscription WHERE booth_id=p_booth ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;
  IF current_sub.id IS DISTINCT FROM p_sub THEN RAISE EXCEPTION 'subscription changed; reload'; END IF;
  IF p_status='active' AND p_end<=now() THEN RAISE EXCEPTION 'active period must be in future'; END IF;
  IF current_sub.id IS NULL THEN
    IF p_status<>'active' OR p_end<=now() THEN RAISE EXCEPTION 'new manual period must be active'; END IF;
    INSERT INTO subscription(booth_id,plan,status,period_start,period_end,provider)
      VALUES(p_booth,'support','active',now(),p_end,'manual') RETURNING id INTO target;
    before_value:=NULL;
  ELSE
    IF p_end<=current_sub.period_start THEN RAISE EXCEPTION 'period end must follow start'; END IF;
    target:=current_sub.id;
    before_value:=jsonb_build_object('status',current_sub.status,'periodEnd',current_sub.period_end,'graceUntil',current_sub.grace_until);
    UPDATE subscription SET status=p_status::subscription_status,period_end=p_end,grace_until=NULL,updated_at=now() WHERE id=target;
  END IF;
  INSERT INTO audit_log(booth_id,actor_type,actor_id,action,target_type,target_id,before,after,reason,ip)
    VALUES(p_booth,'superadmin',actor,'subscription.changed','subscription',target,before_value,jsonb_build_object('status',p_status,'periodEnd',p_end,'manualAdjustment',true),reason,left(p_ip,100));
  RETURN target;
END $$;
REVOKE ALL ON FUNCTION admin_adjust_subscription(uuid,uuid,uuid,timestamptz,text,text,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION admin_reveal_contact(p_session uuid,p_booth uuid,p_order uuid,p_reason text,p_ip text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE actor uuid; encrypted text; reason text;
BEGIN
  actor:=require_live_admin(p_session); reason:=clean_admin_reason(p_reason);
  SELECT o.phone_enc INTO encrypted FROM "order" o JOIN business_day d ON d.booth_id=o.booth_id AND d.service_date=o.service_date
    WHERE o.booth_id=p_booth AND o.id=p_order AND (d.closed_at IS NULL OR d.phone_purge_at>clock_timestamp());
  IF encrypted IS NULL THEN RAISE EXCEPTION 'contact unavailable'; END IF;
  INSERT INTO audit_log(booth_id,actor_type,actor_id,action,target_type,target_id,reason,ip)
    VALUES(p_booth,'superadmin',actor,'admin.contact_revealed','order',p_order,reason,left(p_ip,100));
  RETURN encrypted;
END $$;
REVOKE ALL ON FUNCTION admin_reveal_contact(uuid,uuid,uuid,text,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION guard_suspended_from() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.suspended_from IS DISTINCT FROM OLD.suspended_from AND app_actor() IS DISTINCT FROM 'superadmin' THEN RAISE EXCEPTION 'suspension history requires administrator command'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS booth_suspension_history ON booth;
CREATE TRIGGER booth_suspension_history BEFORE UPDATE ON booth FOR EACH ROW EXECUTE FUNCTION guard_suspended_from();
REVOKE ALL ON FUNCTION guard_suspended_from() FROM PUBLIC;
