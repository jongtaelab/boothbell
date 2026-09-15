-- ═══════════════════════════════════════════════════════════════
-- 부스의 상태·데모·결제 연결 필드는 운영자가 임의로 바꾸지 못한다 (2026-09-15 · W9-5 · G-5 · 결정 S3)
--
-- 이전: booth_owner_update 정책이 owner 에게 행 전체 UPDATE 를 줬다. owner 가 SQL 수준에서
--       status='active'(정지 해제) · is_demo=true(무료 파일럿) · seller_reference(남의 결제 연결)를
--       직접 바꿀 수 있었고, booth_owner_delete 로 부스를 탈퇴 처리기 없이 지울 수 있었다.
-- 이후: account 행위자가 바꿀 수 있는 상태 전이는 코드가 실제로 쓰는 두 가지뿐이다.
--         setup → active     : owner 의 세팅 완료 (lib/db/repo/booth.ts activateWhenReady)
--         * → deleting       : 같은 부스의 진행 중(pending) 부스 탈퇴 요청이 있을 때 (lib/withdrawal/service.ts)
--       데모·결제 연결·정지 이력·식별 필드는 system·superadmin 만.
--       부스 삭제 정책(booth_owner_delete)은 0001_rls.sql 에서 없앤다 — 삭제는 탈퇴 처리기(system)만.
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION guard_booth_protected_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF app_actor() IS DISTINCT FROM 'account' THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.is_demo IS DISTINCT FROM OLD.is_demo
     OR NEW.demo_expires_at IS DISTINCT FROM OLD.demo_expires_at
     OR NEW.seller_reference IS DISTINCT FROM OLD.seller_reference THEN
    RAISE EXCEPTION 'booth protected fields require system or administrator context';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'setup' AND NEW.status = 'active' AND app_account_role() = 'owner' THEN
      NULL;
    ELSIF NEW.status = 'deleting' AND OLD.status <> 'deleting' AND EXISTS (
      SELECT 1 FROM withdrawal_request w
      WHERE w.booth_id = OLD.id AND w.scope = 'booth' AND w.status = 'pending'
        AND w.account_id = app_account()
    ) THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'booth status change % -> % is not allowed for account actors', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS booth_protected_update ON booth;
CREATE TRIGGER booth_protected_update BEFORE UPDATE ON booth
  FOR EACH ROW EXECUTE FUNCTION guard_booth_protected_update();
REVOKE ALL ON FUNCTION guard_booth_protected_update() FROM PUBLIC;
