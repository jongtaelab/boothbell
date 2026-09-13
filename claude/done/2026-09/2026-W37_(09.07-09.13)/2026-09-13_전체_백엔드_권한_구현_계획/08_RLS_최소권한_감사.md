# RLS · DB 최소권한 감사

> 범위: `drizzle/0001_rls.sql`, `drizzle/0002_app_role.sql`, `lib/db/context.ts`의 정적 상태. 운영 DB에 실제 적용된 정책은 아직 조회하지 않았다.

## 1. 결론

현재 RLS는 `booth_id` 기반 **부스 간 격리**를 상당히 잘 구성했다. 그러나 하나의 `boothbell_app` DB 역할에 여러 테이블의 전체 SELECT/INSERT/UPDATE/DELETE를 주고, RLS 일부가 같은 부스 여부만 확인한다. 그 결과 앱 서비스가 실수하거나 우회 repo가 생기면 같은 부스 안에서 역할 상승·세션 방해·기기 비밀 조회·감사 원장 위조가 가능하다.

P0 원칙은 다음 네 가지다.

1. RLS는 tenant뿐 아니라 현재 account role·account id·kiosk id까지 필요한 곳에서 검사한다.
2. 비밀번호 해시·token hash·계좌 암호문·시재처럼 행 접근만으로 보호되지 않는 값은 컬럼 GRANT 또는 안전 projection으로 막는다.
3. 상태 전이·counter·감사 쓰기는 일반 CRUD를 닫고 좁은 원자 함수로 연다.
4. `SECURITY DEFINER`를 쓰면 함수 소유자 분리, `SET search_path`, PUBLIC EXECUTE 회수, actor/target 재검사를 한 묶음으로 적용한다.

## 2. 정책별 감사표

| 우선순위 | 대상/현재 정책 | 현재 허용이 넓은 지점 | 목표 강제선 | 검증 |
|---|---|---|---|---|
| P0 | `account_self_update` | self 행이면 staff도 `role`, `password_hash`, `email_verified`, 탈퇴 시각 변경 가능 | 일반 self update 허용 열을 이름 등으로 제한. role/비밀번호/탈퇴는 각각 전용 함수·서비스 | A-11, A-12 |
| P0 | `account_booth_read` + 전체 SELECT | staff가 같은 부스 계정의 password hash까지 SQL로 읽을 수 있음 | 팀 목록 안전 projection. password hash는 인증 전용 gateway만 접근 | A-18 |
| P0 | `session_account_select/update` | staff가 같은 부스 owner 세션을 열람·폐기 가능 | self session만 기본 허용. owner의 팀 세션 폐기는 target role/booth 확인 전용 함수 | A-13, A-14 |
| P0 | `kiosk_account FOR ALL` | staff도 같은 부스 기기 생성·mode 변경·폐기 가능 | owner만 관리. pairing system 경로는 별도. staff 직접 CRUD 거부 | A-15 |
| P0 | `kiosk_self_read` | kiosk id가 아닌 booth만 비교해 같은 부스 다른 기기 행과 비밀 열 접근 | `id = app_kiosk()` 필수. 실행에 필요 없는 token/pairing 열은 projection에서 제외 | A-17 |
| P0 | `menu_account FOR ALL` | staff도 DELETE 및 `is_active=false` archive 가능 | staff 일반 편집/품절/정렬과 owner archive/delete 분리 | A-16 |
| P0 | `audit_insert` | actor 종류만 검사. booth_id·actor_id·actor_type 위조 가능 | caller가 identity 필드를 넣지 않는 `append_audit(event)` 함수; DB context에서 강제 | A-21 |
| P0 | `audit_account_read` | staff/owner가 자기 부스 감사 전체 조회 가능 | 제품 결정대로 제거. superadmin 사유 있는 read gateway만 허용 | A-22 |
| P0 | `order_item_kiosk_insert` | 같은 부스이면 다른 kiosk의 order_id에도 항목 연결 가능 | 대상 order의 booth와 `kiosk_id = app_kiosk()` EXISTS 검사 또는 주문 생성 원자 함수 | A-19 |
| P0 | `queue_counter_rw` | account·kiosk가 직접 값 변경/삭제 가능 | 주문 생성 함수만 번호 발급. 테이블 직접 CRUD 회수 | A-20, O-03 |
| P0 | `notify_counter_rw` | account·kiosk가 직접 quota 변경 가능; system은 booth context가 없으면 현 정책과 맞지 않음 | 알림 worker 원자 예약 함수만 변경; 중복/상한 제약 | A-20, SMS 동시성 |
| P1 | `booth_kiosk_read` + 전체 SELECT | kiosk가 계좌 암호문, seller reference, 운영 설정 전체 접근 가능 | order/display mode별 최소 projection. order는 표시용 입금 정보만 복호화된 DTO, display는 이름 등 최소 | A-18 |
| P1 | `business_day_kiosk_read` + 전체 SELECT | kiosk가 시재·현금 집계와 파기 시각 등 전체 행 접근 | 열린 여부/id만 반환하는 kiosk projection | A-18, B-01 |
| P1 | `order_account/order_item_account FOR ALL` | 모든 account가 금액·상태·phone 암호문 등 임의 UPDATE 가능 | 상태/금액/결제/환불은 조건부 도메인 함수로 제한; 읽기는 운영/리포트/연락처 DTO 분리 | O-06~O-11, P-01 |
| P1 | `business_day_superadmin FOR ALL` | 사유·감사 없이 고권한 mutation 가능 | 기본 SELECT 또는 거부. 필요한 수정마다 사유+감사 전용 함수 | 슈퍼어드민 기준 |

## 3. actor별 최소 DB 표면

| actor | 직접 허용 | 전용 함수로만 | 절대 금지 |
|---|---|---|---|
| staff | 자기 세션, 안전한 팀 표시, 운영 주문 DTO, 일반 메뉴 편집 | 주문 상태 전이·현금·환불·영업일 | role/계좌/기기/팀/감사 조회·민감 열 |
| owner | 자기 부스 설정·안전 조회 | 팀 세션 폐기, 기기 관리, menu archive, 민감 변경+감사 | password hash 원문, 감사 수정/삭제 |
| kiosk:order | 활성 메뉴, 자기 kiosk 최소 행, 열린 영업일 여부, 자기 주문 결과 | 주문+항목+번호의 단일 원자 생성 | 다른 kiosk/order, 시재·매출·전화·암호문 |
| kiosk:display | 호출 번호/상태 DTO | 없음 | 메뉴·금액·전화·기기 비밀·mutation |
| superadmin | 안전 목록 DTO | 사유 있는 상세/reveal/각 고권한 변경 | 계좌 전체·비밀번호·대리 로그인·감사 변경 |
| system | job별로 명시된 최소 조회 | auth, webhook, purge, notify 각각 별도 gateway | 범용 `FOR ALL`을 이용한 임의 운영 변경 |

## 4. 마이그레이션 순서

권한 축소를 한 번에 적용하면 현재 쿼리가 중단될 수 있다. 아래 확장→전환→회수 순서를 지킨다.

1. `app_kiosk()` helper, 안전 projection/원자 함수, 필요한 새 인덱스를 추가한다.
2. 함수마다 `search_path` 고정, PUBLIC EXECUTE 회수, `boothbell_app`에 명시적 EXECUTE만 부여한다.
3. repo/domain 코드를 새 함수와 명시 컬럼 SELECT로 전환한다.
4. A-11~A-22와 기존 부스 간 격리 테스트를 개발 DB에서 통과시킨다.
5. 기존 포괄 정책과 테이블/컬럼 GRANT를 회수한다.
6. 다시 전체 테스트와 실제 UI smoke test를 수행한다.
7. `pg_policies`, `information_schema.role_column_grants`, `pg_proc.proacl`, 역할의 `rolbypassrls`를 덤프해 리뷰 증거로 보관한다.

## 5. 구현 시 SQL 리뷰 체크리스트

- [ ] 모든 tenant 정책에 올바른 booth 결속이 있는가
- [ ] owner 전용 동작이 `app_account_role()='owner'`까지 확인하는가
- [ ] self 동작이 `app_account()` 또는 `app_kiosk()`의 실제 id를 확인하는가
- [ ] UPDATE의 `USING`과 `WITH CHECK`가 이전/새 행 모두 안전하게 제한하는가
- [ ] 역할·소유자·booth id·token/hash 같은 보호 열이 일반 UPDATE GRANT에서 빠졌는가
- [ ] SELECT 허용 행에서 민감 열이 그대로 노출되지 않는가
- [ ] 함수가 클라이언트 booth/actor를 신뢰하지 않고 DB context에서 읽는가
- [ ] `SECURITY DEFINER` 함수의 owner, `search_path`, EXECUTE 대상이 명시됐는가
- [ ] audit identity와 변경이 한 트랜잭션이며 실패 시 함께 롤백하는가
- [ ] system 권한이 잡별 gateway로 좁고 범용 우회가 늘지 않았는가
- [ ] migration 재실행이 안전하고 기존 버전 코드와 하위 호환되는가

## 6. 아직 확인해야 할 것

- 운영/개발 DB에 실제 적용된 policy·grant·function이 파일과 같은지
- current repo가 `SELECT *` 또는 ORM 전체 row 반환으로 어떤 민감 열을 실제 materialize하는지
- account self profile에서 실제로 변경해야 하는 열의 제품 범위
- owner가 팀원의 활성 세션 목록까지 볼 필요가 있는지, 아니면 “모두 로그아웃” 동작만 필요한지
- 키오스크 결제 화면에 필요한 계좌 데이터 중 서버가 복호화해 반환해야 할 정확한 필드

위 항목은 구현 직전 읽기 전용 DB 확인과 화면별 DTO 목록 확정으로 닫는다. 운영 DB 쓰기나 실제 자격증명 사용은 별도 승인 없이는 하지 않는다.
