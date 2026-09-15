-- ═══════════════════════════════════════════════════════════════
-- 슈퍼어드민 정책이 "살아 있는 관리자 세션" 을 확인한다 (2026-09-15 · W9-1 · G-3 · G-8 · 결정 S2)
--
-- 이전: superadmin 읽기 정책은 app.actor_type='superadmin' 설정 하나만 믿었다.
--       앱 코드 한 곳이 실수로 그 값을 넣으면 모든 부스 데이터가 보였다.
-- 이후: 트랜잭션 설정 app.admin_session_hash 에 **세션 토큰의 HMAC 해시**가 있어야 하고,
--       그 해시가 폐기·만료되지 않은 세션이며 app.superadmin_id 의 비활성화되지 않은 관리자 것이어야 한다.
--       해시는 쿠키의 원문 토큰을 가진 요청만 만들 수 있다 (lib/admin/token.ts hashAdminSecret).
--
-- 정책은 0001_rls.sql 이 (SELECT app_superadmin_live()) 로 부른다 — 트랜잭션당 한 번 계산.
-- 권한은 0002_app_role.sql 이 준다.
-- ═══════════════════════════════════════════════════════════════

-- LANGUAGE sql 은 만들 때 본문을 검사한다. 빈 DB 에서는 0001 의 app_actor() 가 아직 없으므로
-- current_setting 을 직접 읽는다.
CREATE OR REPLACE FUNCTION app_superadmin_live() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT current_setting('app.actor_type', true) = 'superadmin'
      AND EXISTS (
        SELECT 1 FROM admin_session s JOIN super_admin a ON a.id = s.admin_id
        WHERE s.token_hash = NULLIF(current_setting('app.admin_session_hash', true), '')
          AND a.id::text = current_setting('app.superadmin_id', true)
          AND a.disabled_at IS NULL
          AND s.revoked_at IS NULL
          AND s.expires_at > now()
      )
  $$;
REVOKE ALL ON FUNCTION app_superadmin_live() FROM PUBLIC;
