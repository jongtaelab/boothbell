# 05. 데이터 모델

> **부스벨 (BoothBell)**

> **2026.09.06 변경: `Tenant` 계층을 없앴다.** 부스 하나가 곧 구독 주체이자 격리 경계다.
> 이전 설계는 `Tenant : Booth = 1 : N`이었으나 **1 : 1로 확정**되면서 계층이 불필요해졌다.

---

## 1. 계층 구조

```
Booth  (구독한 팀 = 판매 채널 = 격리 경계)
 ├─ Account         팀원 계정 (owner / staff)
 ├─ Subscription    구독 상태
 ├─ AuditLog        감사 로그
 ├─ Kiosk           등록된 기기 (주문용 / 호출 디스플레이용)
 ├─ MenuItem        메뉴
 ├─ QueueCounter    대기번호 발급기 (일자별)
 └─ Order
     └─ OrderItem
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

```
┌────────────────────────┐
│         Booth          │  구독 주체 · 판매 채널 · 격리 경계
├────────────────────────┤
│ id                 PK  │
│ name                   │  "컴공과 주점"
│ slug               UQ  │  어드민 표시용 (공개 URL 아님)
│ status                 │  setup / active / closed / suspended
│ is_demo                │  체험 부스 플래그
│ demo_expires_at        │  체험 만료 (nullable)
│ ─── 입금 정보 ───────  │
│ account_holder         │  예금주명 (표시용)
│ bank_name              │  은행명 (표시용)
│ account_number_enc     │  암호화 저장 (nullable) · §4.2
│ qr_image_url           │  업로드한 송금 QR
│ payment_memo           │  추가 안내 문구
│ ─── 운영 설정 ───────  │
│ order_expire_sec       │  기본 300
│ simple_mode            │  PAID → COMPLETED 직행
│ business_day_start     │  영업일 기준 시각 (기본 05:00)
│ notify_enabled         │  문자 알림 사용 여부
│ notify_daily_limit     │  하루 알림 한도 (기본 100) · §4.10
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
│booth_id│ │ booth_id FK  │ │ booth_id  │ │ booth_id FK  │ │ booth_id FK  │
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
│ memo                   │        │ subtotal         │
│ idempotency_key    UQ  │        └──────────────────┘
│ payer_memo             │
│ cancel_reason          │
│ called_at              │  호출 시각 · §4.5
│ phone_enc              │  암호화. 발송 직후 삭제 · §4.10
│ notify_consent         │  수집·이용 동의 여부
│ notify_status          │  none/pending/sent/failed/skipped
│ notified_at            │
│ notify_error           │
│ created_at             │
│ expires_at             │
│ paid_at                │
│ completed_at           │
│ cancelled_at           │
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
| `QueueCounter` | 없음 (`MAX+1`) | 신설 | 동시성 사고 방지 · §5 |
| `WebhookEvent` | 없음 | **신설** | 그로블 웹훅 원본 보관 · §4.4 |
| `seller_reference` | 없음 | **신설** | 결제 ↔ 부스 연결 · §4.3 |
| `called_at` | 없음 | **신설** | 호출 디스플레이 · §4.5 |
| `business_day_start` | 없음 | **신설** | 자정 넘는 축제의 영업일 기준 |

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

`business_day_start` — 기본 05:00. 자정을 넘겨 운영하는 축제에서
**02시 주문이 전날 영업일에 속하도록** 하기 위한 기준이다. 대기번호가 자정에 리셋되면 혼란스럽다.

### 4.2 계좌번호 — 조건부 저장

**선택 입력**이다. QR만 등록해도 서비스가 동작한다.

| 규칙 | 내용 |
|---|---|
| 암호화 저장 | 애플리케이션 레벨. DB 유출 시에도 평문 노출 없음 |
| 조회 제한 | 키오스크 결제 화면과 자기 부스 어드민만. **슈퍼어드민은 마스킹만** |
| 로그 금지 | 어떤 로그·감사 기록에도 남기지 않는다 |
| 수정 권한 | `owner`만. **슈퍼어드민도 수정 불가** ([04 §2.1](04-tenancy-security.md)) |
| 파기 | 구독 만료 +90일 |

**저장하는 이유 두 가지**

1. **QR은 앱에 종속적이다.** 토스에서 발급한 QR은 토스 링크라,
   카카오페이만 쓰는 손님은 스캔해도 원하는 앱으로 넘어가지 않을 수 있다
2. QR 스캔 자체가 실패하는 경우가 생긴다 (화면 반사, 카메라 초점)

계좌번호를 마스킹 표시하고 [복사] 버튼을 주면 **어느 앱에서든** 송금할 수 있다.
저장하지 않는 이득보다 송금이 깨지는 손실이 크다. → [02 §7.2.2](02-money.md)

**`qr_image_url` 주의** — 부스가 올리는 QR은 **금액이 비어 있어야 한다.**
금액이 박힌 QR을 올리면 모든 손님이 같은 금액을 송금한다. 업로드 시 경고를 표시한다.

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

### 4.10 문자 알림 — 전화번호는 최대한 짧게 보관한다

**손님 개인정보를 수집하는 유일한 지점이다.** 최소한으로 다룬다. → [11 §2.2](11-legal-privacy.md)

| 컬럼 | 규칙 |
|---|---|
| `phone_enc` | **애플리케이션 레벨 암호화.** 평문 저장 금지 |
| `notify_consent` | 동의 없이는 입력 자체가 안 된다 |
| `notify_status` | `none`(미입력) / `pending` / `sent` / `failed` / `skipped`(한도 소진) |
| `notified_at` | 발송 시각 |
| `notify_error` | 실패 사유. **전화번호는 절대 안 남긴다** |

**파기 규칙**

```
발송 성공  →  즉시 phone_enc = NULL
발송 실패  →  재시도 1회 → 실패 확정 시 즉시 NULL
미발송     →  당일 자정 일괄 NULL
```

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

### 4.7 MenuItem

> **부스 하나에 메뉴 항목은 여러 개다.** `Booth : MenuItem = 1 : N`.
> "구독 1건 = 부스 1개"에서 하나인 것은 **판매 채널 단위**이지 그 내용물이 아니다.
> **메뉴 개수는 어떤 플랜에서도 제한하지 않는다.**

- `price` — **원 단위 정수.** 소수점을 쓰지 않는다
- `is_active` — 소프트 삭제. 과거 주문이 참조하므로 하드 삭제하지 않는다
- `sort_order` — 드래그로 순서 변경. 표시 순서를 팀이 정한다
- 메뉴 옵션(맵기·사이즈)은 **Phase 2**

### 4.8 Order

- `service_date` — `business_day_start` 기준으로 계산한 영업일
- `idempotency_key` — 키오스크가 주문마다 만드는 UUID. `(booth_id, idempotency_key)` 유니크
- `payer_memo` — 입금자명이 대기번호와 달랐을 때 운영자가 남기는 메모
- `expires_at` — `created_at + booth.order_expire_sec`

### 4.9 OrderItem

> **스냅샷 저장이 핵심이다.** 메뉴 가격이 축제 중 바뀌어도 과거 주문 금액이 변하면 안 된다.
> 정산 분쟁을 막는 장치다. `menu_item_id`는 참조용이며 nullable이다.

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

- 영업일별로 1부터 증가
- **만료·취소된 번호는 재사용하지 않는다** (혼동 방지)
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

-- 조리 현황 집계 (B9) — PAID·PREPARING만
CREATE INDEX idx_order_cooking       ON "order"(booth_id, status)
  WHERE status IN ('PAID','PREPARING');

-- 호출 디스플레이 (K4)
CREATE INDEX idx_order_called        ON "order"(booth_id, called_at DESC)
  WHERE called_at IS NOT NULL;

-- 미발송 알림 정리 (당일 자정 일괄 파기)
CREATE INDEX idx_order_notify_purge  ON "order"(service_date)
  WHERE phone_enc IS NOT NULL;

-- 대기번호
CREATE UNIQUE INDEX idx_order_queue  ON "order"(booth_id, service_date, queue_number);

-- 멱등키
CREATE UNIQUE INDEX idx_order_idem   ON "order"(booth_id, idempotency_key);

-- 만료 판정 (부분 인덱스)
CREATE INDEX idx_order_expires       ON "order"(expires_at) WHERE status = 'PENDING';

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
`idx_order_cooking`은 조리 현황 화면(B9)이 반복 조회하는 부분 인덱스다.

---

## 7. RLS 정책

### 7.1 원칙

> **애플리케이션 코드에서 `booth_id` 조건을 한 번만 빠뜨려도 데이터가 샌다.
> 사람은 반드시 실수하므로, DB가 거부하도록 만든다.**

### 7.2 세션 컨텍스트

```sql
SET LOCAL app.actor_type = 'account';   -- account | kiosk | superadmin
SET LOCAL app.booth_id   = '<uuid>';
SET LOCAL app.kiosk_mode = 'order';     -- 키오스크일 때만: order | display
```

**`Tenant`가 사라지면서 컨텍스트 변수가 하나 줄었다.** 확인할 것이 `booth_id` 하나다.

### 7.3 정책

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

> **호출 디스플레이 정책 주의.** 대기번호와 상태만 보여주면 되므로
> 애플리케이션에서 **금액·메뉴명·메모를 반환하지 않는다.** 공개 화면에 걸리는 기기이기 때문이다.

### 7.4 RLS는 테스트로 증명한다

**정책을 작성했다고 동작을 보장하지 않는다.**

- 부스 A 세션으로 부스 B의 모든 테이블 조회 → 0행
- 주문용 키오스크 세션으로 주문 목록 조회 → 거부
- 호출 디스플레이 세션으로 주문 생성 → 거부
- 키오스크 세션으로 다른 부스에 주문 생성 → 거부
- 세션 변수 미설정 상태로 조회 → 0행 (기본 거부)

---

## 8. 조리 현황 집계 쿼리 (B9)

새 화면이 쓰는 핵심 쿼리다. → [07 §4](07-screens.md)

```sql
-- 지금 만들어야 할 메뉴를 품목별로 합산
SELECT
  oi.name_snapshot,
  SUM(oi.quantity) FILTER (WHERE o.status = 'PAID')      AS 대기,
  SUM(oi.quantity) FILTER (WHERE o.status = 'PREPARING') AS 조리중,
  MIN(o.paid_at)                                          AS 가장_오래_기다린_주문
FROM "order" o
JOIN order_item oi ON oi.order_id = o.id
WHERE o.booth_id = $1
  AND o.service_date = $2
  AND o.status IN ('PAID', 'PREPARING')
GROUP BY oi.name_snapshot
ORDER BY 대기 DESC NULLS LAST;
```

`idx_order_cooking` 부분 인덱스가 이 쿼리를 받는다.
주문 큐와 같은 2초 주기로 폴링하지만, **응답이 작아서(품목 수만큼) 부담이 없다.**

---

## 9. 데이터 보존 및 파기

| 데이터 | 보존 | 파기 |
|---|---|---|
| 주문·주문항목 | 구독 만료 후 90일 | 상세 삭제, 집계값만 보존 |
| 계좌번호(암호화) | 구독 만료 후 90일 | 삭제 |
| QR 이미지 | 구독 만료 후 90일 | 삭제 |
| 팀원 계정 | 탈퇴 시 즉시 | 삭제 |
| **손님 전화번호** | **발송 직후까지** | **즉시 삭제. 미발송분은 당일 자정** |
| 감사 로그 | 1년 | 개인정보 필드 우선 마스킹 |
| **웹훅 원본** | **90일** | 삭제 (결제 식별자만 5년 보존) |
| 매출 집계값 | 무기한 | 개인정보 아님 |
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
7. Order           (Booth, Kiosk FK)
8. OrderItem       (Booth, Order, MenuItem FK)
9. AuditLog        (Booth FK)
10. WebhookEvent   (독립)
11. SuperAdmin     (독립)
12. 인덱스
13. RLS 정책
14. RLS 테스트
```
