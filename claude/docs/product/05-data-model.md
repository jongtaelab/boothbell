# 05. 데이터 모델

> **부스벨 (BoothBell)**

> **2026.09.06 변경: `Tenant` 계층을 없앴다.** 부스 하나가 곧 구독 주체이자 격리 경계다.
> 이전 설계는 `Tenant : Booth = 1 : N`이었으나 **1 : 1로 확정**되면서 계층이 불필요해졌다.

---

## 1. 계층 구조

```
Booth  (구독한 팀 = 판매 채널 = 격리 경계)
 ├─ Account         팀원 계정 (owner / staff)
 │   ├─ Session         로그인 세션 · §4.13 (2026.09.10)
 │   └─ PasswordReset   재설정 링크 · §4.13 (2026.09.10)
 ├─ Subscription    구독 상태
 ├─ AuditLog        감사 로그
 ├─ Kiosk           등록된 기기 (주문용 / 호출 디스플레이용)
 ├─ MenuItem        메뉴
 ├─ BusinessDay     영업일 (영업 시작 ~ 마감 · 시재) · §4.11
 ├─ QueueCounter    대기번호 발급기 (영업일별)
 └─ Order
     └─ OrderItem

부스 FK 밖의 시스템 원장 (탈퇴 구현 시)
 ├─ WithdrawalRequest   탈퇴 단계·재시도 (`withdrawal_request`). booth/account UUID는 남지만 FK는 없음
 └─ LegalBillingRecord  법정 보존 구독 거래기록. 활성 서비스와 별도 권한
```

**부스 하위 항목은 대부분 1:N이다.** 메뉴 항목, 등록 기기, 팀원 계정, 주문 모두 여러 개다.
**"하나"인 것은 부스(판매 채널) 그 자체와, 그에 딸린 계좌·주문 큐·대기번호 줄이다.**

**`booth_id`가 격리 경계다.** 거의 모든 테이블에 들어간다.
정규화상 중복이지만 의도적이다 — RLS 정책을 단순하게 만들고, 조인 없이 격리를 강제할 수 있다.
**격리의 신뢰성이 정규화보다 우선한다.**

### 1.1 부스가 하나인 것이 왜 좋은가

| 없어진 것 | 효과 |
|---|---|
| `Tenant` 테이블 | 조인 한 단계 감소 |
| 부스 목록 화면 | 로그인하면 바로 주문 큐 |
| "어느 부스에 속하나" 판단 | 키오스크 페어링·메뉴·주문 전부 단순화 |
| 부스 선택 UI | 화면 하나가 통째로 사라짐 |
| 이중 격리 검사 | `booth_id` 하나만 확인하면 됨 |

**Phase 3의 주최측 패키지**에서 여러 부스를 묶어야 하면 그때 위에 `Organization`을 추가한다.
지금 만들 이유가 없다.

---

## 2. ERD

> **구현과 다른 곳 (2026.09.14)** — 테이블 정의 정본은 `lib/db/schema.ts`(22개) 다. 아래 그림은 설계 당시 모양이라 다음이 다르다.
> - 그림에 없는 테이블: `email_verification`(2026-09-16 D-092 부터 쓰지 않음) · `signup_challenge`(가입 코드 대기 · 0017) · `team_invite` · `notification_outbox` · `admin_session` · `admin_recovery_code`
> - `business_day` · `queue_counter` · `notify_counter` 는 복합 PK 가 아니라 `id` 또는 고유 인덱스로 구현
> - `SuperAdmin.recovery_codes_enc` 대신 해시만 저장하는 `admin_recovery_code` 테이블
> - `WebhookEvent` 는 `provider` · `event_id` · `payload` · `signature_ok` · `error` 컬럼으로 구현 — `occurred_at` · `merchant_uid` 는 아직 없다 (그로블 실연동 작업)

```
┌────────────────────────┐
│         Booth          │  구독 주체 · 판매 채널 · 격리 경계
├────────────────────────┤
│ id                 PK  │
│ name                   │  "컴공과 주점"
│ slug               UQ  │  어드민 표시용 (공개 URL 아님)
│ status                 │  setup / active / closed / suspended / deleting
│ is_demo                │  체험 부스 플래그
│ demo_expires_at        │  체험 만료 (nullable)
│ ─── 입금 정보 ───────  │
│ account_holder         │  예금주명 (표시용)
│ bank_name              │  은행명 (표시용)
│ account_number_enc     │  암호화 저장 (nullable) · §4.2
│ qr_image_url           │  업로드한 송금 QR
│ payment_memo           │  추가 안내 문구
│ ─── 운영 설정 ───────  │
│ order_steps       small│  주문 처리 단계 1·2·3 (기본 3) · D-075
│ list_mode         enum │  scroll | pages (기본 scroll) · D-078
│ page_size          int │  페이지당 건수 (기본 20) · D-078
│ notify_enabled         │  문자 알림 사용 여부
│ notify_daily_limit     │  하루 발송 상한 (기본 100) · §4.10
│ ─── 결제 연결 ───────  │
│ seller_reference   UQ  │  그로블 ?ref= 토큰 · §4.3
│ created_at             │
└──┬───┬───┬───┬───┬─────┘
   │   │   │   │   │
   │   │   │   │   └──────────────────────┐
   │   │   │   └──────────────┐           │
   │   │   └────────┐         │           │
   │   └───┐        │         │           │
   ▼       ▼        ▼         ▼           ▼
┌────────┐ ┌──────────────┐ ┌───────────┐ ┌──────────────┐ ┌──────────────┐
│Account │ │ Subscription │ │  Kiosk    │ │   MenuItem   │ │   AuditLog   │
├────────┤ ├──────────────┤ ├───────────┤ ├──────────────┤ ├──────────────┤
│id   PK │ │ id       PK  │ │ id    PK  │ │ id       PK  │ │ id       PK  │
│booth_id│ │ booth_id FK  │ │ booth_id  │ │ booth_id FK  │ │ booth_id  ※  │
│email UQ│ │ plan         │ │ name      │ │ name         │ │ actor_type   │
│pw_hash │ │ status       │ │ mode      │ │ price    int │ │ actor_id     │
│role    │ │ period_start │ │ token_hash│ │ description  │ │ action       │
│name    │ │ period_end   │ │ pairing_  │ │ image_url    │ │ target_type  │
│email_  │ │ grace_until  │ │  code     │ │ is_sold_out  │ │ target_id    │
│ verified│ │ provider     │ │ pairing_  │ │ sort_order   │ │ before  jsonb│
│last_    │ │ provider_ref │ │  expires  │ │ is_active    │ │ after   jsonb│
│ login_at│ │ license_code │ │ last_seen │ │ created_at   │ │ reason       │
│created  │ │ last_event_at│ │ revoked_at│ └──────────────┘ │ ip           │
└────────┘ │ created_at   │ │ created_at│                  │ user_agent   │
           │ updated_at   │ └───────────┘                  │ created_at   │
           └──────────────┘                                └──────────────┘

> ※ `AuditLog.booth_id` 는 **FK 가 없다** (2026.09.10). 부스가 지워져도 id 는 남긴다 — §3

┌────────────────────────┐        ┌──────────────────┐
│         Order          │ 1    N │    OrderItem     │
├────────────────────────┤────────├──────────────────┤
│ id                 PK  │        │ id           PK  │
│ booth_id           FK  │        │ booth_id     FK  │
│ kiosk_id           FK  │        │ order_id     FK  │
│ service_date           │        │ menu_item_id FK  │  nullable
│ queue_number           │        │ name_snapshot    │
│ total_amount       int │        │ price_snapshot   │
│ status                 │        │ quantity         │
│ idempotency_key    UQ  │        │ subtotal         │
│ ─── 결제 ───────────  │        └──────────────────┘
│ payment_method         │  transfer / cash · §4.8
│ cash_received      int │  현금으로 받은 금액 (nullable)
│ change_amount      int │  거스름돈 = cash_received − total_amount
│ refund_amount      int │  입금 후 취소 시 환불할 금액 (nullable)
│ refund_done       bool │  운영자가 [환불 완료] 체크
│ payer_memo             │  입금자명이 달랐을 때 운영자 메모
│ cancel_reason          │
│ called_at              │  호출 시각 · §4.5
│ ─── 문자 ───────────  │
│ phone_enc              │  암호화. 마감 후 7일 파기 · §4.10
│ notify_consent         │  수집·이용 동의 여부
│ notify_status          │  none/pending/sent/failed/skipped
│ notified_at            │
│ notify_error           │
│ ─── 시각 ───────────  │
│ created_at             │
│ paid_at                │
│ completed_at           │
│ cancelled_at           │
└────────────────────────┘

┌────────────────────────┐
│      BusinessDay       │  영업일 = [영업 시작] ~ [마감] · §4.11
├────────────────────────┤
│ booth_id          PK ┐ │
│ service_date      PK ┘ │  복합 PK. [영업 시작] 누른 날짜
│ opened_at              │
│ opened_by              │  account
│ opening_cash       int │  시작 현금 (기본 0)
│ closed_at              │  NULL = 영업 중
│ closed_by              │  account
│ counted_cash       int │  마감 때 센 현금 (nullable)
│ expected_cash      int │  마감 때 계산한 예상 시재 (nullable)
│ cash_note              │  차액 메모
│ phone_purge_at         │  = closed_at + 7일 · §4.10
└────────────────────────┘

┌────────────────────────┐
│     QueueCounter       │  대기번호 원자적 발급 · §5
├────────────────────────┤
│ booth_id          PK ┐ │
│ service_date      PK ┘ │  복합 PK
│ last_number        int │
└────────────────────────┘

┌────────────────────────┐
│    NotifyCounter       │  부스별·일자별 알림 발송 수 · §4.10
├────────────────────────┤
│ booth_id          PK ┐ │
│ service_date      PK ┘ │  복합 PK
│ sent_count         int │
└────────────────────────┘

┌────────────────────────┐
│     WebhookEvent       │  그로블 웹훅 원본 보관 · §4.4
├────────────────────────┤
│ id                 PK  │
│ groble_event_id    UQ  │  중복 처리 차단
│ event_type             │
│ occurred_at            │  순서 판단 기준
│ seller_reference       │  nullable (취소·환불엔 없음)
│ merchant_uid           │
│ raw_payload      jsonb │
│ processed_at           │  nullable = 미처리
│ process_error          │
│ received_at            │
└────────────────────────┘

┌────────────────────────┐
│      SuperAdmin        │  부스 쪽과 FK 없음. 물리적으로 분리
├────────────────────────┤
│ id                 PK  │
│ email              UQ  │
│ password_hash          │
│ totp_secret_enc        │
│ recovery_codes_enc     │
│ last_login_at          │
│ created_at             │
└────────────────────────┘
```

---

## 3. 이전 설계에서 바뀐 것

| 항목 | 이전 | 지금 | 이유 |
|---|---|---|---|
| `Festival` | 최상위 계층 | 삭제 | 셀프서비스에서 축제 그룹핑 불필요 |
| **`Tenant`** | **격리 경계 (Booth 부모)** | **삭제. `Booth`가 대신** | **부스가 하나로 확정** |
| `invite_token` | 온보딩 핵심 | 삭제 | 팀이 직접 가입 |
| `pin_hash` | 부스 인증 | 삭제 | → `Account.password_hash` |
| `Kiosk` | 없음 | 신설 + **`mode` 추가** | 주문용 / 호출 디스플레이용 구분 |
| `AuditLog` | 없음 | 신설 | 슈퍼어드민 행위 추적 |
| `AuditLog.booth_id` FK | `ON DELETE SET NULL` | **FK 없음** (컬럼 유지) · 2026.09.10 | SET NULL 은 UPDATE 라 수정 금지 트리거에 막혀 **감사 기록이 있는 부스를 지울 수 없었다.** 그리고 SET NULL 은 누구의 기록이었는지를 지운다 |
| `Session` · `PasswordReset` | 없음 | **신설** · 2026.09.10 | 즉시 무효화가 되는 세션 · 비밀번호 재설정 링크 · §4.13 |
| `QueueCounter` | 없음 (`MAX+1`) | 신설 | 동시성 사고 방지 · §5 |
| `WebhookEvent` | 없음 | **신설** | 그로블 웹훅 원본 보관 · §4.4 |
| `seller_reference` | 없음 | **신설** | 결제 ↔ 부스 연결 · §4.3 |
| `called_at` | 없음 | **신설** | 호출 디스플레이 · §4.5 |
| `BusinessDay` | 없음 (영업일 시작 시각 설정으로 계산) | **신설** | [영업 시작]·[마감] 버튼으로 영업일을 연다. 시재 관리 · §4.11 |
| 입금 제한 시간 · 만료 상태 (컬럼 2개 + 상태 1개) | 있음 | **삭제** | 입금 제한 시간 없음. 미결제는 마감 일괄 취소 ([DECISIONS D-060](DECISIONS.md)) |
| 주문 자유 입력 메모 컬럼 | 있음 | **삭제** | 손님 자유 입력 없음 (D-059) |
| `payment_method` 외 현금 컬럼 4개 | 없음 | **신설** | 현금 결제 · 거스름돈 · 환불 기록 (D-067) |
| `booth.simple_mode` | 있음 (boolean) | **삭제 → `order_steps`** | 주문 처리 단계 3·2·1 선택 ([DECISIONS D-075](DECISIONS.md)) |
| `booth.list_mode` · `booth.page_size` | 없음 | **신설** | 주문 목록 스크롤 / 페이지 나누기 ([DECISIONS D-078](DECISIONS.md)) |
| `booth` 소속 6컬럼 | 없음 | **신설** (2026.09.16 · `0018`) | 가입 때 고른 학교·학과·행사 ([DECISIONS D-093](DECISIONS.md)) |

---

## 4. 테이블 상세

### 4.1 Booth

`status` 의미:

| 상태 | 뜻 |
|---|---|
| `setup` | 가입은 했으나 계좌 또는 메뉴가 미완 |
| `active` | 주문 접수 가능 |
| `closed` | 운영 종료 (팀이 직접) |
| `suspended` | 약관 위반 등으로 슈퍼어드민이 정지 |
| `deleting` | 마지막 owner가 탈퇴를 확정해 외부 구독 해지·데이터 파기를 처리 중. 주문·기기·일반 설정 전부 차단 |

**운영 설정 3개** (2026.09.09 · [DECISIONS D-075 · D-078](DECISIONS.md))

| 컬럼 | 타입 | 기본 | 뜻 |
|---|---|---|---|
| `order_steps` | `smallint` (1·2·3) | **3** | 주문 처리 단계. `PENDING` 에서 어디로 나가는지를 정한다 — 3 → `PAID` · 2 → `PREPARING` · 1 → `COMPLETED` ([06 §1.2](06-flows.md)) |
| `list_mode` | `enum('scroll','pages')` | **`scroll`** | 주문 목록을 이어 붙일지 페이지로 나눌지 |
| `page_size` | `int` | **20** | `list_mode = 'pages'` 일 때 한 페이지 건수 |

`simple_mode`(boolean) 는 **삭제한다.** 켜고 끄는 두 값으로는 「조리는 하는데 [조리 시작] 버튼이 필요 없는」
부스를 담을 수 없었다. `order_steps = 1` 이 옛 `simple_mode = true` 에 해당한다.

**소속 6개** (2026.09.16 · `drizzle/0018_booth_affiliation.sql` · [DECISIONS D-093](DECISIONS.md))

| 컬럼 | 타입 | 뜻 |
|---|---|---|
| `event_kind` | `enum('school','other')` · NULL | 학교 축제 / 다른 축제·행사. NULL 은 이 기능 전에 만든 부스뿐 |
| `school_code` | `text` · NULL | 목록 학교 코드 (`U`+대학알리미 7자리 · `M`+수동). **직접 입력이면 NULL** |
| `school_name` | `text` · NULL | 목록에서 골라도 **그때 이름을 복사**해 둔다 (교명 변경·폐교 뒤에도 표시). 직접 입력이면 친 그대로 · 1~60자 |
| `school_kind` | `text` (`univ`·`college`) · NULL | 목록 학교만 |
| `department` | `text` · NULL | 학과·동아리 · 학교 축제만 · 1~40자 |
| `event_name` | `text` · NULL | 행사 이름 · 다른 행사만 · 1~40자 |

- 학교 목록은 DB 가 아니라 `lib/schools/schools.json` 스냅숏이다 (로그인 전 검색에 DB·인증 예외가 필요 없게).
- 모순 값은 CHECK 7개가 막는다 (학교 축제인데 학교 없음 · 다른 행사인데 학교 있음 · 코드 모양 등).
- **가입 뒤 바꾸지 않는다** — `account`·`kiosk` 행위자의 UPDATE 를 트리거 `booth_affiliation_update` 가 거부한다.
- 인덱스: `booth_school_code_idx`(학교 단위 집계) · `booth_school_unlisted_idx`(관리자 「목록에 없는 학교」).

**`order_steps` 를 영업 중에 바꿔도 진행 중인 주문은 막히지 않는다** — `PAID → COMPLETED` 가 항상 열려 있다
([06 §1.5](06-flows.md) 구제 경로).

영업일 기준 시각 설정은 없다. 영업일은 `business_day` 를 [영업 시작] 으로 여는 것이다 (§4.11).
자정을 넘겨도 마감 전까지 같은 영업일이므로 02시 주문이 전날에 속하는 문제는 그대로 풀린다.

### 4.2 계좌번호 — 조건부 저장

**선택 입력**이다. QR만 등록해도 서비스가 동작한다.

| 규칙 | 내용 |
|---|---|
| 암호화 저장 | 애플리케이션 레벨. DB 유출 시에도 평문 노출 없음 |
| 조회 제한 | 키오스크 결제 화면과 자기 부스 어드민만 — **둘 다 전체 표시.** 슈퍼어드민은 마스킹만 ([DECISIONS D-061](DECISIONS.md)) |
| 로그 금지 | 어떤 로그·감사 기록에도 남기지 않는다 |
| 수정 권한 | `owner`만. **슈퍼어드민도 수정 불가** ([04 §2.1](04-tenancy-security.md)) |
| 파기 | 구독 만료 +90일 |

**저장하는 이유 두 가지**

1. **QR은 앱에 종속적이다.** 토스에서 발급한 QR은 토스 링크라,
   카카오페이만 쓰는 손님은 스캔해도 원하는 앱으로 넘어가지 않을 수 있다
2. QR 스캔 자체가 실패하는 경우가 생긴다 (화면 반사, 카메라 초점)

계좌번호를 전체 표시하고 [복사] 버튼을 주면 **어느 앱에서든** 송금할 수 있다.
저장하지 않는 이득보다 송금이 깨지는 손실이 크다. → [02 §7.2.2](02-money.md)

**`qr_image_url` 주의** — 부스가 올리는 QR은 **금액이 비어 있어야 한다.**
금액이 박힌 QR을 올리면 모든 손님이 같은 금액을 송금한다. 온보딩 가이드에서 안내한다 (D-071).

### 4.3 `seller_reference` — 결제와 부스를 잇는 토큰

그로블 결제 링크에 `?ref=<이 값>`을 붙이면 웹훅으로 그대로 돌아온다.

| 규칙 | 내용 |
|---|---|
| 생성 | 부스 생성 시 1회. 추측 불가능한 랜덤값 |
| 문자셋 | `A-Za-z0-9 - _ . : = ~` 만. **base64url 사용** (표준 base64 불가) |
| 길이 | 1~128자 |
| 검증 | 그로블은 형식이 틀려도 주문을 만들어준다. **우리가 검증해야 한다** |

> **순차 ID를 넣으면 안 된다.** 남의 결제를 가로챌 수 있다.

### 4.4 `WebhookEvent` — 원본을 먼저 저장한다

그로블은 10초 안에 2xx를 요구한다. 처리 로직이 느려지면 재시도가 폭주한다.

```
① 서명 검증
② 원본을 WebhookEvent에 그대로 저장   ← groble_event_id 유니크로 중복 차단
③ 즉시 200 반환                       ← 여기까지 10초 내
④ (비동기) processed_at이 비어있는 것을 처리
```

**받는 것과 처리하는 것을 분리한다.** 처리 중 버그가 나도 원본이 남아 재처리할 수 있다.

`Subscription.last_event_at` — 도착 순서가 보장되지 않으므로,
웹훅의 `occurredAt`이 이 값보다 이전이면 **무시한다.** 오래된 이벤트가 최신 상태를 덮어쓰는 것을 막는다.

### 4.5 `Order.called_at` — 호출 디스플레이용

`COMPLETED`로 바뀔 때 기록한다. 호출 화면은 **최근 호출된 N건**을 이 값 기준으로 보여준다.
`completed_at`과 같은 시각이지만, 호출 표시 시간을 따로 조정할 수 있게 분리해 둔다.

### 4.6 `Kiosk.mode` — 기기의 두 가지 역할

| `mode` | 화면 | 용도 |
|---|---|---|
| `order` | K1~K3 | 손님이 주문하는 기기 |
| `display` | K4 | 대기번호 호출 전용 화면 |

**페어링 방식은 동일하다.** 어드민에서 코드를 발급할 때 모드를 고르고, 나중에 바꿀 수도 있다.
여유 기기 1대를 호출 화면으로 돌리는 것이 기본 사용법이다.

### 4.10 문자 알림 — 전화번호는 마감 후 7일까지만 보관한다

**손님 개인정보를 수집하는 유일한 지점이다.** 최소한으로 다룬다. → [11 §2.2](11-legal-privacy.md)

| 컬럼 | 규칙 |
|---|---|
| `phone_enc` | **애플리케이션 레벨 암호화.** 평문 저장 금지. **조회는 account(staff·owner)가 기본**이고, 슈퍼어드민은 목록에서 마스킹만 보고 사유를 남긴 1건만 공개한다(D-079) — API 응답에서 kiosk·superadmin 목록에는 내려주지 않는다 (D-064) |
| `notify_consent` | 동의 없이는 입력 자체가 안 된다 |
| `notify_status` | `none`(미입력) / `pending` / `sent` / `failed` / `skipped`(한도 소진) |
| `notified_at` | 발송 시각 |
| `notify_error` | 실패 사유. **전화번호는 절대 안 남긴다** |

**파기 규칙** — 발송 여부와 무관하다. 운영자가 손님에게 연락할 수 있어야 하므로 발송 후에도 남긴다.

```
마감한 영업일     →  business_day.phone_purge_at (= closed_at + 7일) 에 그 영업일 주문의 phone_enc = NULL
마감 안 한 영업일 →  주문일(service_date) + 7일 에 강제 NULL
```

파기 잡이 실패하면 재시도한다. **7일이 지난 번호는 잡이 돌기 전이라도 조회 API 에서 반환하지 않는다.**

**전화번호는 어떤 로그·감사 기록에도 남기지 않는다.**

#### 한도 관리 — `NotifyCounter`

알리고 개인 계정은 **계정 전체 하루 500통**이 상한이다 ([DECISIONS D-028](DECISIONS.md)).
모든 부스가 이 500건을 나눠 쓰므로 부스별 한도를 둔다.

```sql
-- 발송 직전 원자적으로 증가시키고 한도를 확인한다
INSERT INTO notify_counter (booth_id, service_date, sent_count)
VALUES ($1, $2, 1)
ON CONFLICT (booth_id, service_date)
DO UPDATE SET sent_count = notify_counter.sent_count + 1
RETURNING sent_count;
-- 반환값이 booth.notify_daily_limit 을 넘으면 발송하지 않고 skipped 처리
```

대기번호와 같은 원자적 UPSERT 방식이다 (§5). 동시 발송에도 한도가 정확히 지켜진다.

> **한도를 넘어도 주문은 정상 진행된다.** 알림만 건너뛴다. ([DECISIONS D-029](DECISIONS.md))

**요금** — 문자는 유료 크레딧이다 ([DECISIONS D-065](DECISIONS.md)). 크레딧 잔량 컬럼(`notify_credit`)은 Phase 2 에 추가한다.
Phase 1 에는 `notify_daily_limit`(하루 발송 상한, 기본 100) 만 있다.

### 4.7 MenuItem

> **부스 하나에 메뉴 항목은 여러 개다.** `Booth : MenuItem = 1 : N`.
> "구독 1건 = 부스 1개"에서 하나인 것은 **판매 채널 단위**이지 그 내용물이 아니다.
> **메뉴 개수는 어떤 플랜에서도 제한하지 않는다.**

- `price` — **원 단위 정수.** 소수점을 쓰지 않는다
- `is_active` — 소프트 삭제. 과거 주문이 참조하므로 하드 삭제하지 않는다
- `sort_order` — 드래그로 순서 변경. 표시 순서를 팀이 정한다
- `image_url` — 메뉴 사진. **MVP 에 포함** (PNG/JPG 5MB, 업로드 파이프라인은 QR 과 동일 — [04 §8.1](04-tenancy-security.md)). 없으면 이름만 표시 (D-063)
- 메뉴 옵션(맵기·사이즈)은 **Phase 2**

### 4.8 Order

- `service_date` — **열린 `business_day` 의 값을 복사**한다. 시각 계산이 아니다. 열린 영업일이 없으면 주문 생성을 거부한다 (409)
- `idempotency_key` — 키오스크가 주문마다 만드는 UUID. `(booth_id, idempotency_key)` 유니크
- `payment_method` — enum `payment_method('transfer', 'cash')` NOT NULL. 손님이 K2 에서 고른다. 기본값은 `'transfer'` 지만 화면에서는 기본 선택이 없다.
  **`PENDING` 뿐 아니라 `PAID` · `PREPARING` 에서도 UPDATE 할 수 있다** (2026.09.09 · [DECISIONS D-076](DECISIONS.md)).
  컬럼이 늘지는 않고 저장소 함수만 바뀐다. **이체로 되돌릴 때 `cash_received` · `change_amount` 를 `NULL` 로 만든다** —
  그래야 시재 계산식(§4.11)에서 자동으로 빠진다. `COMPLETED` · `CANCELLED` 에서는 서버가 거부한다 (409)
- `cash_received` · `change_amount` — [현금 받음] 때 기록. `change_amount = cash_received − total_amount`. **정수 연산만.** 받은 금액 < 주문 금액은 서버에서도 거부
- `refund_amount` — `PAID`/`PREPARING` 에서 취소될 때 `= total_amount`. 현금·이체 공통. `refund_done` 은 운영자가 [환불 완료] 를 눌렀을 때 true
- `payer_memo` — 입금자명이 대기번호와 달랐을 때 운영자가 남기는 메모
- `cancelled_at` — `CANCELLED` 전이 시각. 마감 일괄 취소도 같은 컬럼
- 제한 시간 컬럼은 없다. 손님 자유 입력 메모 컬럼도 없다 ([DECISIONS D-059 · D-060](DECISIONS.md))

### 4.9 OrderItem

> **스냅샷 저장이 핵심이다.** 메뉴 가격이 축제 중 바뀌어도 과거 주문 금액이 변하면 안 된다.
> 정산 분쟁을 막는 장치다. `menu_item_id`는 참조용이며 nullable이다.

### 4.11 BusinessDay — 영업일은 버튼으로 연다

**2026.09.09 신설** ([DECISIONS D-068](DECISIONS.md)). 운영자가 [영업 시작] 을 누르면 한 행이 생기고, [마감] 이 닫는다.

```
business_day
  booth_id        FK  ┐ 복합 PK
  service_date    date┘
  opened_at       timestamptz NOT NULL
  opened_by       uuid (account)
  opening_cash    int NOT NULL default 0     시작 현금
  closed_at       timestamptz nullable       NULL = 영업 중
  closed_by       uuid (account)
  counted_cash    int nullable               마감 때 센 실제 현금
  expected_cash   int nullable               마감 때 계산해 저장
  cash_note       text nullable              차액 메모
  phone_purge_at  timestamptz nullable       = closed_at + 7일
```

| 규칙 | 내용 |
|---|---|
| `service_date` | **[영업 시작] 을 누른 날짜** (Asia/Seoul). 자정을 넘겨도 마감 전까지 같은 영업일 |
| 열린 영업일 | 부스당 **최대 1개.** 부분 유니크 인덱스 `(booth_id) WHERE closed_at IS NULL` (§6) |
| 대기번호 | `queue_counter` 는 그대로 `(booth_id, service_date)`. 영업 시작 = 새 `service_date` = **1부터** |
| 주문 | `order.service_date` 는 열린 영업일의 값을 복사. 안 열려 있으면 **주문 생성 거부 (409)** |
| 같은 날 재개 | 마감 후 같은 날 다시 열면 PK 충돌 → 같은 행을 **다시 연다** (`closed_at = NULL`). 대기번호 이어서 |
| 마감 조건 | `PAID` · `PREPARING` 주문이 있으면 **409.** `PENDING` 은 마감이 일괄 취소한다 |
| 권한 | staff · owner 모두 열고 닫을 수 있다 ([04 §2](04-tenancy-security.md)) |

**예상 시재** (마감 때 계산해 `expected_cash` 에 저장)

```
예상 시재 = 시작 현금
         + Σ (payment_method='cash' 인 PAID·PREPARING·COMPLETED 의 cash_received − change_amount)
         − Σ (payment_method='cash' 인 CANCELLED 중 refund_done 인 것의 refund_amount)
```

```sql
SELECT bd.opening_cash
     + COALESCE(SUM(o.cash_received - o.change_amount)
         FILTER (WHERE o.payment_method = 'cash'
                   AND o.status IN ('PAID','PREPARING','COMPLETED')), 0)
     - COALESCE(SUM(o.refund_amount)
         FILTER (WHERE o.payment_method = 'cash'
                   AND o.status = 'CANCELLED' AND o.refund_done), 0)
FROM business_day bd
LEFT JOIN "order" o ON o.booth_id = bd.booth_id AND o.service_date = bd.service_date
WHERE bd.booth_id = $1 AND bd.service_date = $2
GROUP BY bd.opening_cash;
```

계좌이체 매출은 시재와 무관하다. 차액(`counted_cash − expected_cash`)은 막지 않고 메모만 받는다. → [06 §3.4](06-flows.md)

**결제 방법이 바뀌면 이 식에 자동으로 반영된다** ([DECISIONS D-076](DECISIONS.md)).
이체 → 현금이면 `cash_received` 가 채워져 더해지고, 현금 → 이체면 `cash_received` 를 `NULL` 로 비웠기 때문에 빠진다.
**별도 보정 컬럼이 필요 없다.**

### 4.12 감사 로그 — 주문에 대해 무엇을 남기나

**2026.09.09 신설** ([DECISIONS D-079](DECISIONS.md)).
「주문 상태 변경을 감사 로그에 남긴다」가 지금까지 어디에도 명시돼 있지 않았다. 못박는다.
슈퍼어드민 주문 상세(S2)가 이 기록 위에서 동작한다 — **기록이 없으면 볼 것도 없다.**

| 남기는 것 | `before` / `after` |
|---|---|
| 상태 전이 (전부) | `status` |
| **결제 방법 변경** | `payment_method` |
| 현금 수령 | `cash_received` · `change_amount` |
| 취소 | `status` · `cancel_reason` |
| 환불 완료 | `refund_done` |
| 영업 시작 · 마감 | `business_day` |
| **슈퍼어드민의 전화번호 조회** | 값은 남기지 않는다. **행위 · 사유 · 시각 · IP 만** |

**전화번호·계좌번호는 `before`/`after` 에 넣지 않는다** (기존 규칙 유지 · [04 §9.2](04-tenancy-security.md)).

---

### 4.13 Session · PasswordReset — 인증 (2026.09.10)

```
Session                               PasswordReset
  id            PK                      id            PK
  booth_id      FK  ★ 부스는 여기서     booth_id      FK
  account_id    FK                      account_id    FK
  token_hash    UQ  HMAC · 원문 없음    token_hash    UQ  HMAC · 원문 없음
  expires_at        30일                expires_at        30분
  last_seen_at      5분마다만 갱신      used_at           1회용
  revoked_at        즉시 무효화         requested_ip
  ip · user_agent                       created_at
  created_at
```

| 규칙 | 왜 |
|---|---|
| **세션의 부스는 `session.booth_id` 에서 읽는다** (`account.booth_id` 아님) | 지금은 1계정 = 1부스. 여러 부스로 넘어갈 때 조인 테이블만 붙이면 되게 길을 남겼다 |
| **토큰은 HMAC 해시만** | DB 가 새도 세션을 쓸 수 없다. 키(`SESSION_SECRET`)를 바꾸면 전부 즉시 무효 |
| **UPDATE 는 컬럼 단위** — session 은 `revoked_at`·`last_seen_at`, password_reset 은 `used_at` 만 | 누가 로그인한 세션인지(`account_id`)를 **누구도** 바꿀 수 없다. 바뀌면 남의 세션을 뺏는다 |
| **account 는 세션을 SELECT·UPDATE 만** (INSERT 없음) | 만들 수 있으면 staff 가 토큰을 스스로 정해 owner 세션을 심는다. 세션은 로그인(system)만 만든다 |
| **password_reset 은 system 만** | account·kiosk·superadmin 모두 0행 |

> 두 테이블은 `drizzle-kit push` 가 아니라 **손으로 쓴 `drizzle/0003_auth.sql`** 로 만든다.
> RLS 가 걸린 DB 에 push 하면 정책이 전부 지워진다 → `08` §13.1.4

---

### 4.14 WithdrawalRequest · LegalBillingRecord — 탈퇴 (2026.09.11 구현)

부스 삭제는 `DELETE booth` 한 줄로 시작하지 않는다. 구독 해지와 파일 삭제는 DB 트랜잭션에 묶을 수 없으므로,
**재시도 가능한 탈퇴 작업 원장**이 먼저 필요하다.

```
WithdrawalRequest                 LegalBillingRecord
──────────────────────────────    ──────────────────────────────────
id                       PK       id                         PK
booth_id                 ※       former_booth_id            ※
account_id · booth_id     ※       withdrawal_request_id
scope · mode · status             provider · provider_ref
purge_at                          plan · status
recovery_token_hash       UQ      period_start · period_end
idempotency_key            UQ      retention_until
attempts · last_error_code        created_at
```

`※`는 **FK가 아니다.** 부스·계정이 사라진 뒤에도 탈퇴 완료와 법정 보존을 증명해야 하기 때문이다.

| 테이블 | 접근 | 보존 | 원칙 |
|---|---|---|---|
| `withdrawal_request` | 본인은 요청·상태 조회, `system`은 처리, 운영자는 상태 필드만 SQL 조회 | 운영 원장 정책 확정 전 유지 | 직접 식별정보와 원문 오류를 넣지 않는다 |
| `legal_billing_record` | `system` 처리, 읽기 전용 운영 경로 | 현재 5년 | provider 거래 식별자와 기간만 보존 |

상태는 `pending → processing → completed`, 복구는 `pending → cancelled`, 실패는 `processing → failed`다.
QR·메뉴 사진 삭제 연동 전에는 외부 URL이 있는 부스 탈퇴를 차단한다.

#### 부스 삭제의 실제 범위

| 데이터 | 동작 |
|---|---|
| `account`·`session`·`password_reset` | 부스 삭제 CASCADE. 모든 로그인 즉시 무효 |
| `subscription`·`kiosk`·`menu_item`·`order`·`order_item`·`business_day`·카운터 | 부스 삭제 CASCADE |
| QR·메뉴 사진 | DB CASCADE로는 안 지워진다. `asset_keys` 기준 Storage API 삭제 후 재조회로 0건 확인 |
| `audit_log` | FK가 없어 사건 뼈대는 남는다. 탈퇴 전용 함수로 개인 식별 필드만 비식별화 |
| `webhook_event` | 원본 90일 정책 유지. 탈퇴한 부스의 후속 이벤트는 상태를 되살리지 않고 보존용 거래기록에만 반영 |
| 법정 보존 거래기록 | `legal_billing_record`로 먼저 분리한 뒤 활성 `subscription` 삭제 |

삭제 트랜잭션은 부스 행을 `FOR UPDATE`로 잠근 뒤 **열린 영업일·진행 주문·미완료 환불을 다시 확인**한다.
화면에서 먼저 검사했더라도 키오스크 주문이 그 사이 들어올 수 있기 때문이다. `deleting` 전환과 주문 생성의
경합 테스트가 이 설계의 합격선이다 ([09](09-reliability.md)).

---

## 5. 대기번호 발급 — 동시성

### 5.1 이전 설계의 문제

이전 문서는 `SELECT MAX(queue_number) + 1 ... FOR UPDATE`를 제안했다.
**키오스크 2대가 동시에 주문하면 같은 번호가 나올 수 있다** — `FOR UPDATE`는 이미 존재하는 행을 잠그지,
"아직 없는 행"을 잠그지 못한다 (팬텀 리드).

### 5.2 채택 방식 — 원자적 UPSERT

```sql
INSERT INTO queue_counter (booth_id, service_date, last_number)
VALUES ($1, $2, 1)
ON CONFLICT (booth_id, service_date)
DO UPDATE SET last_number = queue_counter.last_number + 1
RETURNING last_number;
```

**단일 원자적 문장이다.** 동시 요청이 와도 DB가 직렬화하므로 중복이 나올 수 없다.
락 대기도 짧아 피크타임 성능에도 유리하다.

### 5.3 규칙

- **영업 시작마다 1부터** 증가 (`service_date` 가 곧 영업일. §4.11)
- **취소된 번호는 재사용하지 않는다** (혼동 방지)
- 999 도달 시 1로 순환하고 운영자에게 경고 (세 자리를 넘으면 입금자명으로 쓰기 불편하다)

### 5.4 반드시 테스트한다

동시 요청 100건을 던져 **중복 번호가 0건**인지 확인한다. → [09 §3](09-reliability.md)

---

## 6. 인덱스

```sql
-- 격리: 거의 모든 조회의 선두 컬럼
CREATE INDEX idx_menuitem_booth      ON menu_item(booth_id);
CREATE INDEX idx_order_booth         ON "order"(booth_id);

-- 주문 큐 조회 (가장 빈번)
CREATE INDEX idx_order_booth_status  ON "order"(booth_id, status, created_at DESC);

-- 조리 현황 집계 (B2) — PAID·PREPARING만
CREATE INDEX idx_order_cooking       ON "order"(booth_id, status)
  WHERE status IN ('PAID','PREPARING');

-- 호출 디스플레이 (K4)
CREATE INDEX idx_order_called        ON "order"(booth_id, called_at DESC)
  WHERE called_at IS NOT NULL;

-- 전화번호 파기 (마감 후 7일) — 영업일 단위
CREATE INDEX idx_bday_phone_purge    ON business_day(phone_purge_at)
  WHERE phone_purge_at IS NOT NULL;

-- 열린 영업일은 부스당 1개
CREATE UNIQUE INDEX idx_bday_open    ON business_day(booth_id) WHERE closed_at IS NULL;

-- 대기번호
CREATE UNIQUE INDEX idx_order_queue  ON "order"(booth_id, service_date, queue_number);

-- 멱등키
CREATE UNIQUE INDEX idx_order_idem   ON "order"(booth_id, idempotency_key);

-- 메뉴 표시
CREATE INDEX idx_menuitem_sort       ON menu_item(booth_id, sort_order) WHERE is_active;

CREATE INDEX idx_orderitem_order     ON order_item(order_id);
CREATE UNIQUE INDEX idx_booth_slug   ON booth(slug);
CREATE UNIQUE INDEX idx_booth_ref    ON booth(seller_reference);
CREATE UNIQUE INDEX idx_kiosk_token  ON kiosk(token_hash);
CREATE INDEX idx_audit_booth_time    ON audit_log(booth_id, created_at DESC);
CREATE INDEX idx_audit_actor_time    ON audit_log(actor_type, actor_id, created_at DESC);
CREATE UNIQUE INDEX idx_webhook_evt  ON webhook_event(groble_event_id);
CREATE INDEX idx_webhook_pending     ON webhook_event(received_at) WHERE processed_at IS NULL;
```

`idx_order_booth_status`가 가장 중요하다. 주문 큐가 2초마다 조회한다.
`idx_order_cooking`은 조리 현황 화면(B2)이 반복 조회하는 부분 인덱스다.
만료 판정 인덱스는 없다 — 만료 상태 자체가 없으므로 (D-060).

---

## 7. RLS 정책

### 7.1 원칙

> **애플리케이션 코드에서 `booth_id` 조건을 한 번만 빠뜨려도 데이터가 샌다.
> 사람은 반드시 실수하므로, DB가 거부하도록 만든다.**

### 7.2 세션 컨텍스트

```sql
SET LOCAL app.actor_type = 'account';   -- account | kiosk | superadmin | system
-- 구현은 app.account_id · app.account_role · app.kiosk_id · app.superadmin_id 도 쓴다 (lib/db/tx.ts)
SET LOCAL app.booth_id   = '<uuid>';
SET LOCAL app.kiosk_mode = 'order';     -- 키오스크일 때만: order | display
```

**`Tenant`가 사라지면서 컨텍스트 변수가 하나 줄었다.** 확인할 것이 `booth_id` 하나다.

### 7.3 정책

> **정본은 `drizzle/0001_rls.sql`** 이다 (정책 수는 `scripts/lib/migrations.ts` 의 `EXPECTED_POLICIES`). 아래 SQL 은 설계 당시 요약이라 다르다:
> `order` 는 account 가 SELECT·UPDATE, superadmin 은 SELECT 만 · 키오스크 자기 주문 읽기 정책 추가 · `order_item` system 읽기(2026.09.14, 정합성 감시용).

```sql
ALTER TABLE "order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order" FORCE ROW LEVEL SECURITY;   -- 테이블 소유자에게도 적용

-- 팀 계정: 자기 부스 전체
CREATE POLICY order_account ON "order"
  FOR ALL
  USING (
    current_setting('app.actor_type', true) = 'account'
    AND booth_id = current_setting('app.booth_id', true)::uuid
  );

-- 주문용 키오스크: 자기 부스에 주문 생성만. 목록 조회는 불가
CREATE POLICY order_kiosk_insert ON "order"
  FOR INSERT
  WITH CHECK (
    current_setting('app.actor_type', true) = 'kiosk'
    AND current_setting('app.kiosk_mode', true) = 'order'
    AND booth_id = current_setting('app.booth_id', true)::uuid
  );

-- 호출 디스플레이: 자기 부스의 호출 대상만 읽기
CREATE POLICY order_kiosk_display ON "order"
  FOR SELECT
  USING (
    current_setting('app.actor_type', true) = 'kiosk'
    AND current_setting('app.kiosk_mode', true) = 'display'
    AND booth_id = current_setting('app.booth_id', true)::uuid
    AND status IN ('PAID','PREPARING','COMPLETED')
  );

-- 슈퍼어드민: 전역. 별도 DB 롤로 분리해 실수로 섞이지 않게 한다
CREATE POLICY order_superadmin ON "order"
  FOR ALL
  USING (current_setting('app.actor_type', true) = 'superadmin');
```

동일 패턴을 `menu_item`, `order_item`, `kiosk`, `audit_log`, `subscription`에 적용한다.

**`business_day` 는 키오스크가 읽을 수 있어야 한다** — 영업일이 열려 있는지 확인해 K5 화면을 띄우기 위해서다.

```sql
ALTER TABLE business_day ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_day FORCE ROW LEVEL SECURITY;

-- 팀 계정: 자기 부스 전체 (열기·닫기·시재)
CREATE POLICY bday_account ON business_day
  FOR ALL
  USING (
    current_setting('app.actor_type', true) = 'account'
    AND booth_id = current_setting('app.booth_id', true)::uuid
  );

-- 키오스크 (order · display 모두): 자기 부스 영업일 SELECT 만
CREATE POLICY bday_kiosk_select ON business_day
  FOR SELECT
  USING (
    current_setting('app.actor_type', true) = 'kiosk'
    AND booth_id = current_setting('app.booth_id', true)::uuid
  );

-- 슈퍼어드민: 전역
CREATE POLICY bday_superadmin ON business_day
  FOR ALL
  USING (current_setting('app.actor_type', true) = 'superadmin');
```

> **호출 디스플레이 정책 주의.** 대기번호와 상태만 보여주면 되므로
> 애플리케이션에서 **금액·메뉴명·결제 방법·전화번호를 반환하지 않는다.** 공개 화면에 걸리는 기기이기 때문이다.

> **전화번호는 컬럼 단위 제한이다.** RLS 는 행 단위이므로 `phone_enc` 는 API 에서 거른다 —
> account(staff·owner) 응답에 복호화해 내려주고, kiosk 응답에는 넣지 않는다. 슈퍼어드민은 사유를 남긴 1건 공개만 한다 (§4.10 · D-079).

### 7.4 RLS는 테스트로 증명한다

**정책을 작성했다고 동작을 보장하지 않는다.**

- 부스 A 세션으로 부스 B의 모든 테이블 조회 → 0행
- 주문용 키오스크 세션으로 주문 목록 조회 → 거부
- 호출 디스플레이 세션으로 주문 생성 → 거부
- 키오스크 세션으로 다른 부스에 주문 생성 → 거부
- 세션 변수 미설정 상태로 조회 → 0행 (기본 거부)
- 키오스크 세션으로 `business_day` INSERT/UPDATE → 거부. SELECT 는 자기 부스만
- 부스 A 세션으로 부스 B 의 `business_day` 조회 → 0행

---

## 8. 조리 현황 집계 쿼리 (B2 조리 탭)

조리 탭 상단의 **메뉴별 집계 요약**이 쓰는 핵심 쿼리다. 이 요약만은 그대로 조회 전용이다 ([DECISIONS D-077](DECISIONS.md)). → [07 §4](07-screens.md)

```sql
-- 지금 만들어야 할 메뉴를 품목별로 합산. 숫자 두 개만 — 대기 시간은 계산하지 않는다 (D-062)
SELECT
  oi.name_snapshot,
  SUM(oi.quantity) FILTER (WHERE o.status = 'PAID')      AS 조리_대기,
  SUM(oi.quantity) FILTER (WHERE o.status = 'PREPARING') AS 조리중
FROM "order" o
JOIN order_item oi ON oi.order_id = o.id
WHERE o.booth_id = $1
  AND o.service_date = $2
  AND o.status IN ('PAID', 'PREPARING')
GROUP BY oi.name_snapshot
ORDER BY 조리_대기 DESC NULLS LAST;
```

`idx_order_cooking` 부분 인덱스가 이 쿼리를 받는다.
주문 탭과 같은 2초 주기로 폴링하지만, **응답이 작아서(품목 수만큼) 부담이 없다.**

**2단계 부스는 `조리_대기` 가 항상 0 이다** — `PAID` 상태 자체가 없다 ([06 §1.2](06-flows.md)).
화면에서 그 열을 감춘다. **1단계 부스는 조리 탭이 없으므로 이 쿼리를 부르지 않는다.**

---

## 9. 데이터 보존 및 파기

| 데이터 | 보존 | 파기 |
|---|---|---|
| 주문·주문항목 | 구독 만료 후 90일. **부스 전체 탈퇴 시 안전 조건 확인 후 즉시** | 상세 삭제, 집계값만 보존. 단 탈퇴 시 집계값도 활성 서비스에서는 삭제 |
| 계좌번호(암호화) | 구독 만료 후 90일 | 삭제 |
| QR 이미지 | 구독 만료 후 90일 | 삭제 |
| 팀원 계정 | 기본 7일 유예 후 (즉시 선택 가능) | 자기 계정 삭제. 마지막 owner는 부스 전체 탈퇴 절차 (D-081) |
| **손님 전화번호** | **마감 후 7일** | **`phone_purge_at` 에 NULL. 마감 안 한 영업일은 주문일 +7일** |
| 영업일(시재) | 구독 만료 후 90일 | 삭제. 집계값만 보존 |
| 감사 로그 | 1년 | 개인정보 필드 우선 마스킹 |
| **웹훅 원본** | **90일** | 삭제 (결제 식별자만 5년 보존) |
| **탈퇴 작업 원장** | 완료 후 1년 | 비식별 처리 후 삭제 |
| **법정 보존 구독 거래기록** | 계약·결제·공급 5년, 분쟁 3년 | 활성 데이터와 분리 보관 후 기한 만료 시 삭제 |
| 매출 집계값 | 무기한 | 부스와 연결을 끊은 전체 통계만. **부스별 집계는 전체 탈퇴 시 삭제** |
| 체험 부스 전체 | 24시간 | 전체 삭제 |

상세는 [11](11-legal-privacy.md).

---

## 10. 마이그레이션 순서

```
1. Booth
2. Account         (Booth FK)
3. Subscription    (Booth FK)
4. Kiosk           (Booth FK)
5. MenuItem        (Booth FK)
6. QueueCounter    (Booth FK)
7. BusinessDay     (Booth, Account FK)
8. Order           (Booth, Kiosk FK)
9. OrderItem       (Booth, Order, MenuItem FK)
10. AuditLog       (booth_id — FK 없음)
11. WebhookEvent   (독립)
11-1. Session · PasswordReset  (Booth, Account FK) — drizzle/0003_auth.sql (손으로 쓴 SQL)
12. SuperAdmin     (독립)
13. 인덱스
14. RLS 정책
15. RLS 테스트
```
