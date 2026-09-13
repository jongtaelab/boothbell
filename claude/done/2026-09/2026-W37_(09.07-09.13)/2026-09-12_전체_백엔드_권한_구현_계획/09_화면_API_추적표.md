# 화면 · API · 권한 추적표

> 기준: `claude/docs/product/07-screens.md`의 25개 화면을 2026-09-12 현재 `app/**`, `lib/**`, RLS와 대조했다. “현재 연결”은 코드가 있다는 뜻이지 수용 기준 통과를 뜻하지 않는다.

## 1. 상태 표기

| 표기 | 의미 |
|---|---|
| 연결 | 화면→guard→withBooth/repo 경로가 존재 |
| 부분 | 핵심 일부만 동작하거나 권한·감사·상태·외부 효과가 빠짐 |
| 골격 | 라우트/화면만 있고 실제 도메인 기능 없음 |
| 정적 | 의도적으로 DB를 사용하지 않음 |

## 2. 공개·인증 P1~A4

| ID | route/현재 상태 | 현재 서버 경로 | 목표 권한·계약 | 남은 작업/검증 |
|---|---|---|---|---|
| P1 | `/` · 정적 | `app/page.tsx` | guest 공개, tenant DB 0 | 공개화면 작업과 분리 유지; 자금 중개 표현 금지 |
| P2 | `/pricing` · 정적 | `app/pricing/page.tsx` | guest 공개; 결제 시작은 가입·이메일·상품 결정 후 | 그로블 checkout 전용 route/action, seller reference, entitlement 연결 |
| P3 | `/demo` · 정적 | `app/demo/page.tsx` client state | guest, 실제 DB·SMS·웹훅 0 | 정적 불변 테스트; 데모 문자는 실제 발송처럼 표현하지 않기 |
| A1 | `/signup` · 연결 | `signUpAction`→`signUp`→auth system gateway→session | guest만; 이메일·부스명·비밀번호 검증, 중복은 정보 노출 최소화 | 이메일 인증 정책·구독 전이; 기존 auth-flow 회귀 |
| A2 | `/login` · 연결 | `logInAction`→`logIn`→throttle/session | guest, safe next path, 부스 상태별 세션 정책 | entitlement/read-only 반영; 새 기기 알림은 P1 |
| A3 | `/reset` · 연결 | request/reset actions→Resend→password reset→세션 폐기 | enumeration 방지, 30분/1회용, account만 변경 | 문서는 `/reset/{token}`도 적지만 현재 query token 단일 route; 정본 통일 |
| A4 | `/verify` · 골격 | 화면만 존재 | 서명·1회용·만료 token, 성공 시 `email_verified`만 변경 | 결제 전 강제 여부 결정 후 schema/service/mail/test |

## 3. 부스 어드민 B1~B9

| ID | route/guard | 현재 read/mutation | 목표 capability | 핵심 공백과 연결 테스트 |
|---|---|---|---|---|
| B1 | `/app` · `requireAccount` | booth/day/order/menu read; open, setup complete, status/payment/refund actions | `order.read_operational`, `business_day.open`, 상태별 order capability | Action→repo 직접 호출 제거, 조건부 전이+감사, entitlement, O-01~O-12/B-01~B-03 |
| B2 | `/app/cooking` · `requireAccount` | day/order/item read; B1과 같은 operation actions 사용 | `order.read_operational`, `order.cook/complete/cancel` | 단계 변경 구제 규칙, 같은 주문 두 탭 중복 방지, 동시 전이 O-07/O-08 |
| B3 | `/app/menu` · `requireAccount`; archive만 owner | admin menu list; create/update/sold-out/reorder/archive | staff `menu.write`, owner `menu.archive`, asset capability | RLS가 현재 staff archive/delete도 허용; 0행 오류·정렬 집합·감사·Storage; A-16 |
| B4 | `/app/settings` · `requireOwner` | settings read/update, 계좌 암복호화 | `booth.settings.write`, `booth.payment_info.write`, `asset.write` | QR Storage, 민감 감사 allowlist, setup/entitlement 정합, staff DB 직접 변경 거부 |
| B5 | `/app/devices` · `requireOwner` | kiosk list/create pairing/mode/revoke | `device.read/manage/pair` owner only | RLS owner화, 단일 유효 코드, brute force 모델, 감사, A-15/A-17 |
| B6 | `/app/report` · `requireOwner` | 기간 order/item/day 전체 read, 앱 메모리 집계·phone 복호화 | `order.read_report`, 기한 내 `contact.read` | SQL pagination/집계 DTO, 조회 시 파기, 취소 사유, P-01/P-02 |
| B6 CSV | `/app/report/export` · `requireOwner` | 기간 주문 조회 후 CSV | owner `report.export`; superadmin은 영구 금지 | 기한 지난 phone 제외, formula injection/인코딩/대용량, 다운로드 감사 정책 |
| B7 | `/app/team` · `requireOwner` | account/invite list; invite/role/remove/revoke | `team.read/manage` owner only | 최소 owner, 자기 역할, 중복/동시 초대, 전 세션 폐기+감사; A-05/A-13/A-14 |
| B9 | `/app/close` · `requireAccount` | day/orders/cash read; close mutation | `business_day.close` staff+ | PAID/PREPARING 차단, PENDING 일괄 취소, 집계 snapshot+감사 원자화; B-04~B-06 |
| 계정 | `/app/account` · `requireAccount` | withdrawal 상태/read; 탈퇴 요청 | self withdrawal; 마지막 owner면 booth withdrawal | role/password protected columns, Storage 선행, 복구·법정 보존 회귀 |

`/app/orders`는 별도 B 화면이 아니라 `/app`으로 redirect하는 호환 별칭이다. 새 기능을 이 경로에 중복 구현하지 않는다.

## 4. 기기 K0~K5

| ID | route/current guard | 현재 서버 경로 | 목표 최소 데이터·행위 | 핵심 공백/검증 |
|---|---|---|---|---|
| K0 | `/k/pair`; 기존 token이면 mode별 redirect | `pairAction`→`pairKiosk` system gateway→HttpOnly cookie | 미인증 IP 제한, code 검증 후 자기 kiosk token만 발급 | 단일 유효 code, 틀린 code별 실패 모델, pairing 감사, entitlement; A-17 |
| K1 | `/k/menu`; order mode | active menu + booth + open/latest day | `menu.read`, 열린 여부, 표시용 booth DTO | booth/business_day 과다 열 제거, entitlement·부스 상태별 차단, A-18 |
| K2 | `/k/cart`; order mode | payment info read; `createKioskOrderAction`→order/item/counter | `order.create`, 서버 가격, 자기 kiosk, 열린 day, 멱등 | 동시 unique 회복, rate limit, 원자 함수, 다른 order item 차단; A-19/O-01~O-06 |
| K3 | `/k/done`; order mode | 자기 order + payment info; contact update | 자기 주문 최소 DTO, contact는 1회/동의/기한 정책 | `setKioskContact` 허용 상태·재입력 정책, 암호문 미반환, P-01~P-03 |
| K4 | `/k/display`; display mode | day + display orders | queue number/status만, mutation 0 | full order row materialize 금지, entitlement/부스 상태, A-08 |
| K5 | `/k/menu` 조건 분기 | 열린 day 없으면 unavailable 화면 | 시작 전/마감 후 구분, 주문 409 | 마지막 day 기준 문구와 날짜 경계, display는 마지막 상태 유지; B-01 |

기기 공통 합격선은 token 무효 시 K0, mode 위반 redirect, suspended/deleting/expired 시 tenant 데이터 0, kiosk A가 kiosk B 및 다른 order를 읽지 못함이다.

## 5. 슈퍼어드민 S0~S3

| ID | route/current | 현재 서버 경로 | 목표 계약 | 핵심 공백/검증 |
|---|---|---|---|---|
| S0 | `/admin/login` · 부분 | env credential+TOTP→8h signed cookie | 결정 #4에 따른 DB 계정/세션/TOTP/recovery, 제한·감사 | 성공/실패/복구 감사, 즉시 폐기, 8h 테스트 |
| S1 | `/admin` · 부분 | `adminRead`→superadmin RLS dashboard | 안전 요약 DTO, 모든 read에 실제 목적/target/IP | 현재 정적 reason, backlog/정합성 지표 부족 |
| S2 | `/admin/booth/[id]` · 부분 | 상세·orders를 읽고 앱에서 마스킹 | 목록 마스킹; 전화는 사유 입력 단건 reveal; 계좌 전체 금지 | raw 암호문 materialize 제거, 기간 검사, P-04~P-06 |
| S3 | `/admin/audit` · 부분 | 최근 audit 조회 | superadmin만, 필터/page, 조회 자체 사유+감사 정책 | account read 정책 제거, audit identity 결속, A-21/A-22 |

고권한 mutation은 현재 화면이 없다는 이유로 범용 `FOR ALL`을 유지하지 않는다. 구독 조정·정지·주문 강제 변경은 각각 별도 함수와 사유, target, before/after 감사가 준비된 뒤에만 UI를 연다.

## 6. Route Handler · cron · 외부 경계

| route | actor/현재 | 목표 계약 | 남은 작업/테스트 |
|---|---|---|---|
| `GET /api/health` | system DB ping | 공개 응답에는 생존 여부만, 비밀/내부 오류 없음 | 장애 시 503, timeout, DB role 확인 |
| `GET /api/cron/integrity` | cron secret→system | 읽기 정합성 검사+관측 알림 | secret 비교, 실행 중복, 실제 경보 채널 |
| `GET /api/cron/purge-phones` | cron secret→system | 기한 지난 contact 원자 파기 | 조회 시점 차단과 이중화, P-02/P-03 |
| `GET /api/cron/process-withdrawals` | cron secret→withdrawal gateway | due request lease/재시도/완료 원장 | 동시 worker, Storage/법정 보존, 운영 enable |
| `POST /api/webhooks/groble` | HMAC→system | raw bytes 검증, 원본 멱등 저장, 빠른 2xx | 공식 서명 재확인, processor/outbox/역순 event |
| 예정 notification worker | 없음 | cron secret→notify gateway→provider | outbox, SKIP LOCKED, quota, fake fetch; 실발송 승인 |

## 7. 구현 누락 방지 규칙

각 화면/route를 완료 처리하려면 PR 설명에 다음 8개 링크를 남긴다.

1. 제품 화면 ID와 capability
2. Page/Action/Route의 guard
3. domain service와 트랜잭션 경계
4. repo의 명시 컬럼/조건부 쿼리
5. RLS/GRANT/함수 정책
6. audit/outbox 필요 여부
7. `07_검증_수용기준.md` 테스트 ID와 실제 결과
8. 실패·롤백·관측 방법

하나라도 없으면 화면이 렌더링돼도 백엔드 완료로 세지 않는다. 특히 UI에서 버튼을 숨긴 증거, 타입체크, 다른 부스 1건 테스트만으로 owner/staff/kiosk 최소권한을 합격 처리하지 않는다.
