-- ═══════════════════════════════════════════════════════════════
-- 부스 소속 — 가입할 때 고른 학교·학과·행사 (2026-09-16 · D-093)
--
-- 가입 첫 화면에서 "어디서 여는 부스인가요?" 를 묻는다.
--   school : 대학알리미 목록에서 고른 학교(school_code) 또는 직접 입력한 이름(school_code NULL)
--   other  : 학교 축제가 아닌 행사 (행사 이름은 선택)
-- 학교 목록 자체는 DB 에 두지 않는다 — lib/schools/schools.json 스냅숏 (로그인 전 검색에 DB·인증 예외가 필요 없게).
-- school_name 은 목록에서 골랐어도 **그때 이름을 복사해 둔다** (교명 변경·폐교 뒤에도 표시가 남게).
--
-- ★ 새 테이블이 아니다 → 새 RLS 정책 없음 (EXPECTED_POLICIES 그대로) · 앱 역할 권한은 0002 의 테이블 단위 GRANT.
-- ★ 가입 뒤에는 바꾸지 않는다 (결정 D4). 부스 계정·기기가 바꾸면 트리거가 막는다.
--   system(가입 트랜잭션·운영 스크립트)·superadmin 은 바꿀 수 있다 — 나중에 직접 입력 학교를 목록 코드로 잇는 작업용.
-- ★ 기존 부스는 event_kind 가 NULL 이다 (2026-09-16 기준 전부 테스트 부스). 새 가입은 앱이 필수로 받는다.
-- ═══════════════════════════════════════════════════════════════

CREATE TYPE booth_event_kind AS ENUM ('school', 'other');

ALTER TABLE booth
  ADD COLUMN event_kind  booth_event_kind,
  ADD COLUMN school_code text,
  ADD COLUMN school_name text,
  ADD COLUMN school_kind text,
  ADD COLUMN department  text,
  ADD COLUMN event_name  text;

ALTER TABLE booth
  -- 학교 축제면 학교 이름은 반드시 있다 (목록 선택이면 스냅숏, 직접 입력이면 친 그대로)
  ADD CONSTRAINT booth_school_name_required
    CHECK (event_kind IS DISTINCT FROM 'school' OR school_name IS NOT NULL),
  -- 학교 축제가 아니면 학교·학과 칸은 비어 있다
  ADD CONSTRAINT booth_school_fields_only_for_school
    CHECK (event_kind = 'school' OR (school_code IS NULL AND school_name IS NULL AND school_kind IS NULL AND department IS NULL)),
  -- 행사 이름은 그 밖의 행사에만
  ADD CONSTRAINT booth_event_name_only_for_other
    CHECK (event_kind = 'other' OR event_name IS NULL),
  -- 목록에서 고른 학교만 코드와 구분이 같이 있다
  ADD CONSTRAINT booth_school_code_kind_pair
    CHECK ((school_code IS NULL) = (school_kind IS NULL)),
  -- 코드 모양: U = 대학알리미 schlId 7자리 · M = 수동 추가 (scripts/schools/overrides.ts)
  ADD CONSTRAINT booth_school_code_format
    CHECK (school_code IS NULL OR school_code ~ '^[UM][0-9]{7}$'),
  ADD CONSTRAINT booth_school_kind_values
    CHECK (school_kind IS NULL OR school_kind IN ('univ', 'college')),
  ADD CONSTRAINT booth_affiliation_lengths
    CHECK (char_length(school_name) BETWEEN 1 AND 60
       AND char_length(department)  BETWEEN 1 AND 40
       AND char_length(event_name)  BETWEEN 1 AND 40);

-- 나중에 학교 단위로 묶어 보기 (랭킹 · 통계)
CREATE INDEX booth_school_code_idx ON booth (school_code) WHERE school_code IS NOT NULL;
-- 슈퍼어드민 「목록에 없는 학교」
CREATE INDEX booth_school_unlisted_idx ON booth (created_at) WHERE event_kind = 'school' AND school_code IS NULL;

CREATE OR REPLACE FUNCTION guard_booth_affiliation_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF app_actor() IS DISTINCT FROM 'account' AND app_actor() IS DISTINCT FROM 'kiosk' THEN
    RETURN NEW;
  END IF;
  IF NEW.event_kind  IS DISTINCT FROM OLD.event_kind
     OR NEW.school_code IS DISTINCT FROM OLD.school_code
     OR NEW.school_name IS DISTINCT FROM OLD.school_name
     OR NEW.school_kind IS DISTINCT FROM OLD.school_kind
     OR NEW.department  IS DISTINCT FROM OLD.department
     OR NEW.event_name  IS DISTINCT FROM OLD.event_name THEN
    RAISE EXCEPTION 'booth affiliation is fixed at sign-up';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS booth_affiliation_update ON booth;
CREATE TRIGGER booth_affiliation_update BEFORE UPDATE ON booth
  FOR EACH ROW EXECUTE FUNCTION guard_booth_affiliation_update();
REVOKE ALL ON FUNCTION guard_booth_affiliation_update() FROM PUBLIC;

-- ═══════════════════════════════════════════════════════════════
-- 가입 대기(signup_challenge · 0017)에도 소속을 같이 둔다
--
-- 가입은 ① 폼 → 코드 메일 ② 코드 확인 → 그때 부스 생성 (D-092). 소속은 ① 에서 검증해 대기 행에 두고,
-- ② 에서 부스를 만들 때 그대로 옮긴다 (lib/auth/sign-up.ts).
-- ★ event_kind 는 NULL 허용 — 이 SQL 이 들어가기 전에 만들어진 대기 행(최대 10분)도 코드 확인이 되게.
--   그런 가입은 소속 없이 부스가 생긴다 (booth.event_kind NULL).
-- ★ 앱 역할 권한은 0002 의 INSERT(테이블 단위)로 충분하다. UPDATE 권한은 주지 않는다 — 대기 중에도 바꾸지 않는다.
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE signup_challenge
  ADD COLUMN event_kind  booth_event_kind,
  ADD COLUMN school_code text,
  ADD COLUMN school_name text,
  ADD COLUMN school_kind text,
  ADD COLUMN department  text,
  ADD COLUMN event_name  text;

ALTER TABLE signup_challenge
  ADD CONSTRAINT signup_challenge_school_name_required
    CHECK (event_kind IS DISTINCT FROM 'school' OR school_name IS NOT NULL),
  ADD CONSTRAINT signup_challenge_school_fields_only_for_school
    CHECK (event_kind = 'school' OR (school_code IS NULL AND school_name IS NULL AND school_kind IS NULL AND department IS NULL)),
  ADD CONSTRAINT signup_challenge_event_name_only_for_other
    CHECK (event_kind = 'other' OR event_name IS NULL),
  ADD CONSTRAINT signup_challenge_school_code_kind_pair
    CHECK ((school_code IS NULL) = (school_kind IS NULL)),
  ADD CONSTRAINT signup_challenge_school_code_format
    CHECK (school_code IS NULL OR school_code ~ '^[UM][0-9]{7}$'),
  ADD CONSTRAINT signup_challenge_school_kind_values
    CHECK (school_kind IS NULL OR school_kind IN ('univ', 'college')),
  ADD CONSTRAINT signup_challenge_affiliation_lengths
    CHECK (char_length(school_name) BETWEEN 1 AND 60
       AND char_length(department)  BETWEEN 1 AND 40
       AND char_length(event_name)  BETWEEN 1 AND 40);
